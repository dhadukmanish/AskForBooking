# AskForBooking — Build Plan

## 1. Data model (Drizzle, all with `tenant_id`)
| Table | Key fields |
|---|---|
| `items` | name, category, **kind** (`day`/`slot`/`project`), unit (`day`/`hour`/`piece`/`person`/`event`), rate, stock_qty, slots (json `[{name,from,to,rate}]`, kind=slot), capacity + capacity_period (`week`/`month`, kind=project), color, active |
| `parties` | name, company, mobile, whatsapp, city, gstin?, notes |
| `bookings` | no (series), party_id, from_date, to_date, venue, event, status (`enquiry`/`confirmed`/`done`/`cancelled`), discount, extra_charges, total, notes |
| `booking_lines` | booking_id, item_id, qty, rate, days, slot (kind=slot), amount |

Bookings also get: guests (per-person rate), deposit (refundable, not income), delivery_date + work_status (`received`/`editing`/`delivered`, kind=project).

### Item kinds (one field decides behaviour)
| kind | Examples | Available when |
|---|---|---|
| `day` | LED, photographer, sound | date × stock_qty |
| `slot` | farm house, hall, studio | date × slot (stock usually 1) |
| `project` | video editing, album | projects due in that week/month < capacity |

### Simple-to-use rules (apply on every screen)
- Booking form shows only the fields of the chosen item's kind; everything else hidden.
- Defaults filled: today, item rate, stock 1, kind `day`. One-tap "+ બુકિંગ" everywhere.
- Max 1 primary action per screen; Gujarati labels, big touch targets (≥44px), no jargon.
- Onboarding: pick business type (LED/rental, photographer, farm house, editor…) → sample items pre-filled, editable.
| `payments` | booking_id, party_id, date, amount, mode (cash/UPI/bank/cheque), note |
| `whatsapp_messages`, `settings`, `tenants`, `users`, `platform` | copied from GST-Invoice |

Computed: booking `paid`, `outstanding`; party outstanding = Σ bookings; my earning = Σ total by period.

## 2. Screens (mobile-first, Gujarati/English)
1. **Dashboard** — today/upcoming bookings, this month earning, total outstanding, quick "Share free dates".
2. **Items / Services** — dynamic add/edit: rate, unit, stock qty.
3. **Parties (Company/Client)** — list + ledger (bookings, payments, outstanding).
4. **Booking form** — party, date range, lines (item, qty, rate auto-filled, days) → live total; availability check per line (red if clash).
5. **Calendar** — month view, booked days coloured per item; tap day → bookings; filter by item.
6. **Availability → WhatsApp** — pick item(s) + month (+ qty) → list free dates → **Send via API** or **Open wa.me**; editable message template.
7. **Payments / Outstanding** — receive payment, ageing list, WhatsApp reminder.
8. **Reports** — earnings by month/item/party, CSV export.
9. **Settings** — business profile, WhatsApp token, message templates, language. **Super admin** — tenants, plans/trial, platform WhatsApp (from GST-Invoice).

## 3. API (Fastify, `/api`)
`items`, `parties`, `bookings` (+`/check` availability for a draft), `payments`, `calendar?month=&item=`,
`availability?from=&to=&item=&qty=`, `whatsapp/send`, `reports/*`, + auth/admin/settings from GST-Invoice.

## 4. Milestones
| # | Work | Done when |
|---|---|---|
| M0 ✅ | Fork GST-Invoice skeleton (auth, tenants, admin, settings, WA, Docker, theme); strip invoice/jobwork/GST | logs in, super admin creates tenant |
| M1 ✅ | Items + Parties CRUD | |
| M2 ✅ | Bookings + lines + availability service (day/slot/project) + clash check | double booking blocked beyond stock/slot/capacity |
| M3 ✅ | Calendar view | |
| M4 ✅ | Availability share (wa.me + API outbox) | free dates of LED for Dec sent to a number |
| M5 ✅ | Payments, outstanding, party ledger, reminders | |
| M6 | Dashboard ✅ + reports + CSV (todo) | |
| M7 | Deploy `booking.pratishthabridal.in` on 8096, backup + auto-deploy cron | `/api/health` ok over https |

## 5. Deploy (copy GST-Invoice `docs/DEPLOY.md`, change)
dir `/opt/askforbooking`, port `8096`, nginx conf `deploy/nginx-booking.pratishthabridal.in.conf`,
`certbot --nginx -d booking.pratishthabridal.in`, backup cron 02:30, compose project name `askforbooking`.

## 6. Open questions (defaults used until answered)
- Sold as SaaS to other freelancers, or only for you? → default **SaaS** (same as GST-Invoice).
- ~~Half-day / slot?~~ → decided: item kinds `day` / `slot` / `project`.
- Public availability link (client sees free dates without login)? → default **later (M8)**.
- GST invoice for a booking? → default **no**; link to GST-Invoice later if needed.

## Status (02-12-2026)
Code for M0–M5 written; not yet compiled (no package install in the build sandbox). Next: `pnpm install`, `pnpm db:generate`, `pnpm -r typecheck`, fix, run locally, then M6 reports and M7 deploy.
