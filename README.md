# AskForBooking

Booking app for freelancers and rental businesses (LED, sound, photographer, video editor, farm house, decor…):
items / services with rates, calendar of booked dates, charges and outstanding per party, and free dates sent on WhatsApp.

Gujarati-first, mobile-first. Multi-tenant SaaS (super admin creates businesses). Read `CLAUDE.md` and `docs/PLAN.md`.

## Run locally

```bash
pnpm install                 # creates pnpm-lock.yaml — commit it (Docker builds need it)
docker run -d --name afb-db -e POSTGRES_USER=afb -e POSTGRES_PASSWORD=afb -e POSTGRES_DB=afb -p 5432:5432 postgres:16-alpine
cp apps/api/.env.example apps/api/.env
pnpm db:generate             # first time: creates apps/api/drizzle/0000_*.sql — commit it
pnpm db:migrate && SEED_DEMO=true pnpm db:seed
pnpm dev                     # web http://localhost:5173  ·  superadmin / Admin@1234  ·  demo / Demo@1234
pnpm -r typecheck
```

## Deploy

`docs/DEPLOY.md` — https://booking.pratishthabridal.in on the shared VPS, loopback 127.0.0.1:8096.
