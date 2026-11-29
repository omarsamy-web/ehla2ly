# Ehlaqly: production readiness ledger

This file says what is proven, by what evidence, and what is still open. It is **not** a claim that the app is ready to launch.
Anything marked "open" or "external" blocks a public launch.

## Evidence for what is done

| Item | Evidence | How to re-run |
|---|---|---|
| Audit findings fixed (2 high, 7 medium, most low) | `backend/test/security.spec.ts`: 16 reproductions plus 1 phone-verification test; full suite 78 pass on Postgres 16 | `cd backend && TEST_DATABASE_URL=... npm test` |
| Server refuses unsafe config | `configProblems` unit test; `main.ts` calls `assertConfig()` before starting | same |
| Accessibility (WCAG 2 A/AA, automated) | axe-core in `e2e/tests/booking.spec.ts` on home, login, register, phone and desktop | `cd e2e && npx playwright test` |
| Core journey works in a browser | Playwright: sign up, book a slot, see it in My bookings; wrong password; 12 tests on phone and desktop viewports | same |
| Backup restores | `ops/restore-drill.sh`: dump, restore into an empty database, row counts match, `no_overlap` constraint present. Passed on the demo database (tiny data, so restore time means little) | `ops/restore-drill.sh` |
| Read-path performance baseline | `loadtest/node-baseline.mjs`, 50 concurrent, 15 s, laptop-class VM, API and Postgres on one machine, 3 shops: 1592 req/s, p95 54 ms, 0 errors | `node loadtest/node-baseline.mjs` |
| Dependencies | `npm audit --audit-level=high` runs in CI for backend and web; 0 known vulnerabilities today | CI |
| Health checks | `GET /health` (process), `GET /ready` (database) | curl |

## Built but not yet proven in a real environment

- `backend/Dockerfile`: written, not built or run here.
- `loadtest/k6-booking.js`: written, not run (k6 not available here). Thresholds in it are proposals.
- `.github/workflows/e2e.yml`: the same commands pass locally; has not run on GitHub yet.
- Sentry: reports 500 errors when `SENTRY_DSN` is set. Not connected to a real project.
- Phone verification: works with the console SMS sender in tests. `REQUIRE_PHONE_VERIFICATION=1` makes booking need a verified number. It needs a real SMS provider before it can be switched on.

## Open work (needs a decision or a provider)

1. **SMS provider** (Egypt: pick one, for example a local aggregator). Implement `SmsSender` in `backend/src/auth/sms.ts` and bind it in `auth.module.ts`. The console sender writes codes to logs and must never run in production. Then set `REQUIRE_PHONE_VERIFICATION=1`.
2. **Payment gateway** (Paymob or Fawry Pay are the likely choices). Implement `PaymentProvider` (`createCharge`, `refund`) in `backend/src/payments/provider.ts` plus that provider's webhook signature check in `payments.controller.ts`. Card data must never reach our servers: use the gateway's hosted page. Online booking is refused in production until a non-sandbox provider is bound.
3. **Product decisions, left as configuration, no values invented:** platform fee (`PLATFORM_FEE_PCT`), referral credit (`REFERRAL_CREDIT_PIASTERS`), late-cancel policy (`REFUND_WINDOW_HOURS`, currently 2 and set in code), barber commission on free visits.
4. **Staging environment and hosting.** Needs a host choice. CI/CD deploy step not written for that reason.
5. **Point-in-time backups.** `ops/backup.sh` is a daily logical backup. A managed Postgres with PITR should be added and its restore drilled.
6. **Remaining audit items not changed:** BIZ-03 (free-visit farming rule), SEC-06 (invite flow for adding barbers), tokens in localStorage (cookie move), shared rate-limit store for more than one API instance, N+1 queries on two dashboard endpoints.
7. **Pilot:** 3 to 5 real shops, measuring double-booking count (target 0), booking failure rate, no-show rate, and support messages per booking.

## External sign-offs you must obtain (not something code can prove)

1. Independent penetration test, with no high findings open.
2. Payment gateway sandbox sign-off and go-live approval.
3. Lawyer review of Personal Data Protection Law No. 151 of 2020 duties (consent, privacy notice, data subject rights, breach notification, any registration or licence needed) and of the terms of service.
4. A restore drill on production-sized data, with a named owner and date.
5. Load test on staging with agreed thresholds.

## Production environment checklist

- `NODE_ENV=production`, `JWT_SECRET` and `PAYMENT_WEBHOOK_SECRET` (32+ random characters each, stored in a secrets manager), `DATABASE_URL`, `CORS_ORIGINS`, `TRUST_PROXY=1` behind one proxy, `ADMIN_PHONES` for the first admin only.
- Serve the web app and API over HTTPS only. Send CSP and HSTS headers from the web host too (the built app also carries a CSP meta tag).
- Run one API instance, or move rate limits to a shared store first.
- Alert on `/ready` failing and on Sentry error spikes.
