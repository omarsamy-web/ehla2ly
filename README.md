# 7la2 (ehla2ly)

Barber booking app and web platform for Egypt. See the phased plan: https://claude.ai/artifact/KuHNAdiXDMRe3xu1cTmVWv

## Phase 1 status

| Part | State |
| --- | --- |
| `backend/` NestJS API: phone + password login (SMS code login kept in the API), shops, barbers, services, working hours, nearby search, availability, bookings, reviews | first slice done, tested against Postgres |
| Phase 2 backend: loyalty (per shop, 10 visits then free), KPIs, barber/shop/admin dashboard numbers | done, tested |
| Phase 3 backend: online payment flow (sandbox provider), signed webhook, refunds, promo codes, payouts, finance summary, favourites, rebooking | done, tested; real provider not connected |
| Phase 4 backend: subscription plans, barber limits, featured listings, city filter, referral codes and credit | done, tested |
| Web app (owner, barber, admin dashboards) | next |
| Flutter client app | next |

## Run the backend

Needs Node 22.9 or newer and a PostgreSQL 14+ database.

```bash
cd backend
cp .env.example .env        # set DATABASE_URL and JWT_SECRET; add your number to ADMIN_PHONES
npm install
npm run build && npm start  # reads .env, applies migrations, listens on PORT (default 3000)
```

- **First admin**: put your mobile number in `ADMIN_PHONES`, create an account or sign in with it, and that account becomes admin.
- **Tests**: `npm test` needs Postgres. Set `TEST_DATABASE_URL` (default `postgres://ehla:ehla@localhost:5432/ehla2ly_test`). The tests DROP the public schema of that database, so never point it at real data.
- **Production**: the server refuses to start with `NODE_ENV=production` until a real SMS provider replaces the dev sender, and online booking stays refused until a real payment provider replaces the sandbox one.

## Run the web app (React)

```
cd web
npm install
npm run dev        # http://localhost:5173, proxies /api to the backend on port 3000
```

Set `API_TARGET` if the backend runs elsewhere (see `web/.env.example`). Pages: nearby shops and booking (client), my bookings and account (referral, loyalty, favourites), owner dashboard, barber dashboard, admin. Arabic (RTL) is the default; there is an English toggle. Sign in is by mobile number and password (`/login`); new people create an account at `/register`.

## Decisions worth knowing

- **Nearby shops** use a bounding box plus haversine on plain `lat`/`lng` columns, not PostGIS. It is plenty for thousands of shops and runs on any Postgres. Move to PostGIS when shop counts or queries need it.
- **No double booking**: a Postgres exclusion constraint (`no_overlap`) rejects overlapping active bookings for one barber, even under concurrent requests.
- **Passwords** are hashed with scrypt. 5 wrong passwords lock that number for 15 minutes. Signing up with a number that already has an account is refused, so an account cannot be taken over. A signed-in user can set or change a password with `POST /auth/password`.
- **OTP** (still in the API, no longer used by the web app) codes are hashed, expire in 5 minutes, allow 3 requests per 10 minutes and 5 wrong tries. The dev sender only logs the code in the server log. A real Egyptian SMS provider must be plugged in behind `SmsSender` before launch.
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

## Phase 4 rules

- **Subscriptions**: the admin defines plans (price per month, optional barber limit, whether featuring is included) and records a shop's subscription after the shop paid outside the app. A new subscription starts when the current one ends. There is no online billing for subscriptions yet.
- **Barber limit**: a shop with an active plan cannot add more barbers than the plan allows. A shop with no plan is limited only by `FREE_MAX_BARBERS` (unset means no limit, so the pilot is unaffected).
- **Featured listings**: the admin can feature a shop for N days, or the shop's plan can include it. Featured shops list first in nearby search; `sort=distance` turns that off. `city` filters by city, so Alexandria works as soon as shops there are added.
- **Referrals**: every user has a code (`GET /referrals/me`). A new account that signs up with a friend's code is linked once. When that friend's first visit is completed, both get `REFERRAL_CREDIT_PIASTERS` (0 by default, so nothing is given until you choose an amount). Credit is a ledger; it is spent with `useCredits: true` when booking, capped at the price, and returned if the booking is cancelled or the payment hold expires.

## Not built yet (needs a decision or an account first)

Gift vouchers, push campaigns (needs Firebase keys and the apps), home-service barbers, waiting list, subscription billing in the app, credit expiry.

## Design

Apple-style interface (iOS / Human Interface Guidelines feel): the system font (SF Pro and SF Arabic on Apple devices, Inter and IBM Plex Sans Arabic elsewhere), a grouped grey background with white rounded surfaces and no borders, frosted-glass bars, capsule buttons, segmented controls, iOS switches, large titles, and a frosted tab bar on phones. Light and dark follow the system setting; digits are Western everywhere.

Brand: **Ehlaqly / احلقلي**. The logo files are in `web/public/brand` (symbol in light, reversed, black and white versions, plus the customer and partner app icons), and `web/public/favicon.svg` is the customer app icon. In the web app the symbol is drawn by `web/src/components/Logo.jsx`, so it takes the colour of the surface it sits on. Ehlaqly blue `#1F4BD8` is the tint colour; navy `#0E1530`, red `#CF3420` and gold `#FFC445` appear in the logo and the shop cards. An earlier pass with the unslop skill by Damir Sokolovsky (@heydamir, CC BY 4.0, https://github.com/heydamir/unslop) set the Western digits, skip link and accessibility details that are kept here.


## Production readiness
See [docs/production-readiness.md](docs/production-readiness.md) for what is proven, what is open, and the external sign-offs still needed.
