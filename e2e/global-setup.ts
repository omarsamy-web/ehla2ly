// Creates one active shop with a barber, a service and working hours, through the public API only.
const API = process.env.E2E_API_URL ?? 'http://127.0.0.1:3000';
async function call(path: string, method: string, body?: object, token?: string) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok && r.status !== 409) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(j)}`);
  return j;
}
const session = async (phone: string, name: string) => {
  const r = await call('/auth/register', 'POST', { phone, password: 'E2e-password-1', name });
  return r.token ? r : call('/auth/login', 'POST', { phone, password: 'E2e-password-1' });
};

export default async function setup() {
  const owner = await session('01011100001', 'E2E Owner');
  const admin = await session('01022222222', 'E2E Admin'); // ADMIN_PHONES makes this number an admin
  const shops = await call('/shops/mine', 'GET', undefined, owner.token);
  if (shops.some((s: any) => s.name_en === 'E2E Barber Shop')) return;
  const shop = await call('/shops', 'POST', { nameAr: 'صالون الاختبار', nameEn: 'E2E Barber Shop', city: 'Cairo', lat: 30.0444, lng: 31.2357 }, owner.token);
  await call(`/admin/shops/${shop.id}/status`, 'PATCH', { status: 'active' }, admin.token);
  await call(`/shops/${shop.id}/services`, 'POST', { nameAr: 'حلاقة', nameEn: 'Haircut', durationMin: 30, pricePiasters: 15000 }, owner.token);
  const barber = await call(`/shops/${shop.id}/barbers`, 'POST', { phone: '01033300001', name: 'E2E Hassan' }, owner.token);
  await call(`/barbers/${barber.id}/working-hours`, 'PUT', { hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '10:00', end: '22:00' })) }, owner.token);
}
