# 7la2 (ehla2ly)

Barber booking app and web platform for Egypt. See the phased plan: https://claude.ai/artifact/KuHNAdiXDMRe3xu1cTmVWv

## Phase 1 status

| Part | State |
| --- | --- |
| `backend/` NestJS API: SMS OTP login, shops, barbers, services, working hours, nearby search, availability, bookings, reviews | first slice done, tested against Postgres |
| Phase 2 backend: loyalty (per shop, 10 visits then free), KPIs, barber/shop/admin dashboard numbers | done, tested |
| Phase 3 backend: online payment flow (sandbox provider), signed webhook, refunds, promo codes, payouts, finance summary, favourites, rebooking | done, tested; real provider not connected |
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

## Phase 3 rules

- **Online booking** (`paymentMethod: "online"`) holds the slot as `pending_payment` for 15 minutes and returns a payment page URL. The provider confirms through `POST /payments/webhook/:provider`, signed with HMAC-SHA256 of the raw body in `x-signature`. Repeated deliveries are safe. An unpaid hold expires and frees the slot. A payment that arrives after expiry is recorded and flagged `needs_refund` for the admin.
- **Real provider**: only a `SandboxProvider` exists. To go live, implement `PaymentProvider` (`createCharge`, `refund`) for your aggregator (for example Paymob or Fawry Pay), verify that provider's own webhook signature, and set a webhook secret. Online booking is refused in production while the sandbox provider is in use. Payment methods (Vodafone Cash, Fawry, InstaPay, cards) are chosen on the provider's payment page, so confirm with the provider which ones it offers.
- **Refunds**: cancelling a paid booking at least 2 hours before the visit refunds it automatically. Later cancellations keep the payment (the platform holds it for now). The admin can refund any paid, not-yet-completed payment.
- **Promo codes**: percent or fixed, optional shop, use limit and dates. One use per client. The use is returned if the booking is cancelled or expires. A promo cannot be combined with a loyalty voucher.
- **Payouts**: online-paid completed visits are grouped per shop into a pending payout, once. Cash visits are not included. The fee is `PLATFORM_FEE_PCT` (default 0) unless given when generating.
