# 7la2 (ehla2ly)

Barber booking app and web platform for Egypt. See the phased plan: https://claude.ai/artifact/KuHNAdiXDMRe3xu1cTmVWv

## Phase 1 status

| Part | State |
| --- | --- |
| `backend/` NestJS API: SMS OTP login, shops, barbers, services, working hours, nearby search, availability, bookings, reviews | first slice done, tested against Postgres |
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
