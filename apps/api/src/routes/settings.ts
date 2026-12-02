import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { and, asc, eq, ne, sql as dsql } from 'drizzle-orm';
import { DEFAULT_WA_TEMPLATES, companySchema, userSchema, waConfigSchema } from '@afb/shared';
import { db, schema } from '../db/client';
import { badRequest, notFound } from '../lib/errors';
import { parse } from '../lib/validate';
import { logActivity } from '../lib/util';
import { getSetting, setSetting, waTemplates, type WaStored } from '../services/settings';
import { decryptSecret, encryptSecret, maskToken } from '../services/crypto';
import { DEFAULT_API_URL, connectionInfo, listMessages, processQueue, senderFor, sendNow } from '../services/whatsapp';

export default async function settingsRoutes(app: FastifyInstance) {
  const pre = { preHandler: [app.authenticate, app.requireTenant] };
  const adm = { preHandler: [app.authenticate, app.requireTenantAdmin] };

  // ---- company
  app.get('/api/settings/company', pre, async (req) => getSetting(req.auth.tenantId!, 'company'));
  app.put('/api/settings/company', adm, async (req) => {
    const body = parse(companySchema, req.body);
    await setSetting(req.auth.tenantId!, 'company', body);
    await logActivity(req.auth.tenantId, req.auth.id, 'settings.company');
    return body;
  });



  // ---- WhatsApp
  app.get('/api/settings/whatsapp', pre, async (req) => {
    const t = req.auth.tenantId!;
    const s = await getSetting<WaStored>(t, 'whatsapp');
    const tok = decryptSecret(s.tokenEnc);
    const sender = await senderFor(t);
    return {
      enabled: Boolean(s.enabled),
      apiUrl: s.apiUrl || DEFAULT_API_URL,
      device: s.device ?? '',
      hasToken: Boolean(tok),
      tokenHint: tok ? maskToken(tok) : null,
      autoOnBooking: Boolean(s.autoOnBooking),
      autoOnPayment: Boolean(s.autoOnPayment),
      templates: waTemplates(s),
      defaults: DEFAULT_WA_TEMPLATES,
      activeSender: sender?.source ?? null,
    };
  });
  app.put('/api/settings/whatsapp', adm, async (req) => {
    const t = req.auth.tenantId!;
    const body = parse(waConfigSchema, req.body);
    const cur = await getSetting<WaStored>(t, 'whatsapp');
    const tokenEnc = body.token ? encryptSecret(body.token) : cur.tokenEnc;
    if (body.enabled && !tokenEnc) throw badRequest('Enter the WhatsApp API token first (or keep it off and use the platform / share link)');
    await setSetting(t, 'whatsapp', {
      enabled: body.enabled,
      apiUrl: body.apiUrl.replace(/\/+$/, ''),
      tokenEnc: tokenEnc ?? null,
      device: body.device,
      autoOnBooking: body.autoOnBooking,
      autoOnPayment: body.autoOnPayment,
      templates: { ...waTemplates(cur), ...(body.templates ?? {}) },
    });
    return { ok: true };
  });
  app.get('/api/settings/whatsapp/status', pre, async (req) => connectionInfo(req.auth.tenantId!));
  app.post('/api/settings/whatsapp/test', adm, async (req) => {
    const { to } = parse(z.object({ to: z.string().min(8) }), req.body);
    const t = req.auth.tenantId!;
    const sender = await senderFor(t, { ignoreEnabled: true });
    if (!sender) throw badRequest('Save the WhatsApp token first');
    const c = await getSetting<{ name?: string }>(t, 'company');
    return sendNow(sender, t, 'TEST', to, `Test message from ${c.name ?? 'AskForBooking'} — WhatsApp is connected.`);
  });
  app.get('/api/settings/whatsapp/messages', pre, async (req) => {
    const q = z.object({ page: z.coerce.number().int().min(1).default(1) }).parse(req.query);
    return listMessages(req.auth.tenantId!, q.page, 25);
  });
  app.post('/api/settings/whatsapp/messages/:id/retry', pre, async (req) => {
    const { id } = req.params as { id: string };
    const t = req.auth.tenantId!;
    const [m] = await db
      .update(schema.whatsappMessages)
      .set({ status: 'PENDING', attempts: 0, error: null, nextAttemptAt: new Date() })
      .where(and(eq(schema.whatsappMessages.id, id), eq(schema.whatsappMessages.tenantId, t), eq(schema.whatsappMessages.status, 'FAILED')))
      .returning();
    if (!m) throw badRequest('Only a failed message can be retried');
    setImmediate(() => void processQueue(t));
    return { ok: true };
  });

  // ---- users of this client (admin; limited by the plan's max users)
  app.post('/api/users', adm, async (req) => {
    const t = req.auth.tenantId!;
    const body = parse(userSchema, req.body);
    if (!body.password || body.password.length < 6) throw badRequest('Password: at least 6 characters');
    const [tenant] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, t));
    const [{ n }] = await db.execute<{ n: number }>(dsql`SELECT ((SELECT count(*) FROM users WHERE tenant_id = ${t}) + (SELECT count(*) FROM user_tenants WHERE tenant_id = ${t}))::int n`);
    if (n >= tenant.maxUsers) throw badRequest(`Your plan allows ${tenant.maxUsers} users. Contact support to add more.`);
    const [u] = await db
      .insert(schema.users)
      .values({ tenantId: t, name: body.name, username: body.username, role: body.role, isActive: body.isActive, passwordHash: await bcrypt.hash(body.password, 10) })
      .returning({ id: schema.users.id });
    await logActivity(t, req.auth.id, 'user.create', body.username);
    return u;
  });
  app.put('/api/users/:id', adm, async (req) => {
    const { id } = req.params as { id: string };
    const t = req.auth.tenantId!;
    const body = parse(userSchema, req.body);
    if (id === req.auth.id && (!body.isActive || body.role !== 'admin')) throw badRequest('You cannot remove your own admin access');
    const set: Record<string, unknown> = { name: body.name, username: body.username, role: body.role, isActive: body.isActive };
    if (body.password) {
      if (body.password.length < 6) throw badRequest('Password: at least 6 characters');
      set.passwordHash = await bcrypt.hash(body.password, 10);
      set.tokenVersion = dsql`${schema.users.tokenVersion} + 1`;
    }
    const [u] = await db.update(schema.users).set(set).where(and(eq(schema.users.id, id), eq(schema.users.tenantId, t))).returning({ id: schema.users.id });
    if (!u) throw notFound('User not found');
    return u;
  });
  app.delete('/api/users/:id', adm, async (req) => {
    const { id } = req.params as { id: string };
    if (id === req.auth.id) throw badRequest('You cannot delete yourself');
    await db.delete(schema.users).where(and(eq(schema.users.id, id), eq(schema.users.tenantId, req.auth.tenantId!)));
    return { ok: true };
  });
}
