// k6 load test: browsing plus booking mix. Run against STAGING, never production.
//   k6 run -e API=https://staging-api.example.eg -e BARBER_ID=1 -e SERVICE_ID=1 loadtest/k6-booking.js
// Start the API with RATE_LIMIT_OFF=1 for the run, otherwise per-IP limits (correctly) block a single load generator.
// Pass thresholds below are PROPOSED starting numbers; set them with the owner before treating them as an acceptance gate.
import http from 'k6/http';
import { check, sleep } from 'k6';

const API = __ENV.API || 'http://127.0.0.1:3000';
const BARBER = __ENV.BARBER_ID || '1';
const SERVICE = __ENV.SERVICE_ID || '1';

export const options = {
  scenarios: {
    browse: { executor: 'ramping-vus', exec: 'browse', startVUs: 0, stages: [{ duration: '1m', target: 100 }, { duration: '3m', target: 100 }, { duration: '30s', target: 0 }] },
    book: { executor: 'constant-arrival-rate', exec: 'book', rate: 5, timeUnit: '1s', duration: '4m', preAllocatedVUs: 20 },
  },
  thresholds: {
    'http_req_failed{scenario:browse}': ['rate<0.01'],
    'http_req_duration{scenario:browse}': ['p(95)<500'],
    'http_req_duration{scenario:book}': ['p(95)<1000'],
    checks: ['rate>0.99'],
  },
};

export function browse() {
  const list = http.get(`${API}/shops/nearby?lat=30.0444&lng=31.2357&radiusKm=20`);
  check(list, { 'nearby 200': (r) => r.status === 200 });
  const day = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const av = http.get(`${API}/barbers/${BARBER}/availability?date=${day}&serviceIds=${SERVICE}`);
  check(av, { 'availability 200': (r) => r.status === 200 });
  sleep(1 + Math.random() * 2);
}

// Each iteration is a new client: register, pick a free slot, book it. 409 slot_taken is a correct answer under contention.
export function book() {
  const phone = '010' + String(Math.floor(1e7 + Math.random() * 9e7));
  const reg = http.post(`${API}/auth/register`, JSON.stringify({ phone, password: 'load-test-pass-1' }), { headers: { 'Content-Type': 'application/json' } });
  if (!check(reg, { 'register 201': (r) => r.status === 201 })) return;
  const token = reg.json('token');
  const day = new Date(Date.now() + (2 + Math.floor(Math.random() * 10)) * 86400000).toISOString().slice(0, 10);
  const slots = http.get(`${API}/barbers/${BARBER}/availability?date=${day}&serviceIds=${SERVICE}`).json('slots') || [];
  if (!slots.length) return;
  const startsAt = slots[Math.floor(Math.random() * slots.length)];
  const res = http.post(`${API}/bookings`, JSON.stringify({ barberId: BARBER, serviceIds: [SERVICE], startsAt }),
    { headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } });
  check(res, { 'booked or slot taken': (r) => r.status === 201 || r.status === 409 });
}
