import { and, eq, inArray, sql as dsql } from 'drizzle-orm';
import { addDays, dateRange } from '@afb/shared';
import { db, schema, type Tx } from '../db/client';
import { getSetting, setSetting } from './settings';

/** Off days (રજા): dates nothing can be booked. itemId empty = whole business. Kept in settings 'off-days'. */
export interface OffDay { date: string; itemId?: string; note?: string }
export async function getOffDays(tenantId: string, tx: Tx | typeof db = db): Promise<OffDay[]> {
  return (await getSetting<{ days?: OffDay[] }>(tenantId, 'off-days', tx)).days ?? [];
}
export async function setOffDays(tenantId: string, days: OffDay[]) {
  const cutoff = addDays(new Date().toISOString().slice(0, 10), -400);
  const keep = days.filter((d) => d.date >= cutoff).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-2000);
  await setSetting(tenantId, 'off-days', { days: keep });
  return keep;
}
const isOff = (off: OffDay[], date: string, itemId: string) => off.some((o) => o.date === date && (!o.itemId || o.itemId === itemId));

type Item = typeof schema.items.$inferSelect;
/** Statuses that hold stock. An enquiry never blocks a date. */
const HOLDING = dsql`b.status IN ('confirmed','done')`;

export interface UseRow { date: string; itemId: string; slot: string; used: number }

/** Booked qty per date / item / slot in [from, to]. */
export async function usage(tenantId: string, from: string, to: string, itemIds: string[], excludeBookingId?: string | null, tx: Tx | typeof db = db): Promise<UseRow[]> {
  if (!itemIds.length) return [];
  const ids = dsql.join(itemIds.map((i) => dsql`${i}::uuid`), dsql`,`);
  const rows = await tx.execute<{ date: string; item_id: string; slot: string; used: number }>(dsql`
    SELECT d::date::text AS date, bl.item_id, bl.slot, sum(bl.qty)::int AS used
    FROM bookings b
    JOIN booking_lines bl ON bl.booking_id = b.id
    CROSS JOIN LATERAL generate_series(greatest(b.from_date, ${from}::date), least(b.to_date, ${to}::date), interval '1 day') d
    WHERE b.tenant_id = ${tenantId} AND ${HOLDING} AND bl.item_id IN (${ids})
      AND b.from_date <= ${to}::date AND b.to_date >= ${from}::date
      ${excludeBookingId ? dsql`AND b.id <> ${excludeBookingId}` : dsql``}
    GROUP BY 1, 2, 3`);
  return [...rows].map((r) => ({ date: r.date, itemId: r.item_id, slot: r.slot, used: r.used }));
}

