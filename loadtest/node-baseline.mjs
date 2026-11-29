// Dependency-free load baseline (use k6 for real runs). Usage: node loadtest/node-baseline.mjs [apiUrl] [seconds] [concurrency]
const API = process.argv[2] ?? 'http://127.0.0.1:3000', secs = Number(process.argv[3] ?? 15), conc = Number(process.argv[4] ?? 50);
const lat = [], errs = {}; let n = 0; const end = Date.now() + secs * 1000;
const shop = (await (await fetch(`${API}/shops/nearby?lat=30.0444&lng=31.2357&radiusKm=50`)).json())[0];
const detail = await (await fetch(`${API}/shops/${shop.id}`)).json();
const day = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
const urls = [`/shops/nearby?lat=30.0444&lng=31.2357&radiusKm=20`, `/shops/${shop.id}`, `/barbers/${detail.barbers[0].id}/availability?date=${day}&serviceIds=${detail.services[0].id}`];
async function worker() {
  while (Date.now() < end) {
    const t = performance.now();
    try { const r = await fetch(API + urls[n++ % urls.length]); await r.arrayBuffer(); if (!r.ok) errs[r.status] = (errs[r.status] ?? 0) + 1; } catch { errs.net = (errs.net ?? 0) + 1; }
    lat.push(performance.now() - t);
  }
}
await Promise.all(Array.from({ length: conc }, worker));
lat.sort((a, b) => a - b);
const p = (q) => lat[Math.min(lat.length - 1, Math.floor(lat.length * q))].toFixed(0);
console.log(JSON.stringify({ requests: lat.length, rps: Math.round(lat.length / secs), concurrency: conc, p50_ms: +p(0.5), p95_ms: +p(0.95), p99_ms: +p(0.99), errors: errs }));
