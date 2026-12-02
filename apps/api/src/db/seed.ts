import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { addMonths, todayIST, addDays } from '@afb/shared';
import { db, schema, sql } from './client';
import { createTenant } from '../services/tenants';

/** Idempotent: creates the super admin once, and (optionally) a demo client with sample data. */
const suUser = (process.env.SEED_SUPERADMIN_USERNAME ?? 'superadmin').toLowerCase();
const suPass = process.env.SEED_SUPERADMIN_PASSWORD ?? 'Admin@1234';

const [existingSu] = await db.select().from(schema.users).where(eq(schema.users.role, 'superadmin')).limit(1);
if (!existingSu) {
  await db.insert(schema.users).values({ role: 'superadmin', name: 'Super Admin', username: suUser, passwordHash: await bcrypt.hash(suPass, 10) });
  console.log(`Super admin created: ${suUser}`);
} else console.log(`Super admin exists: ${existingSu.username}`);

if (process.env.SEED_DEMO === 'true') {
  const [demo] = await db.select().from(schema.users).where(eq(schema.users.username, 'demo'));
  if (!demo) {
    const t = await createTenant({
      businessName: 'શ્રી LED રેન્ટલ',
      contactName: 'Ramesh Patel',
      phone: '9825012345',
      email: 'demo@example.com',
      stateCode: '24',
      gstin: '',
      plan: 'Demo',
      validUntil: addMonths(todayIST(), 12),
      maxUsers: 3,
      subscription: 'paid',
      maxCompanies: 2,
      whatsappAllowed: true,
      notes: 'Demo account',
      username: 'demo',
      password: 'Demo@1234',
      adminName: 'Ramesh Patel',
    });
    const items = await db
      .insert(schema.items)
      .values([
        { tenantId: t.id, name: 'LED વોલ 12×8', category: 'LED', kind: 'day', unit: 'day', rate: 9000, stockQty: 2 },
        { tenantId: t.id, name: 'સાઉન્ડ સિસ્ટમ', category: 'સાઉન્ડ', kind: 'day', unit: 'day', rate: 6000, stockQty: 1, color: '#BC4B09' },
        { tenantId: t.id, name: 'સ્ટેજ લાઇટ', category: 'લાઇટ', kind: 'day', unit: 'piece', rate: 1000, stockQty: 12, color: '#0B6A0B' },
      ])
      .returning();
    const [p] = await db.insert(schema.parties).values({ tenantId: t.id, name: 'રાધે ઇવેન્ટ્સ', company: 'Radhe Events', mobile: '9825012345', city: 'Surat' }).returning();
    const from = addDays(todayIST(), 3);
    const [b] = await db
      .insert(schema.bookings)
      .values({ tenantId: t.id, bookingNo: 'BK-0001', partyId: p.id, fromDate: from, toDate: addDays(from, 1), venue: 'પાર્ટી પ્લોટ', total: 36000 })
      .returning();
    await db.insert(schema.bookingLines).values({ bookingId: b.id, itemId: items[0].id, qty: 1, rate: 9000, days: 2, amount: 18000 });
    await db.insert(schema.bookingLines).values({ bookingId: b.id, itemId: items[1].id, qty: 1, rate: 6000, days: 2, amount: 12000, sortOrder: 1 });
    await db.update(schema.bookings).set({ total: 30000 }).where(eq(schema.bookings.id, b.id));
    await db.insert(schema.payments).values({ tenantId: t.id, bookingId: b.id, partyId: p.id, payDate: todayIST(), amount: 10000, mode: 'upi', note: 'એડવાન્સ' });
    console.log('Demo client created: demo / Demo@1234');
  }
}
await sql.end();