/** Monday of the week (or 1st of the month) that contains iso. */
export function periodStart(iso: string, period: string) {
  if (period === 'month') return `${iso.slice(0, 7)}-01`;
  const dow = (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(iso, -dow);
}
function periodEnd(start: string, period: string) {
  if (period === 'month') {
    const d = new Date(`${start}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + 1);
    return addDays(d.toISOString().slice(0, 10), -1);
  }
  return addDays(start, 6);
}

/** Project items: count of jobs due in that period. */
export async function projectLoad(tenantId: string, itemId: string, from: string, to: string, excludeBookingId?: string | null, tx: Tx | typeof db = db) {
  const rows = await tx.execute<{ due: string; n: number }>(dsql`
    SELECT b.delivery_date::text AS due, count(DISTINCT b.id)::int AS n
    FROM bookings b JOIN booking_lines bl ON bl.booking_id = b.id
    WHERE b.tenant_id = ${tenantId} AND ${HOLDING} AND bl.item_id = ${itemId}
      AND b.delivery_date BETWEEN ${from}::date AND ${to}::date
      ${excludeBookingId ? dsql`AND b.id <> ${excludeBookingId}` : dsql``}
    GROUP BY 1`);
  return [...rows];
}

export interface DayAvail { date: string; free: number; off?: boolean; slots?: { name: string; free: number }[] }

/** Free qty per date for one item (day / slot kinds). */
export async function availability(tenantId: string, item: Item, from: string, to: string): Promise<DayAvail[]> {
  const use = await usage(tenantId, from, to, [item.id]);
  const off = await getOffDays(tenantId);
  const slots = (item.slots as { name: string }[]) ?? [];
  return dateRange(from, to).map((date) => {
    if (isOff(off, date, item.id)) return { date, free: 0, off: true, ...(item.kind === 'slot' ? { slots: slots.map((s) => ({ name: s.name, free: 0 })) } : {}) };
    const today = use.filter((u) => u.date === date);
    if (item.kind === 'slot' && slots.length) {
      // A whole-day booking (slot '') takes every slot.
      const whole = today.filter((u) => !u.slot).reduce((s, u) => s + u.used, 0);
      const s = slots.map((sl) => ({ name: sl.name, free: Math.max(0, item.stockQty - whole - today.filter((u) => u.slot === sl.name).reduce((a, u) => a + u.used, 0)) }));
      return { date, free: Math.min(...s.map((x) => x.free)), slots: s };
    }
    return { date, free: Math.max(0, item.stockQty - today.reduce((s, u) => s + u.used, 0)) };
  });
}

/** Free project places per period (week/month) between from and to. */
export async function projectAvailability(tenantId: string, item: Item, from: string, to: string) {
  const first = periodStart(from, item.capacityPeriod);
  const last = periodEnd(periodStart(to, item.capacityPeriod), item.capacityPeriod);
  const load = await projectLoad(tenantId, item.id, first, last);
  const out: { start: string; end: string; used: number; free: number }[] = [];
  for (let s = first; s <= to && out.length < 60; ) {
    const e = periodEnd(s, item.capacityPeriod);
    const used = load.filter((l) => l.due >= s && l.due <= e).reduce((a, l) => a + l.n, 0);
    out.push({ start: s, end: e, used, free: item.capacity > 0 ? Math.max(0, item.capacity - used) : 999 });
    s = addDays(e, 1);
  }
  return out;
}

export interface Clash { itemId: string; name: string; date: string; slot?: string; free: number; need: number; off?: boolean }

/** Lines that do not fit. Empty = OK. Enquiries are never checked. */
export async function findClashes(
  tenantId: string,
  b: { fromDate: string; toDate: string; deliveryDate?: string | null; lines: { itemId: string; qty: number; slot?: string }[] },
  excludeBookingId: string | null,
  tx: Tx | typeof db = db,
): Promise<Clash[]> {
  const itemIds = [...new Set(b.lines.map((l) => l.itemId))];
  const items = await tx.select().from(schema.items).where(and(eq(schema.items.tenantId, tenantId), inArray(schema.items.id, itemIds)));
  const byId = new Map(items.map((i) => [i.id, i]));
  const use = await usage(tenantId, b.fromDate, b.toDate, itemIds, excludeBookingId, tx);
  const off = await getOffDays(tenantId, tx);
  const out: Clash[] = [];
  for (const id of itemIds) {
    const item = byId.get(id);
    if (!item) continue;
    const lines = b.lines.filter((l) => l.itemId === id);
    if (item.kind === 'project') {
      if (b.deliveryDate && isOff(off, b.deliveryDate, id)) {
        out.push({ itemId: id, name: item.name, date: b.deliveryDate, free: 0, need: 1, off: true });
        continue;
      }
      if (!item.capacity || !b.deliveryDate) continue;
      const s = periodStart(b.deliveryDate, item.capacityPeriod);
      const load = await projectLoad(tenantId, id, s, periodEnd(s, item.capacityPeriod), excludeBookingId, tx);
      const used = load.reduce((a, l) => a + l.n, 0);
      if (used + 1 > item.capacity) out.push({ itemId: id, name: item.name, date: s, free: Math.max(0, item.capacity - used), need: 1 });
      continue;
    }
    for (const date of dateRange(b.fromDate, b.toDate)) {
      if (isOff(off, date, id)) {
        out.push({ itemId: id, name: item.name, date, free: 0, need: lines.reduce((a, l) => a + l.qty, 0), off: true });
        continue;
      }
      const today = use.filter((u) => u.itemId === id && u.date === date);
      if (item.kind === 'slot') {
        const whole = today.filter((u) => !u.slot).reduce((a, u) => a + u.used, 0);
        for (const l of lines) {
          const taken = l.slot ? whole + today.filter((u) => u.slot === l.slot).reduce((a, u) => a + u.used, 0) : today.reduce((a, u) => a + u.used, 0);
          const need = lines.filter((x) => x.slot === l.slot).reduce((a, x) => a + x.qty, 0);
          if (taken + need > item.stockQty) out.push({ itemId: id, name: item.name, date, slot: l.slot, free: Math.max(0, item.stockQty - taken), need });
        }
      } else {
        const need = lines.reduce((a, l) => a + l.qty, 0);
        const taken = today.reduce((a, u) => a + u.used, 0);
        if (taken + need > item.stockQty) out.push({ itemId: id, name: item.name, date, free: Math.max(0, item.stockQty - taken), need });
      }
    }
  }
  return out.filter((c, i, a) => a.findIndex((x) => x.itemId === c.itemId && x.date === c.date && x.slot === c.slot) === i);
}
