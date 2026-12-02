# AskForBooking — Agent Context

Multi-tenant **booking SaaS for freelancers / rental vendors** (LED wall, sound, decor, photographer, bridal…).
Each tenant adds its own items/services + rates, takes bookings by date, sees a calendar, tracks
charges/payments/outstanding, and sends **available dates on WhatsApp**. Plan: `docs/PLAN.md`.

## References (read only the file you need — save tokens)
| Need | Take from |
|---|---|
| Stack skeleton, auth, tenants, super admin, plans/trial, settings, i18n, Docker, deploy | `dhadukmanish/GST-Invoice` (`apps/api/src/{plugins,services,routes}`, `docs/DEPLOY.md`, `deploy/`) |
| Theme / UI (Fluent purple `brand-*`, `ui.tsx`, `Layout.tsx`, mobile bottom nav) | GST-Invoice `apps/web/tailwind.config.js`, `src/index.css`, `src/components/` |
| WhatsApp (Mital Infosys gateway, encrypted token, outbox + 20 s worker, wa.me fallback) | GST-Invoice `services/whatsapp.ts`, `waClient.ts`, `crypto.ts` |
| Booking, calendar, vacancy → WhatsApp message logic | `dhadukmanish/LensCraft` `modules/bookings/*`, `pages/{CalendarPage,VacancyPage,BookingFormPage}.tsx`, `vacancyMessage` |
| Client's accepted demo UX | `C:\Dhaval Bhai\lenscraft-pwa-fixed\lenscraft-pwa` (Firebase PWA, behaviour only — not code) |

## Locked decisions
- Stack = GST-Invoice: pnpm workspace, **Fastify 5 + Drizzle + Postgres 16**, **Vite + React + TanStack Query + Tailwind**, `packages/shared` (zod schemas, calc, WA message builders).
- `tenant_id` on every business row; every query filters `req.auth.tenantId`. Super admin = `tenant_id NULL`.
- Money = `numeric(12,2)`; dates = `date` (no TZ); app TZ Asia/Kolkata. Outstanding is **computed** (total − paid), never stored.
- Item `kind` decides behaviour: `day` (date × stock_qty), `slot` (date × named slot, e.g. farm house), `project` (deadline + capacity per week/month, e.g. video editing). Availability for all three lives in `services/availability.ts`.
- **Simple first**: forms show only fields for the item's kind, sensible defaults, one primary action per screen. Don't add settings the user didn't ask for.
- WhatsApp: tenant token else shared platform token; always offer free `wa.me` share too.
- UI languages: Gujarati + English (GST-Invoice `i18n.ts` pattern). Mobile-first PWA. Font: Segoe UI → Noto Sans Gujarati.
- **Dates: always `components/DateInput.tsx`** (`DateInput`, `DateRangeInput`; react-day-picker v9, Gujarati locale). Never a raw `<input type="date">`. Show/type **dd-mm-yyyy** (`fmtDate`, `parseDmy` in `packages/shared/src/format.ts`); API and DB use yyyy-mm-dd.

## Code map
- `packages/shared` (`@afb/shared`): zod schemas (`partySchema`, `itemSchema`, `bookingSchema`, `paymentSchema`), `bookingTotal`, date helpers, WhatsApp templates, roles (admin / staff / viewer).
- `apps/api/src/routes/bookings.ts`: parties, items, onboarding, bookings (+ `/check`, `/status`), payments, calendar, availability, dashboard, whatsapp/send.
- `apps/api/src/services/availability.ts`: usage / clash logic for day · slot · project. `services/starter.ts`: sample items per business type.
- `apps/web/src/pages`: Dashboard, Start (onboarding), Calendar, Bookings, BookingForm, BookingView, Share (free dates → WhatsApp), Parties (+ PartyLedger), Items, Payments. Modals in `components/Forms.tsx`.
- Rest (auth, super admin, companies, settings, WhatsApp outbox, Docker, deploy) is the GST-Invoice skeleton, renamed.

## Prod
VPS `213.210.37.67` (shared; also runs gst.pratishthabridal.in on 8095). This app: `/opt/askforbooking`,
loopback **127.0.0.1:8096** (verify `ss -ltnp | grep 8096` empty), domain `booking.pratishthabridal.in`
(A record → 213.210.37.67), host nginx + certbot. Never restart nginx without `nginx -t`; never touch other stacks.
Repo: `github.com/dhadukmanish/AskForBooking` (main → auto-deploy cron, like GST-Invoice).
