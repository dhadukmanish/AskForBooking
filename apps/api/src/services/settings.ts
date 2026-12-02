import { and, eq } from 'drizzle-orm';
import { DEFAULT_WA_TEMPLATES } from '@afb/shared';
import { db, schema, type Tx } from '../db/client';

export async function getSetting<T = Record<string, unknown>>(tenantId: string, key: string, tx: Tx | typeof db = db): Promise<T> {
  const [row] = await tx.select().from(schema.settings).where(and(eq(schema.settings.tenantId, tenantId), eq(schema.settings.key, key)));
  return (row?.value ?? {}) as T;
}

export async function setSetting(tenantId: string, key: string, value: unknown, tx: Tx | typeof db = db) {
  await tx
    .insert(schema.settings)
    .values({ tenantId, key, value })
    .onConflictDoUpdate({ target: [schema.settings.tenantId, schema.settings.key], set: { value, updatedAt: new Date() } });
}

export interface WaStored {
  enabled?: boolean;
  apiUrl?: string;
  tokenEnc?: string | null;
  device?: string;
  autoOnBooking?: boolean;
  autoOnPayment?: boolean;
  templates?: Partial<typeof DEFAULT_WA_TEMPLATES>;
}
export const waTemplates = (s: WaStored) => ({ ...DEFAULT_WA_TEMPLATES, ...(s.templates ?? {}) });


/** Booking number series: prefix + running number. */
export interface BookingSeries { prefix: string; next: number }
export async function nextBookingNo(tenantId: string, tx: Tx) {
  const s = await getSetting<Partial<BookingSeries>>(tenantId, 'booking-series', tx);
  const prefix = s.prefix ?? 'BK-';
  const next = s.next ?? 1;
  await setSetting(tenantId, 'booking-series', { prefix, next: next + 1 }, tx);
  return `${prefix}${String(next).padStart(4, '0')}`;
}
