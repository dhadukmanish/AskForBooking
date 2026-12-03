import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, gte, ilike, inArray, lte, ne, or, sql as dsql } from 'drizzle-orm';
import { addDays, addMonths, bookingSchema, bookingTotal, fmtDate, itemSchema, partySchema, paymentSchema, todayIST } from '@afb/shared';
import { db, schema, type Tx } from '../db/client';
import { HttpError, badRequest, notFound } from '../lib/errors';
import { parse } from '../lib/validate';
import { like, logActivity } from '../lib/util';
import { nextBookingNo } from '../services/settings';
import { availability, findClashes, getOffDays, projectAvailability, setOffDays } from '../services/availability';
import { enqueue } from '../services/whatsapp';
import { STARTER_ITEMS } from '../services/starter';

const isoRe = /^\d{4}-\d{2}-\d{2}$/;
const isoQ = z.string().regex(isoRe);
const idParam = (req: { params: unknown }) => (req.params as { id: string }).id;

/** Balance per party: bookings (not cancelled) − payments. */
async function partyBalances(tenantId: string, partyIds?: string[]) {
  const filter = partyIds?.length ? dsql`AND p.id IN (${dsql.join(partyIds.map((i) => dsql`${i}::uuid`), dsql`,`)})` : dsql``;
  const rows = await db.execute<{ id: string; billed: number; paid: number }>(dsql`
    SELECT p.id,
      coalesce((SELECT sum(total) FROM bookings b WHERE b.party_id = p.id AND b.status <> 'cancelled'), 0)::float AS billed,
      coalesce((SELECT sum(amount) FROM payments y WHERE y.party_id = p.id), 0)::float AS paid
    FROM parties p WHERE p.tenant_id = ${tenantId} ${filter}`);
  return new Map([...rows].map((r) => [r.id, { billed: r.billed, paid: r.paid, balance: Math.round((r.billed - r.paid) * 100) / 100 }]));
}

async function bookingPaid(bookingIds: string[]) {
  if (!bookingIds.length) return new Map<string, number>();
  const rows = await db
    .select({ id: schema.payments.bookingId, paid: dsql<number>`sum(${schema.payments.amount})::float` })
    .from(schema.payments)
    .where(inArray(schema.payments.bookingId, bookingIds))
    .groupBy(schema.payments.bookingId);
  return new Map(rows.map((r) => [r.id!, r.paid]));
}

async function ownParty(tenantId: string, id: string, tx: Tx | typeof db = db) {
  const [p] = await tx.select().from(schema.parties).where(and(eq(schema.parties.id, id), eq(schema.parties.tenantId, tenantId)));
  if (!p) throw notFound('Party not found');
  return p;
}
async function ownItem(tenantId: string, id: string) {
  const [i] = await db.select().from(schema.items).where(and(eq(schema.items.id, id), eq(schema.items.tenantId, tenantId)));
  if (!i) throw notFound('Item not found');
  return i;
}

async function loadBooking(tenantId: string, id: string) {
  const [b] = await db.select().from(schema.bookings).where(and(eq(schema.bookings.id, id), eq(schema.bookings.tenantId, tenantId)));
  if (!b) throw notFound('Booking not found');
  const lines = await db
    .select({ line: schema.bookingLines, itemName: schema.items.name, kind: schema.items.kind, unit: schema.items.unit })
    .from(schema.bookingLines)
    .innerJoin(schema.items, eq(schema.items.id, schema.bookingLines.itemId))
    .where(eq(schema.bookingLines.bookingId, id))
    .orderBy(asc(schema.bookingLines.sortOrder));
  const party = await ownParty(tenantId, b.partyId);
  const payments = await db.select().from(schema.payments).where(eq(schema.payments.bookingId, id)).orderBy(asc(schema.payments.payDate));
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  return { ...b, party, lines: lines.map((l) => ({ ...l.line, itemName: l.itemName, kind: l.kind, unit: l.unit })), payments, paid, balance: Math.round((b.total - paid) * 100) / 100 };
}

