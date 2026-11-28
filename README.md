# 7la2 (ehla2ly)

Barber booking app and web platform for Egypt. See the phased plan: https://claude.ai/artifact/KuHNAdiXDMRe3xu1cTmVWv

## Phase 1 status

| Part | State |
| --- | --- |
| `backend/` NestJS API: SMS OTP login, shops, barbers, services, working hours, nearby search, availability, bookings, reviews | first slice done, tested against Postgres |
| Phase 2 backend: loyalty (per shop, 10 visits then free), KPIs, barber/shop/admin dashboard numbers | done, tested |
| Web app (owner, barber, admin dashboards) | next |
| Flutter client app | next |

## Run the backend

```bash
cd backend
cp .env.example .env        # set DATABASE_URL and JWT_SECRET
npm install
npm test                    # needs Postgres; set TEST_DATABASE_URL (it DROPS the public schema of that database)
npm run build && npm start  # applies migrations on start
```

## Decisions worth knowing

- **Nearby shops** use a bounding box plus haversine on plain `lat`/`lng` columns, not PostGIS. It is plenty for thousands of shops and runs on any Postgres. Move to PostGIS when shop counts or queries need it.
- **No double booking**: a Postgres exclusion constraint (`no_overlap`) rejects overlapping active bookings for one barber, even under concurrent requests.
- **OTP** codes are hashed, expire in 5 minutes, allow 3 requests per 10 minutes and 5 wrong tries. The dev sender only logs the code in the server log. A real Egyptian SMS provider must be plugged in behind `SmsSender` before launch.
- **Times** are stored in UTC and working hours are interpreted as Africa/Cairo local time.
- **Payments** are cash at the shop in Phase 1 (`payment_method` allows only `cash`).

## Phase 2 rules

- **Loyalty** is per client per shop and off by default. A visit counts only after the barber marks it completed *and* the client confirms it (`PATCH /bookings/:id/confirm`). After `visits_required` (default 10) counted visits the client gets a voucher valid 60 days and the counter resets. Free visits never count. Turning loyalty off freezes progress and keeps vouchers. Cancelling a free booking returns the voucher.
- **KPIs** are built from a fixed metric list (completed visits, average rating, on-time rate, no-show rate, repeat-client rate, revenue). The admin assigns a target to one barber, a shop or everyone for a date range. Progress is computed live from bookings and reviews.
- **Barber earnings** are the barber's commission share of completed visit totals, so a free visit earns 0. Whether the shop should still pay the barber on free visits is an open question.
- **On time** means the barber started the visit within 10 minutes of its slot.
