import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseIntPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Db } from '../db/db.service';
import { AuthGuard, AuthUser, CurrentUser, Roles } from '../auth/guards';
import { normalizeEgyptPhone } from '../auth/phone';
import { slotsFor } from '../bookings/slots';
import { expireHoldsForBarber } from '../payments/holds';
import { publicName, text } from '../common/input';
import { RateLimit, RateLimitGuard } from '../common/rate-limit';

const TZ = 'Africa/Cairo';

@Controller()
export class ShopsController {
  constructor(private db: Db) {}

  // --- shops ---------------------------------------------------------------

  /** Any signed-in user can open a shop. It stays "pending" until an admin approves it. */
  @Post('shops')
  @UseGuards(AuthGuard)
  async create(@CurrentUser() u: AuthUser, @Body() b: any) {
    if (!b?.nameAr || typeof b.lat !== 'number' || typeof b.lng !== 'number') throw new BadRequestException('nameAr, lat, lng required');
    const f = { nameAr: text(b.nameAr, 120, 'name'), nameEn: text(b.nameEn, 120, 'name'), address: text(b.address, 250, 'address'), city: text(b.city, 80, 'city'), phone: text(b.phone, 20, 'phone') };
    if (!f.nameAr) throw new BadRequestException('nameAr, lat, lng required');
    if (b.openingHours !== undefined && b.openingHours !== null && JSON.stringify(b.openingHours).length > 2000) throw new BadRequestException('invalid_hours');
    return this.db.tx(async (c) => {
      const { rows } = await c.query(
        `INSERT INTO shops(owner_id, name_ar, name_en, address, city, lat, lng, phone, opening_hours)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [u.id, f.nameAr, f.nameEn, f.address, f.city, b.lat, b.lng, f.phone, b.openingHours ?? null]);
      if (u.role === 'client') await c.query(`UPDATE users SET role='owner' WHERE id=$1`, [u.id]);
      return rows[0];
    });
  }

  @Patch('admin/shops/:id/status')
  @UseGuards(AuthGuard) @Roles('admin')
  async setStatus(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() b: { status: string }) {
    if (!['active', 'pending', 'suspended'].includes(b?.status)) throw new BadRequestException('invalid_status');
    const shop = await this.db.one('UPDATE shops SET status=$2 WHERE id=$1 RETURNING *', [id, b.status]);
    if (!shop) throw new NotFoundException();
    await this.db.query(`INSERT INTO audit_log(actor_id, action, entity, entity_id, details) VALUES ($1,'shop.status','shop',$2,$3)`, [u.id, id, { status: b.status }]);
    return shop;
  }

  /** Nearest active shops. Bounding box narrows the scan, haversine gives the real distance. */
  @Get('shops/nearby')
  async nearby(@Query('lat') latS: string, @Query('lng') lngS: string, @Query('radiusKm') rS = '10', @Query('limit') lS = '30', @Query('city') city?: string, @Query('sort') sort?: string) {
    const lat = Number(latS), lng = Number(lngS);
    const radius = Math.min(Math.max(Number(rS) || 10, 0.5), 50);
    const limit = Math.min(Math.max(parseInt(lS) || 30, 1), 100);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new BadRequestException('lat and lng required');
    const dLat = radius / 111.32;
    const dLng = radius / (111.32 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
    return this.db.query(
      `SELECT * FROM (
         SELECT id, name_ar, name_en, address, city, lat, lng, avg_rating, review_count,
           (COALESCE(featured_until > now(), false) OR EXISTS (SELECT 1 FROM shop_subscriptions ss JOIN subscription_plans sp ON sp.id=ss.plan_id
              WHERE ss.shop_id=shops.id AND ss.status='active' AND ss.starts_at <= now() AND ss.ends_at > now() AND sp.featured_included)) AS featured,
           6371 * 2 * asin(sqrt(
             power(sin(radians(lat - $1) / 2), 2) +
             cos(radians($1)) * cos(radians(lat)) * power(sin(radians(lng - $2) / 2), 2))) AS distance_km
         FROM shops
         WHERE status='active' AND ($7::text IS NULL OR city = $7) AND lat BETWEEN $1 - $3 AND $1 + $3 AND lng BETWEEN $2 - $4 AND $2 + $4
       ) s WHERE distance_km <= $5 ORDER BY ${sort === 'distance' ? '' : 'featured DESC, '}distance_km LIMIT $6`,
      [lat, lng, dLat, dLng, radius, limit, city ?? null]);
  }

  /** The signed-in owner's shops (any status) with services and barbers, for the owner dashboard. */
  @Get('shops/mine')
  @UseGuards(AuthGuard)
  async mine(@CurrentUser() u: AuthUser) {
    const shops = await this.db.query('SELECT * FROM shops WHERE owner_id=$1 ORDER BY id', [u.id]);
    for (const s of shops) {
      s.services = await this.db.query('SELECT id, name_ar, name_en, duration_min, price_piasters FROM services WHERE shop_id=$1 AND active ORDER BY id', [s.id]);
      s.barbers = await this.db.query(
        `SELECT b.id, u.name, u.phone, b.commission_pct, b.avg_rating, b.review_count,
                COALESCE((SELECT json_agg(json_build_object('weekday', w.weekday, 'start', to_char(w.start_time,'HH24:MI'), 'end', to_char(w.end_time,'HH24:MI')) ORDER BY w.weekday)
                          FROM working_hours w WHERE w.barber_id=b.id), '[]'::json) AS hours
         FROM barbers b JOIN users u ON u.id=b.user_id WHERE b.shop_id=$1 AND b.status='active' ORDER BY b.id`, [s.id]);
      s.loyalty = (await this.db.one('SELECT enabled, visits_required, voucher_valid_days FROM loyalty_programs WHERE shop_id=$1', [s.id])) ?? { enabled: false, visits_required: 10, voucher_valid_days: 60 };
    }
    return shops;
  }

  /** Every shop with its owner, for the admin approval screen. */
  @Get('admin/shops')
  @UseGuards(AuthGuard) @Roles('admin')
  adminShops(@Query('status') status?: string) {
    return this.db.query(
      `SELECT s.id, s.name_ar, s.name_en, s.city, s.address, s.status, s.featured_until, s.created_at, u.name AS owner_name, u.phone AS owner_phone
       FROM shops s JOIN users u ON u.id=s.owner_id WHERE ($1::text IS NULL OR s.status=$1) ORDER BY (s.status='pending') DESC, s.id DESC LIMIT 300`, [status ?? null]);
  }

  @Get('shops/:id')
  async get(@Param('id', ParseIntPipe) id: number) {
    // only public columns: never owner_id or status
    const shop = await this.db.one(
      `SELECT id, name_ar, name_en, address, city, lat, lng, phone, opening_hours, avg_rating, review_count, featured_until FROM shops WHERE id=$1 AND status='active'`, [id]);
    if (!shop) throw new NotFoundException();
    const [services, barbers] = await Promise.all([
      this.db.query('SELECT id, name_ar, name_en, duration_min, price_piasters FROM services WHERE shop_id=$1 AND active ORDER BY id', [id]),
      this.db.query(`SELECT b.id, u.name, b.bio, b.avg_rating, b.review_count FROM barbers b JOIN users u ON u.id=b.user_id
                     WHERE b.shop_id=$1 AND b.status='active' ORDER BY b.id`, [id]),
    ]);
    return { ...shop, services, barbers };
  }

  private async ownShop(u: AuthUser, shopId: number) {
    const s = await this.db.one('SELECT id, owner_id FROM shops WHERE id=$1', [shopId]);
    if (!s) throw new NotFoundException();
    if (u.role !== 'admin' && Number(s.owner_id) !== u.id) throw new ForbiddenException();
    return s;
  }

  // --- services and barbers --------------------------------------------------

  @Post('shops/:id/services')
  @UseGuards(AuthGuard)
  async addService(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() b: any) {
    await this.ownShop(u, id);
    if (!b?.nameAr || !Number.isInteger(b.durationMin) || !Number.isInteger(b.pricePiasters)) throw new BadRequestException('nameAr, durationMin, pricePiasters required');
    const nameAr = text(b.nameAr, 120, 'name'), nameEn = text(b.nameEn, 120, 'name');
    if (!nameAr) throw new BadRequestException('nameAr, durationMin, pricePiasters required');
    try {
      return await this.db.one(
        `INSERT INTO services(shop_id, name_ar, name_en, duration_min, price_piasters) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [id, nameAr, nameEn, b.durationMin, b.pricePiasters]);
    } catch (e: any) {
      if (e.code === '23514') throw new BadRequestException('invalid_service');
      throw e;
    }
  }

  /** Owner adds a barber by mobile number. The person becomes a barber user if they are only a client. */
  @Post('shops/:id/barbers')
  @UseGuards(AuthGuard)
  async addBarber(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() b: { phone: string; name?: string; bio?: string; commissionPct?: number }) {
    await this.ownShop(u, id);
    const phone = normalizeEgyptPhone(b?.phone);
    if (!phone) throw new BadRequestException('invalid_phone');
    const bName = text(b.name, 80, 'name'), bio = text(b.bio, 500, 'bio');
    // the active plan decides how many barbers a shop may have; with no plan only FREE_MAX_BARBERS applies (unset = no limit)
    const lim = await this.db.one(
      `SELECT min(sp.max_barbers) AS plan_max FROM shop_subscriptions ss JOIN subscription_plans sp ON sp.id=ss.plan_id
       WHERE ss.shop_id=$1 AND ss.status='active' AND ss.starts_at <= now() AND ss.ends_at > now()`, [id]);
    const limit = lim?.plan_max ?? (process.env.FREE_MAX_BARBERS ? Number(process.env.FREE_MAX_BARBERS) : null);
    if (limit !== null && limit !== undefined) {
      const n = await this.db.one(`SELECT count(*)::int AS n FROM barbers WHERE shop_id=$1 AND status='active'`, [id]);
      if (n!.n >= Number(limit)) throw new ForbiddenException('barber_limit_reached');
    }
    return this.db.tx(async (c) => {
      const { rows } = await c.query(
        `INSERT INTO users(phone, name, role) VALUES ($1,$2,'barber')
         ON CONFLICT (phone) DO UPDATE SET role = CASE WHEN users.role='client' THEN 'barber' ELSE users.role END,
                                           name = COALESCE(users.name, EXCLUDED.name)
         RETURNING id`, [phone, bName]);
      const r = await c.query(
        `INSERT INTO barbers(user_id, shop_id, bio, commission_pct) VALUES ($1,$2,$3,$4)
         ON CONFLICT (user_id, shop_id) DO UPDATE SET status='active' RETURNING *`,
        [rows[0].id, id, bio, b.commissionPct ?? 60]);
      return r.rows[0];
    });
  }

  private async barberAccess(u: AuthUser, barberId: number) {
    const b = await this.db.one('SELECT b.id, b.user_id, s.owner_id FROM barbers b JOIN shops s ON s.id=b.shop_id WHERE b.id=$1', [barberId]);
    if (!b) throw new NotFoundException();
    if (u.role !== 'admin' && Number(b.owner_id) !== u.id && Number(b.user_id) !== u.id) throw new ForbiddenException();
    return b;
  }

  /** Replaces the weekly schedule. weekday 0 = Sunday. Times are Cairo local, "HH:MM". */
  @Put('barbers/:id/working-hours')
  @UseGuards(AuthGuard)
  async setHours(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() b: { hours: { weekday: number; start: string; end: string }[] }) {
    await this.barberAccess(u, id);
    const ok = Array.isArray(b?.hours) && b.hours.every((h) => Number.isInteger(h.weekday) && h.weekday >= 0 && h.weekday <= 6 && /^\d{2}:\d{2}$/.test(h.start) && /^\d{2}:\d{2}$/.test(h.end) && h.end > h.start);
    if (!ok) throw new BadRequestException('invalid_hours');
    return this.db.tx(async (c) => {
      await c.query('DELETE FROM working_hours WHERE barber_id=$1', [id]);
      for (const h of b.hours) await c.query('INSERT INTO working_hours(barber_id, weekday, start_time, end_time) VALUES ($1,$2,$3,$4)', [id, h.weekday, h.start, h.end]);
      return { ok: true, count: b.hours.length };
    });
  }

  /** Free start times (15-minute grid) on a Cairo-local date for the chosen services. */
  @Get('barbers/:id/availability') @UseGuards(RateLimitGuard) @RateLimit('availability', 120, 60)
  async availability(@Param('id', ParseIntPipe) id: number, @Query('date') date: string, @Query('serviceIds') sids: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) throw new BadRequestException('date must be YYYY-MM-DD');
    const ids = (sids ?? '').split(',').slice(0, 20).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
    if (!ids.length) throw new BadRequestException('serviceIds required');
    const dur = await this.db.one(
      `SELECT COALESCE(sum(s.duration_min),0)::int AS m, count(*)::int AS n FROM services s JOIN barbers b ON b.shop_id=s.shop_id
       WHERE b.id=$1 AND s.id = ANY($2) AND s.active`, [id, ids]);
    if (!dur || dur.n !== new Set(ids).size) throw new BadRequestException('invalid_services');
    await expireHoldsForBarber(this.db, id); // a write only when this barber has an expired hold
    const slots = await slotsFor(this.db, id, date, dur.m);
    return { durationMin: dur.m, slots };
  }

  @Get('barbers/:id/reviews')
  async reviews(@Param('id', ParseIntPipe) id: number) {
    const rows = await this.db.query(
      `SELECT r.id, r.stars, r.comment, r.created_at, u.name AS client_name FROM reviews r JOIN users u ON u.id=r.client_id
       WHERE r.barber_id=$1 AND r.status='visible' ORDER BY r.created_at DESC LIMIT 50`, [id]);
    // public: first name and an initial only
    return rows.map((r) => ({ ...r, client_name: publicName(r.client_name) }));
  }
}