export default async function bookingRoutes(app: FastifyInstance) {
  const pre = { preHandler: [app.authenticate, app.requireTenant] };
  const adm = { preHandler: [app.authenticate, app.requireTenantAdmin] };
  const T = (req: { auth: { tenantId: string | null } }) => req.auth.tenantId!;

  // ---------------- parties
  app.get('/api/parties', pre, async (req) => {
    const { q, all } = req.query as { q?: string; all?: string };
    const conds = [eq(schema.parties.tenantId, T(req))];
    if (!all) conds.push(eq(schema.parties.isActive, true));
    if (q) conds.push(or(ilike(schema.parties.name, like(q)), ilike(schema.parties.company, like(q)), ilike(schema.parties.mobile, like(q)))!);
    const rows = await db.select().from(schema.parties).where(and(...conds)).orderBy(asc(schema.parties.name)).limit(500);
    const bal = await partyBalances(T(req), rows.map((r) => r.id));
    return rows.map((r) => ({ ...r, ...(bal.get(r.id) ?? { billed: 0, paid: 0, balance: 0 }) }));
  });
  app.post('/api/parties', pre, async (req) => {
    const body = parse(partySchema, req.body);
    const [row] = await db.insert(schema.parties).values({ ...body, tenantId: T(req) }).returning();
    return row;
  });
  app.put('/api/parties/:id', pre, async (req) => {
    const body = parse(partySchema, req.body);
    await ownParty(T(req), idParam(req));
    const [row] = await db.update(schema.parties).set(body).where(eq(schema.parties.id, idParam(req))).returning();
    return row;
  });
  app.delete('/api/parties/:id', adm, async (req) => {
    const p = await ownParty(T(req), idParam(req));
    const [{ n }] = await db.select({ n: dsql<number>`count(*)::int` }).from(schema.bookings).where(eq(schema.bookings.partyId, p.id));
    if (n) await db.update(schema.parties).set({ isActive: false }).where(eq(schema.parties.id, p.id));
    else await db.delete(schema.parties).where(eq(schema.parties.id, p.id));
    return { ok: true, archived: n > 0 };
  });
  /** Ledger: bookings (debit) and payments (credit) by date with running balance. */
  app.get('/api/parties/:id/ledger', pre, async (req) => {
    const p = await ownParty(T(req), idParam(req));
    const bs = await db.select().from(schema.bookings).where(and(eq(schema.bookings.partyId, p.id), ne(schema.bookings.status, 'cancelled')));
    const ps = await db.select().from(schema.payments).where(eq(schema.payments.partyId, p.id));
    const rows = [
      ...bs.map((b) => ({ type: 'booking' as const, id: b.id, date: b.fromDate, ref: b.bookingNo, note: [b.event, b.venue].filter(Boolean).join(' · '), debit: b.total, credit: 0 })),
      ...ps.map((y) => ({ type: 'payment' as const, id: y.id, date: y.payDate, ref: y.mode, note: y.note, debit: 0, credit: y.amount })),
    ].sort((a, b) => (a.date === b.date ? (a.type === 'booking' ? -1 : 1) : a.date < b.date ? -1 : 1));
    let bal = 0;
    const ledger = rows.map((r) => ({ ...r, balance: (bal = Math.round((bal + r.debit - r.credit) * 100) / 100) }));
    const tot = (await partyBalances(T(req), [p.id])).get(p.id);
    return { party: p, ledger, ...tot };
  });

  // ---------------- items
  app.get('/api/items', pre, async (req) => {
    const { all } = req.query as { all?: string };
    const conds = [eq(schema.items.tenantId, T(req))];
    if (!all) conds.push(eq(schema.items.isActive, true));
    return db.select().from(schema.items).where(and(...conds)).orderBy(asc(schema.items.category), asc(schema.items.name));
  });
  app.post('/api/items', pre, async (req) => {
    const body = parse(itemSchema, req.body);
    const [row] = await db.insert(schema.items).values({ ...body, tenantId: T(req) }).returning();
    return row;
  });
  app.put('/api/items/:id', pre, async (req) => {
    const body = parse(itemSchema, req.body);
    await ownItem(T(req), idParam(req));
    const [row] = await db.update(schema.items).set(body).where(eq(schema.items.id, idParam(req))).returning();
    return row;
  });
  app.delete('/api/items/:id', adm, async (req) => {
    const i = await ownItem(T(req), idParam(req));
    const [{ n }] = await db.select({ n: dsql<number>`count(*)::int` }).from(schema.bookingLines).where(eq(schema.bookingLines.itemId, i.id));
    if (n) await db.update(schema.items).set({ isActive: false }).where(eq(schema.items.id, i.id));
    else await db.delete(schema.items).where(eq(schema.items.id, i.id));
    return { ok: true, archived: n > 0 };
  });
  /** First-run: business type → sample items (only when the business has none). */
  app.post('/api/onboarding', adm, async (req) => {
    const { type } = parse(z.object({ type: z.enum(Object.keys(STARTER_ITEMS) as [string, ...string[]]) }), req.body);
    const [{ n }] = await db.select({ n: dsql<number>`count(*)::int` }).from(schema.items).where(eq(schema.items.tenantId, T(req)));
    if (!n && STARTER_ITEMS[type].length) await db.insert(schema.items).values(STARTER_ITEMS[type].map((i) => ({ ...i, tenantId: T(req) })));
    return { ok: true };
  });

  // ---------------- bookings
  app.get('/api/bookings', pre, async (req) => {
    const q = parse(
      z.object({ from: isoQ.optional(), to: isoQ.optional(), partyId: z.string().uuid().optional(), status: z.string().optional(), q: z.string().max(80).optional(), itemId: z.string().uuid().optional() }),
      req.query,
    );
    const conds = [eq(schema.bookings.tenantId, T(req))];
    if (q.from) conds.push(gte(schema.bookings.toDate, q.from));
    if (q.to) conds.push(lte(schema.bookings.fromDate, q.to));
    if (q.partyId) conds.push(eq(schema.bookings.partyId, q.partyId));
    if (q.status) conds.push(inArray(schema.bookings.status, q.status.split(',')));
    if (q.itemId) conds.push(dsql`EXISTS (SELECT 1 FROM booking_lines bl WHERE bl.booking_id = ${schema.bookings.id} AND bl.item_id = ${q.itemId})`);
    if (q.q) conds.push(or(ilike(schema.bookings.bookingNo, like(q.q)), ilike(schema.parties.name, like(q.q)), ilike(schema.bookings.venue, like(q.q)))!);
    const rows = await db
      .select({ b: schema.bookings, partyName: schema.parties.name, partyMobile: schema.parties.mobile })
      .from(schema.bookings)
      .innerJoin(schema.parties, eq(schema.parties.id, schema.bookings.partyId))
      .where(and(...conds))
      .orderBy(q.from ? asc(schema.bookings.fromDate) : desc(schema.bookings.fromDate))
      .limit(300);
    const ids = rows.map((r) => r.b.id);
    const paid = await bookingPaid(ids);
    const lines = ids.length
      ? await db
          .select({ bookingId: schema.bookingLines.bookingId, itemId: schema.bookingLines.itemId, name: schema.items.name, qty: schema.bookingLines.qty, slot: schema.bookingLines.slot, color: schema.items.color })
          .from(schema.bookingLines)
          .innerJoin(schema.items, eq(schema.items.id, schema.bookingLines.itemId))
          .where(inArray(schema.bookingLines.bookingId, ids))
      : [];
    return rows.map((r) => {
      const p = paid.get(r.b.id) ?? 0;
      return { ...r.b, partyName: r.partyName, partyMobile: r.partyMobile, items: lines.filter((l) => l.bookingId === r.b.id), paid: p, balance: Math.round((r.b.total - p) * 100) / 100 };
    });
  });
  /** Earlier event / venue texts (most used first) + this party's last ones, for the form's autocomplete. */
  app.get('/api/bookings/suggest', pre, async (req) => {
    const { partyId } = parse(z.object({ partyId: z.string().uuid().optional() }), req.query);
    const top = async (col: 'event' | 'venue') =>
      [...(await db.execute<{ v: string }>(dsql`
        SELECT ${dsql.raw(col)} AS v FROM bookings
        WHERE tenant_id = ${T(req)} AND ${dsql.raw(col)} <> ''
        GROUP BY 1 ORDER BY count(*) DESC, max(created_at) DESC LIMIT 50`))].map((r) => r.v);
    const [last] = partyId
      ? await db
          .select({ event: schema.bookings.event, venue: schema.bookings.venue })
          .from(schema.bookings)
          .where(and(eq(schema.bookings.tenantId, T(req)), eq(schema.bookings.partyId, partyId)))
          .orderBy(desc(schema.bookings.createdAt))
          .limit(1)
      : [];
    return { events: await top('event'), venues: await top('venue'), last: last ?? null };
  });
  app.get('/api/bookings/:id', pre, async (req) => loadBooking(T(req), idParam(req)));

  /** Dry run for the form: which lines do not fit. */
  app.post('/api/bookings/check', pre, async (req) => {
    const body = parse(
      z.object({ fromDate: isoQ, toDate: isoQ, deliveryDate: isoQ.optional().nullable(), excludeId: z.string().uuid().optional().nullable(), lines: z.array(z.object({ itemId: z.string().uuid(), qty: z.coerce.number().int().min(1), slot: z.string().optional().default('') })).max(50) }),
      req.body,
    );
    if (body.toDate < body.fromDate) return { clashes: [] };
    return { clashes: await findClashes(T(req), body, body.excludeId ?? null) };
  });

  const save = async (tenantId: string, userId: string, raw: unknown, id: string | null) => {
    const body = parse(bookingSchema, raw);
    await ownParty(tenantId, body.partyId);
    const items = await db.select().from(schema.items).where(and(eq(schema.items.tenantId, tenantId), inArray(schema.items.id, body.lines.map((l) => l.itemId))));
    if (items.length !== new Set(body.lines.map((l) => l.itemId)).size) throw badRequest('Unknown item in booking');
    const total = bookingTotal(body);
    return db.transaction(async (tx) => {
      if (body.status === 'confirmed' || body.status === 'done') {
        const clashes = await findClashes(tenantId, body, id, tx);
        if (clashes.length) {
          const c = clashes[0];
          throw new HttpError(409, c.off ? `${fmtDate(c.date)} — રજા છે` : `${c.name}: ${fmtDate(c.date)}${c.slot ? ` (${c.slot})` : ''} — ફક્ત ${c.free} ખાલી, જોઈએ ${c.need}`, { clashes });
        }
      }
      const values = {
        partyId: body.partyId,
        fromDate: body.fromDate,
        toDate: body.toDate,
        venue: body.venue,
        event: body.event,
        status: body.status,
        guests: body.guests,
        extraCharges: body.extraCharges,
        discount: body.discount,
        deposit: body.deposit,
        deliveryDate: body.deliveryDate ?? null,
        workStatus: body.workStatus,
        notes: body.notes,
        total,
        updatedAt: new Date(),
      };
      let bookingId = id;
      if (id) {
        await tx.update(schema.bookings).set(values).where(and(eq(schema.bookings.id, id), eq(schema.bookings.tenantId, tenantId)));
        await tx.delete(schema.bookingLines).where(eq(schema.bookingLines.bookingId, id));
      } else {
        const bookingNo = await nextBookingNo(tenantId, tx);
        const [row] = await tx.insert(schema.bookings).values({ ...values, tenantId, bookingNo, createdBy: userId }).returning({ id: schema.bookings.id });
        bookingId = row.id;
        if (body.advance > 0)
          await tx.insert(schema.payments).values({ tenantId, bookingId, partyId: body.partyId, payDate: todayIST(), amount: body.advance, mode: body.advanceMode, note: 'એડવાન્સ' });
      }
      await tx.insert(schema.bookingLines).values(
        body.lines.map((l, i) => ({ bookingId: bookingId!, itemId: l.itemId, sortOrder: i, qty: l.qty, rate: l.rate, days: l.days, slot: l.slot, amount: Math.round(l.qty * l.rate * l.days * 100) / 100 })),
      );
      return bookingId!;
    });
  };
  app.post('/api/bookings', pre, async (req) => {
    const id = await save(T(req), req.auth.id, req.body, null);
    await logActivity(T(req), req.auth.id, 'booking.create', id);
    return loadBooking(T(req), id);
  });
  app.put('/api/bookings/:id', pre, async (req) => {
    const [b] = await db.select({ id: schema.bookings.id }).from(schema.bookings).where(and(eq(schema.bookings.id, idParam(req)), eq(schema.bookings.tenantId, T(req))));
    if (!b) throw notFound('Booking not found');
    await save(T(req), req.auth.id, req.body, b.id);
    return loadBooking(T(req), b.id);
  });
  app.post('/api/bookings/:id/status', pre, async (req) => {
    const { status, workStatus } = parse(z.object({ status: z.enum(['enquiry', 'confirmed', 'done', 'cancelled']).optional(), workStatus: z.enum(['', 'received', 'editing', 'delivered']).optional() }), req.body);
    const b = await loadBooking(T(req), idParam(req));
    if ((status === 'confirmed' || status === 'done') && b.status !== 'confirmed' && b.status !== 'done') {
      const clashes = await findClashes(T(req), { ...b, lines: b.lines.map((l) => ({ itemId: l.itemId, qty: l.qty, slot: l.slot })) }, b.id);
      if (clashes.length) throw new HttpError(409, `${clashes[0].name}: ${fmtDate(clashes[0].date)} — ખાલી નથી`, { clashes });
    }
    await db.update(schema.bookings).set({ ...(status ? { status } : {}), ...(workStatus !== undefined ? { workStatus } : {}), updatedAt: new Date() }).where(eq(schema.bookings.id, b.id));
    return loadBooking(T(req), b.id);
  });
  app.delete('/api/bookings/:id', adm, async (req) => {
    const b = await loadBooking(T(req), idParam(req));
    if (b.payments.length) throw badRequest('Payments are linked to this booking — cancel it instead of deleting');
    await db.delete(schema.bookings).where(eq(schema.bookings.id, b.id));
    await logActivity(T(req), req.auth.id, 'booking.delete', b.bookingNo);
    return { ok: true };
  });

  // ---------------- payments
  app.get('/api/payments', pre, async (req) => {
    const q = parse(z.object({ from: isoQ.optional(), to: isoQ.optional(), partyId: z.string().uuid().optional() }), req.query);
    const conds = [eq(schema.payments.tenantId, T(req))];
    if (q.from) conds.push(gte(schema.payments.payDate, q.from));
    if (q.to) conds.push(lte(schema.payments.payDate, q.to));
    if (q.partyId) conds.push(eq(schema.payments.partyId, q.partyId));
    return db
      .select({ p: schema.payments, partyName: schema.parties.name, bookingNo: schema.bookings.bookingNo })
      .from(schema.payments)
      .innerJoin(schema.parties, eq(schema.parties.id, schema.payments.partyId))
      .leftJoin(schema.bookings, eq(schema.bookings.id, schema.payments.bookingId))
      .where(and(...conds))
      .orderBy(desc(schema.payments.payDate), desc(schema.payments.createdAt))
      .limit(500)
      .then((r) => r.map((x) => ({ ...x.p, partyName: x.partyName, bookingNo: x.bookingNo })));
  });
  app.post('/api/payments', pre, async (req) => {
    const body = parse(paymentSchema, req.body);
    await ownParty(T(req), body.partyId);
    if (body.bookingId) {
      const [b] = await db.select({ partyId: schema.bookings.partyId }).from(schema.bookings).where(and(eq(schema.bookings.id, body.bookingId), eq(schema.bookings.tenantId, T(req))));
      if (!b || b.partyId !== body.partyId) throw badRequest('Booking does not belong to this party');
    }
    const [row] = await db.insert(schema.payments).values({ ...body, bookingId: body.bookingId ?? null, tenantId: T(req) }).returning();
    return row;
  });
  app.delete('/api/payments/:id', adm, async (req) => {
    const [p] = await db.delete(schema.payments).where(and(eq(schema.payments.id, idParam(req)), eq(schema.payments.tenantId, T(req)))).returning();
    if (!p) throw notFound();
    return { ok: true };
  });

  // ---------------- calendar & availability
  /** Calendar (month or week): bookings with their items, free qty per date for one item, and off days. */
  app.get('/api/calendar', pre, async (req) => {
    const q = parse(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional(), from: isoQ.optional(), to: isoQ.optional(), itemId: z.string().uuid().optional() }), req.query);
    const from = q.from ?? `${q.month ?? todayIST().slice(0, 7)}-01`;
    const to = q.to ?? addDays(addMonths(from, 1), -1);
    if (to < from || to > addDays(from, 62)) throw badRequest('Choose up to two months');
    const itemId = q.itemId;
    const items = await db.select().from(schema.items).where(and(eq(schema.items.tenantId, T(req)), eq(schema.items.isActive, true)));
    const item = itemId ? items.find((i) => i.id === itemId) : undefined;
    const days = item && item.kind !== 'project' ? await availability(T(req), item, from, to) : [];
    const rows = await db
      .select({ id: schema.bookings.id, no: schema.bookings.bookingNo, fromDate: schema.bookings.fromDate, toDate: schema.bookings.toDate, status: schema.bookings.status, deliveryDate: schema.bookings.deliveryDate, partyName: schema.parties.name, venue: schema.bookings.venue, event: schema.bookings.event, total: schema.bookings.total })
      .from(schema.bookings)
      .innerJoin(schema.parties, eq(schema.parties.id, schema.bookings.partyId))
      .where(
        and(
          eq(schema.bookings.tenantId, T(req)),
          ne(schema.bookings.status, 'cancelled'),
          or(and(lte(schema.bookings.fromDate, to), gte(schema.bookings.toDate, from)), and(gte(schema.bookings.deliveryDate, from), lte(schema.bookings.deliveryDate, to))),
          itemId ? dsql`EXISTS (SELECT 1 FROM booking_lines bl WHERE bl.booking_id = ${schema.bookings.id} AND bl.item_id = ${itemId})` : undefined,
        ),
      )
      .orderBy(asc(schema.bookings.fromDate))
      .limit(500);
    const ids = rows.map((r) => r.id);
    const lines = ids.length
      ? await db
          .select({ bookingId: schema.bookingLines.bookingId, itemId: schema.bookingLines.itemId, name: schema.items.name, color: schema.items.color, qty: schema.bookingLines.qty, slot: schema.bookingLines.slot })
          .from(schema.bookingLines)
          .innerJoin(schema.items, eq(schema.items.id, schema.bookingLines.itemId))
          .where(inArray(schema.bookingLines.bookingId, ids))
          .orderBy(asc(schema.bookingLines.sortOrder))
      : [];
    const bookings = rows.map((r) => ({ ...r, items: lines.filter((l) => l.bookingId === r.id).map(({ bookingId: _b, ...l }) => l) }));
    const offDays = (await getOffDays(T(req))).filter((o) => o.date >= from && o.date <= to && (!o.itemId || !itemId || o.itemId === itemId));
    return { from, to, item: item ?? null, days, bookings, offDays };
  });

  // ---------------- off days (રજા)
  app.get('/api/off-days', pre, async (req) => getOffDays(T(req)));
  /** Mark (off=true) or clear (off=false) whole-business off days. */
  app.post('/api/off-days', pre, async (req) => {
    const body = parse(z.object({ dates: z.array(isoQ).min(1).max(62), off: z.boolean(), note: z.string().trim().max(100).optional().default('') }), req.body);
    const all = (await getOffDays(T(req))).filter((o) => o.itemId || !body.dates.includes(o.date));
    if (body.off) all.push(...body.dates.map((date) => ({ date, note: body.note })));
    return setOffDays(T(req), all);
  });
  /** Free dates / slots / project places for one item — used by the WhatsApp share screen. */
  app.get('/api/availability', pre, async (req) => {
    const q = parse(z.object({ itemId: z.string().uuid(), from: isoQ, to: isoQ, qty: z.coerce.number().int().min(1).default(1) }), req.query);
    if (q.to < q.from || q.to > addDays(q.from, 370)) throw badRequest('Choose a range up to one year');
    const item = await ownItem(T(req), q.itemId);
    if (item.kind === 'project') return { item, periods: await projectAvailability(T(req), item, q.from, q.to) };
    const days = await availability(T(req), item, q.from, q.to);
    return { item, days, free: days.filter((d) => d.free >= q.qty).map((d) => d.date) };
  });

  // ---------------- dashboard
  app.get('/api/dashboard', pre, async (req) => {
    const t = T(req);
    const today = todayIST();
    const mFrom = `${today.slice(0, 7)}-01`;
    const [m] = await db.execute<{ earned: number; n: number }>(dsql`
      SELECT coalesce(sum(total),0)::float earned, count(*)::int n FROM bookings
      WHERE tenant_id = ${t} AND status IN ('confirmed','done') AND from_date >= ${mFrom}::date AND from_date < (${mFrom}::date + interval '1 month')`);
    const [o] = await db.execute<{ outstanding: number; parties: number }>(dsql`
      SELECT coalesce(sum(bal),0)::float outstanding, count(*) FILTER (WHERE bal > 0)::int parties FROM (
        SELECT p.id, coalesce((SELECT sum(total) FROM bookings b WHERE b.party_id=p.id AND b.status<>'cancelled'),0)
                   - coalesce((SELECT sum(amount) FROM payments y WHERE y.party_id=p.id),0) bal
        FROM parties p WHERE p.tenant_id = ${t}) x`);
    const upcoming = await db
      .select({ id: schema.bookings.id, no: schema.bookings.bookingNo, fromDate: schema.bookings.fromDate, toDate: schema.bookings.toDate, deliveryDate: schema.bookings.deliveryDate, status: schema.bookings.status, total: schema.bookings.total, partyName: schema.parties.name, venue: schema.bookings.venue })
      .from(schema.bookings)
      .innerJoin(schema.parties, eq(schema.parties.id, schema.bookings.partyId))
      .where(and(eq(schema.bookings.tenantId, t), inArray(schema.bookings.status, ['enquiry', 'confirmed']), gte(schema.bookings.toDate, today)))
      .orderBy(asc(schema.bookings.fromDate))
      .limit(8);
    const paid = await bookingPaid(upcoming.map((u) => u.id));
    const [{ items }] = await db.select({ items: dsql<number>`count(*)::int` }).from(schema.items).where(eq(schema.items.tenantId, t));
    return {
      monthEarned: m?.earned ?? 0,
      monthBookings: m?.n ?? 0,
      outstanding: o?.outstanding ?? 0,
      outstandingParties: o?.parties ?? 0,
      todayCount: upcoming.filter((u) => u.fromDate <= today && u.toDate >= today).length,
      upcoming: upcoming.map((u) => ({ ...u, paid: paid.get(u.id) ?? 0, balance: Math.round((u.total - (paid.get(u.id) ?? 0)) * 100) / 100 })),
      needsOnboarding: items === 0,
    };
  });

  // ---------------- WhatsApp send (API outbox). The web app also offers free wa.me links.
  app.post('/api/whatsapp/send', pre, async (req) => {
    const body = parse(z.object({ to: z.string().min(8).max(20), message: z.string().min(1).max(4000), eventType: z.enum(['BOOKING', 'PAYMENT', 'REMINDER', 'AVAILABILITY']), refId: z.string().uuid().optional().nullable() }), req.body);
    const row = await enqueue(T(req), body);
    return { id: row.id, status: row.status };
  });
}
