import { z } from 'zod';

const str = (max = 200) => z.string().trim().max(max);
const optStr = (max = 200) => z.string().trim().max(max).optional().default('');
const money = z.coerce.number().min(0).max(1e11);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a date');

export const loginSchema = z.object({ username: str(80).min(1, 'Enter username'), password: z.string().min(1, 'Enter password').max(200) });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(6, 'At least 6 characters').max(100) });


export const partySchema = z.object({
  name: str(120).min(1, 'Name is required'),
  company: optStr(120),
  mobile: optStr(20),
  whatsapp: optStr(20),
  city: optStr(80),
  gstin: optStr(15).transform((v) => v.toUpperCase()),
  notes: optStr(500),
  isActive: z.boolean().optional().default(true),
});
export type PartyInput = z.infer<typeof partySchema>;

export const ITEM_KINDS = ['day', 'slot', 'project'] as const;
export const ITEM_UNITS = ['day', 'hour', 'piece', 'person', 'event'] as const;
export const slotDefSchema = z.object({ name: str(30).min(1), from: optStr(5), to: optStr(5), rate: z.coerce.number().min(0).default(0) });
export const itemSchema = z.object({
  name: str(120).min(1, 'Name is required'),
  category: optStr(60),
  kind: z.enum(ITEM_KINDS).default('day'),
  unit: z.enum(ITEM_UNITS).default('day'),
  rate: z.coerce.number().min(0).default(0),
  stockQty: z.coerce.number().int().min(1).max(9999).default(1),
  slots: z.array(slotDefSchema).max(8).default([]),
  capacity: z.coerce.number().int().min(0).max(999).default(0),
  capacityPeriod: z.enum(['week', 'month']).default('week'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#5B5FC7'),
  isActive: z.boolean().optional().default(true),
});
export type ItemInput = z.infer<typeof itemSchema>;

export const bookingLineSchema = z.object({
  itemId: z.string().uuid(),
  qty: z.coerce.number().int().min(1).max(9999).default(1),
  rate: z.coerce.number().min(0).default(0),
  days: z.coerce.number().int().min(1).max(366).default(1),
  slot: optStr(30),
});
export const BOOKING_STATUSES = ['enquiry', 'confirmed', 'done', 'cancelled'] as const;
export const bookingSchema = z
  .object({
    partyId: z.string().uuid({ message: 'Select a party' }),
    fromDate: isoDate,
    toDate: isoDate,
    venue: optStr(200),
    event: optStr(120),
    status: z.enum(BOOKING_STATUSES).default('confirmed'),
    guests: z.coerce.number().int().min(0).default(0),
    extraCharges: z.coerce.number().min(0).default(0),
    discount: z.coerce.number().min(0).default(0),
    deposit: z.coerce.number().min(0).default(0),
    deliveryDate: isoDate.optional().nullable(),
    workStatus: z.enum(['', 'received', 'editing', 'delivered']).default(''),
    notes: optStr(1000),
    lines: z.array(bookingLineSchema).min(1, 'Add at least one item').max(50),
    /** optional advance received with the booking */
    advance: z.coerce.number().min(0).default(0),
    advanceMode: z.enum(['cash', 'upi', 'bank', 'cheque']).default('cash'),
  })
  .refine((b) => b.toDate >= b.fromDate, { message: 'To date is before from date', path: ['toDate'] });
export type BookingInput = z.infer<typeof bookingSchema>;

export const paymentSchema = z.object({
  partyId: z.string().uuid(),
  bookingId: z.string().uuid().optional().nullable(),
  payDate: isoDate,
  amount: z.coerce.number().positive('Enter amount'),
  mode: z.enum(['cash', 'upi', 'bank', 'cheque']).default('cash'),
  note: optStr(300),
});
export type PaymentInput = z.infer<typeof paymentSchema>;

/** Booking total from its lines — same on server and in the form. */
export function bookingTotal(b: { lines: { qty: number; rate: number; days: number }[]; extraCharges?: number; discount?: number }) {
  const sub = b.lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.rate) || 0) * (Number(l.days) || 0), 0);
  return Math.round((sub + (Number(b.extraCharges) || 0) - (Number(b.discount) || 0)) * 100) / 100;
}

