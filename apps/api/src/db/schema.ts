import { sql } from 'drizzle-orm';
import { boolean, customType, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

/** numeric column read/written as a JS number (postgres-js returns numeric as text). */
const numeric = customType<{ data: number; driverData: string; config: { precision: number; scale: number } }>({
  dataType: (c) => `numeric(${c?.precision ?? 14}, ${c?.scale ?? 2})`,
  fromDriver: (v) => Number(v),
  toDriver: (v) => String(v),
});

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();
const amount = (name: string) => numeric(name, { precision: 14, scale: 2 }).notNull().default(0);

/** A client business that bought the software. Super admin creates it and sets its validity. */
export const tenants = pgTable('tenants', {
  id: id(),
  businessName: text('business_name').notNull(),
  contactName: text('contact_name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  plan: text('plan').notNull().default(''),
  /** trial | paid — shown to super admin and as a banner to trial clients. */
  subscription: text('subscription').notNull().default('paid'),
  validFrom: date('valid_from').notNull().default(sql`CURRENT_DATE`),
  validUntil: date('valid_until').notNull(),
  status: text('status').notNull().default('active'), // active | suspended
  maxUsers: integer('max_users').notNull().default(2),
  whatsappAllowed: boolean('whatsapp_allowed').notNull().default(true),
  notes: text('notes').notNull().default(''),
  /** Multi-company: extra firms point to the main account; validity / status come from the main account. */
  parentId: uuid('parent_id'),
  maxCompanies: integer('max_companies').notNull().default(1),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** tenantId null = super admin. Usernames are unique across the whole platform (one login page). */
export const users = pgTable(
  'users',
  {
    id: id(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // superadmin | admin | staff
    name: text('name').notNull().default(''),
    username: text('username').notNull(),
    passwordHash: text('password_hash').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    tokenVersion: integer('token_version').notNull().default(0),
    lastTenantId: uuid('last_tenant_id'),
    /** UI language: en | gu | hi */
    language: text('language').notNull().default('en'),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('users_username_uq').on(t.username), index('users_tenant_idx').on(t.tenantId)],
);

/** Per-tenant settings blobs: company, invoice, whatsapp. */
export const settings = pgTable(
  'settings',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    value: jsonb('value').notNull().default({}),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.key] })],
);

/** Platform-wide settings (super admin): branding, platform WhatsApp. */
export const platformSettings = pgTable('platform_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull().default({}),
  updatedAt: updatedAt(),
});

/** Party = the client / company that books. */
export const parties = pgTable(
  'parties',
  {
    id: id(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    company: text('company').notNull().default(''),
    mobile: text('mobile').notNull().default(''),
    whatsapp: text('whatsapp').notNull().default(''),
    city: text('city').notNull().default(''),
    gstin: text('gstin').notNull().default(''),
    notes: text('notes').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index('parties_tenant_idx').on(t.tenantId, t.name)],
);

/** Item / service the freelancer rents or sells. kind decides how availability works. */
export const items = pgTable(
  'items',
  {
    id: id(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    category: text('category').notNull().default(''),
    kind: text('kind').notNull().default('day'), // day | slot | project
    unit: text('unit').notNull().default('day'), // day | hour | piece | person | event
    rate: amount('rate'),
    stockQty: integer('stock_qty').notNull().default(1),
    /** kind=slot: [{ name, from, to, rate }] */
    slots: jsonb('slots').notNull().default([]),
    /** kind=project: max projects due per capacityPeriod */
    capacity: integer('capacity').notNull().default(0),
    capacityPeriod: text('capacity_period').notNull().default('week'), // week | month
    color: text('color').notNull().default('#5B5FC7'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index('items_tenant_idx').on(t.tenantId, t.name)],
);

export const bookings = pgTable(
  'bookings',
  {
    id: id(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    bookingNo: text('booking_no').notNull(),
    partyId: uuid('party_id').notNull().references(() => parties.id),
    fromDate: date('from_date').notNull(),
    toDate: date('to_date').notNull(),
    venue: text('venue').notNull().default(''),
    event: text('event').notNull().default(''),
    status: text('status').notNull().default('confirmed'), // enquiry | confirmed | done | cancelled
    guests: integer('guests').notNull().default(0),
    extraCharges: amount('extra_charges'),
    discount: amount('discount'),
    total: amount('total'),
    /** refundable, not income */
    deposit: amount('deposit'),
    /** kind=project */
    deliveryDate: date('delivery_date'),
    workStatus: text('work_status').notNull().default(''), // received | editing | delivered
    notes: text('notes').notNull().default(''),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('bookings_no_uq').on(t.tenantId, t.bookingNo),
    index('bookings_dates_idx').on(t.tenantId, t.fromDate, t.toDate),
    index('bookings_party_idx').on(t.tenantId, t.partyId),
  ],
);

export const bookingLines = pgTable(
  'booking_lines',
  {
    id: id(),
    bookingId: uuid('booking_id').notNull().references(() => bookings.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id').notNull().references(() => items.id),
    sortOrder: integer('sort_order').notNull().default(0),
    qty: integer('qty').notNull().default(1),
    rate: amount('rate'),
    days: integer('days').notNull().default(1),
    slot: text('slot').notNull().default(''),
    amount: amount('amount'),
  },
  (t) => [index('booking_lines_booking_idx').on(t.bookingId), index('booking_lines_item_idx').on(t.itemId)],
);

export const payments = pgTable(
  'payments',
  {
    id: id(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    bookingId: uuid('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
    partyId: uuid('party_id').notNull().references(() => parties.id),
    payDate: date('pay_date').notNull(),
    amount: amount('amount'),
    mode: text('mode').notNull().default('cash'), // cash | upi | bank | cheque
    note: text('note').notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [index('payments_party_idx').on(t.tenantId, t.partyId), index('payments_booking_idx').on(t.bookingId)],
);

/** WhatsApp outbox: saved first, a background worker sends and retries (pattern from Keshav). */
export const whatsappMessages = pgTable(
  'whatsapp_messages',
  {
    id: id(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }), // null = platform message
    eventType: text('event_type').notNull(), // INVOICE | PAYMENT | REMINDER | TEST | CREDENTIALS
    refId: uuid('ref_id'),
    toNumber: text('to_number').notNull(),
    message: text('message').notNull(),
    mediaUrl: text('media_url'),
    status: text('status').notNull().default('PENDING'), // PENDING | SENT | DELIVERED | READ | FAILED
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    providerMessageId: text('provider_message_id'),
    error: text('error'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('wa_status_idx').on(t.status, t.nextAttemptAt), index('wa_tenant_idx').on(t.tenantId, t.createdAt)],
);

/** "Request a demo / account" form on the login page → super admin inbox. */
export const accessRequests = pgTable('access_requests', {
  id: id(),
  name: text('name').notNull(),
  businessName: text('business_name').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull().default(''),
  city: text('city').notNull().default(''),
  message: text('message').notNull().default(''),
  status: text('status').notNull().default('new'), // new | done | rejected
  tenantId: uuid('tenant_id'),
  createdAt: createdAt(),
});

export const activityLog = pgTable(
  'activity_log',
  {
    id: id(),
    tenantId: uuid('tenant_id'),
    userId: uuid('user_id'),
    action: text('action').notNull(),
    detail: text('detail').notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [index('activity_tenant_idx').on(t.tenantId, t.createdAt)],
);

/** Access to more firms of the same group (the user's own firm is users.tenantId). */
export const userTenants = pgTable(
  'user_tenants',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.tenantId] }), index('user_tenants_tenant_idx').on(t.tenantId)],
);