export const companySchema = z.object({
  name: str().min(1, 'Business name is required'),
  legalName: optStr(),
  gstin: optStr(15).transform((v) => v.toUpperCase()),
  pan: optStr(10).transform((v) => v.toUpperCase()),
  stateCode: optStr(2),
  address: optStr(500),
  city: optStr(80),
  pincode: optStr(10),
  phone: optStr(30),
  email: optStr(120),
  logo: z.string().max(400_000).optional().default(''),
  signature: z.string().max(300_000).optional().default(''),
  bankName: optStr(100),
  accountName: optStr(100),
  accountNo: optStr(40),
  ifsc: optStr(20),
  branch: optStr(100),
  upiId: optStr(80),
  terms: optStr(2000),
});
export type CompanyInput = z.infer<typeof companySchema>;

export const waConfigSchema = z.object({
  enabled: z.boolean(),
  apiUrl: z.string().trim().url().max(200),
  token: z.string().trim().max(200).optional(), // empty keeps the saved one
  device: optStr(100),
  autoOnBooking: z.boolean().optional().default(false),
  autoOnPayment: z.boolean().optional().default(false),
  templates: z.object({ booking: str(1500), payment: str(1500), reminder: str(1500), availability: str(1500) }).partial().optional(),
});

export const tenantSchema = z.object({
  businessName: str().min(1, 'Business name is required'),
  contactName: optStr(100),
  phone: optStr(30),
  email: optStr(120),
  stateCode: optStr(2),
  gstin: optStr(15).transform((v) => v.toUpperCase()),
  plan: optStr(40),
  subscription: z.enum(['trial', 'paid']).default('paid'),
  validUntil: isoDate,
  maxUsers: z.coerce.number().int().min(1).max(100).default(2),
  maxCompanies: z.coerce.number().int().min(1).max(50).default(1),
  whatsappAllowed: z.boolean().default(true),
  notes: optStr(1000),
});
export const createTenantSchema = tenantSchema.extend({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._@-]{3,60}$/, 'Username: 3-60 letters, digits, . _ - @'),
  password: z.string().min(6, 'Password: at least 6 characters').max(100),
  adminName: optStr(100),
  requestId: z.string().uuid().optional(),
});

export const userSchema = z.object({
  name: str(100).min(1, 'Name is required'),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._@-]{3,60}$/, 'Username: 3-60 letters, digits, . _ - @'),
  password: z.string().max(100).optional(),
  role: z.enum(['admin', 'staff', 'viewer', 'accountant']).default('staff'),
  isActive: z.boolean().default(true),
});

export const accessRequestSchema = z.object({
  name: str(100).min(2, 'Enter your name'),
  businessName: str(200).min(2, 'Enter business name'),
  phone: str(20).min(10, 'Enter a valid mobile number'),
  email: optStr(120),
  city: optStr(80),
  message: optStr(500),
});

export const LANGUAGES = { en: 'English', gu: 'ગુજરાતી', hi: 'हिन्दी' } as const;
export type Lang = keyof typeof LANGUAGES;
export const langSchema = z.enum(['en', 'gu', 'hi']);

/** Super admin: starting settings applied to every new client / firm. */
export const platformDefaultsSchema = z.object({
  defaultGstRate: z.coerce.number().min(0).max(100).default(18),
  hsnDigits: z.coerce.number().refine((v) => v === 4 || v === 6).default(4),
  prefix: str(30).default('INV/{FY}/'),
  dueDays: z.coerce.number().int().min(0).max(365).default(15),
  priceIncludesTax: z.boolean().default(false),
  roundOff: z.boolean().default(true),
  terms: str(1000).default('Goods once sold will not be taken back.\nSubject to local jurisdiction.'),
  template: z.enum(['classic', 'modern', 'compact', 'minimal', 'textile', 'thermal']).default('classic'),
  language: langSchema.default('en'),
  trialDays: z.coerce.number().int().min(1).max(90).default(7),
});
export type PlatformDefaults = z.infer<typeof platformDefaultsSchema>;
export const DEFAULT_PLATFORM_DEFAULTS: PlatformDefaults = platformDefaultsSchema.parse({});
