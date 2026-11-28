import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseIntPipe, Post, UseGuards, ConflictException, Patch } from '@nestjs/common';
import { Db } from '../db/db.service';
import { AuthGuard, AuthUser, CurrentUser, Roles } from '../auth/guards';
import { randomCode, referralCreditPiasters } from './referrals';

@Controller()
export class GrowthController {
  constructor(private db: Db) {}

  // --- plans and subscriptions ----------------------------------------------

  @Get('subscription-plans')
  plans() { return this.db.query('SELECT id, code, name_ar, name_en, price_piasters, max_barbers, featured_included FROM subscription_plans WHERE active ORDER BY price_piasters'); }

  @Post('admin/subscription-plans') @UseGuards(AuthGuard) @Roles('admin')
  async createPlan(@Body() b: { code: string; nameAr: string; nameEn?: string; pricePiasters: number; maxBarbers?: number; featuredIncluded?: boolean }) {
    if (!b?.code || !b.nameAr || !Number.isInteger(b.pricePiasters)) throw new BadRequestException('code, nameAr and integer pricePiasters required');
    try {
      return await this.db.one(
        `INSERT INTO subscription_plans(code, name_ar, name_en, price_piasters, max_barbers, featured_included) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [b.code.trim().toLowerCase(), b.nameAr, b.nameEn ?? null, b.pricePiasters, b.maxBarbers ?? null, !!b.featuredIncluded]);
    } catch (e: any) {
      if (e.code === '23505') throw new ConflictException('code_exists');
      if (e.code === '23514') throw new BadRequestException('invalid_plan_values');
      throw e;
    }
  }

  /** The admin records a subscription after the shop paid (outside the app). Starts now, or when the current one ends. */
  @Post('admin/shops/:id/subscription') @UseGuards(AuthGuard) @Roles('admin')
  async subscribe(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() b: { planId: number; months: number; paidReference?: string }) {
    if (!Number.isInteger(b?.planId) || !Number.isInteger(b?.months) || b.months < 1 || b.months > 24) throw new BadRequestException('planId and months (1 to 24) required');
    if (!(await this.db.one('SELECT 1 FROM shops WHERE id=$1', [id]))) throw new NotFoundException('shop_not_found');
    if (!(await this.db.one('SELECT 1 FROM subscription_plans WHERE id=$1 AND active', [b.planId]))) throw new NotFoundException('plan_not_found');
    return this.db.tx(async (c) => {
      await c.query('SELECT id FROM shops WHERE id=$1 FOR UPDATE', [id]);
      const r = (await c.query(
        `WITH base AS (SELECT GREATEST(now(), COALESCE(max(ends_at) FILTER (WHERE status='active'), now())) AS s FROM shop_subscriptions WHERE shop_id=$1)
         INSERT INTO shop_subscriptions(shop_id, plan_id, starts_at, ends_at, paid_reference, created_by)
         SELECT $1, $2, s, s + make_interval(months => $3), $4, $5 FROM base RETURNING *`, [id, b.planId, b.months, b.paidReference ?? null, u.id])).rows[0];
      await c.query(`INSERT INTO audit_log(actor_id, action, entity, entity_id, details) VALUES ($1,'subscription.create','shop',$2,$3)`, [u.id, id, { planId: b.planId, months: b.months }]);
      return r;
    });
  }

  @Get('shops/:id/subscription') @UseGuards(AuthGuard)
  async mySubscription(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    const s = await this.db.one('SELECT owner_id FROM shops WHERE id=$1', [id]);
    if (!s) throw new NotFoundException();
    if (u.role !== 'admin' && Number(s.owner_id) !== u.id) throw new ForbiddenException();
    const current = await this.db.one(
      `SELECT ss.id, ss.starts_at, ss.ends_at, p.code, p.name_ar, p.name_en, p.max_barbers, p.featured_included
       FROM shop_subscriptions ss JOIN subscription_plans p ON p.id=ss.plan_id
       WHERE ss.shop_id=$1 AND ss.status='active' AND ss.starts_at <= now() AND ss.ends_at > now() ORDER BY ss.ends_at DESC LIMIT 1`, [id]);
    const barbers = await this.db.one(`SELECT count(*)::int AS n FROM barbers WHERE shop_id=$1 AND status='active'`, [id]);
    return { current: current ?? null, activeBarbers: barbers!.n };
  }

  // --- featured listings -----------------------------------------------------

  /** Featured shops list first in nearby search. days: 0 clears it. */
  @Patch('admin/shops/:id/featured') @UseGuards(AuthGuard) @Roles('admin')
  async featured(@Param('id', ParseIntPipe) id: number, @Body() b: { days: number }) {
    if (!Number.isInteger(b?.days) || b.days < 0 || b.days > 365) throw new BadRequestException('days must be 0 to 365');
    const r = await this.db.one(
      `UPDATE shops SET featured_until = CASE WHEN $2 = 0 THEN NULL ELSE now() + make_interval(days => $2) END WHERE id=$1 RETURNING id, featured_until`, [id, b.days]);
    if (!r) throw new NotFoundException();
    return r;
  }

  // --- referrals and credit --------------------------------------------------

  /** The signed-in user's referral code (created on first use), how many people joined with it, and the credit on offer. */
  @Get('referrals/me') @UseGuards(AuthGuard)
  async myReferral(@CurrentUser() u: AuthUser) {
    let row = await this.db.one('SELECT referral_code FROM users WHERE id=$1', [u.id]);
    for (let i = 0; !row!.referral_code && i < 5; i++) {
      row = await this.db.one('UPDATE users SET referral_code=$2 WHERE id=$1 AND referral_code IS NULL AND NOT EXISTS (SELECT 1 FROM users WHERE referral_code=$2) RETURNING referral_code', [u.id, randomCode()])
        ?? await this.db.one('SELECT referral_code FROM users WHERE id=$1', [u.id]);
    }
    const stats = await this.db.one(`SELECT count(*)::int AS joined, count(*) FILTER (WHERE awarded_at IS NOT NULL)::int AS rewarded FROM referrals WHERE referrer_id=$1`, [u.id]);
    return { code: row!.referral_code, joined: stats!.joined, rewarded: stats!.rewarded, creditPerReferralPiasters: referralCreditPiasters() };
  }

  @Get('credits/me') @UseGuards(AuthGuard)
  async credits(@CurrentUser() u: AuthUser) {
    const entries = await this.db.query('SELECT id, amount_piasters, reason, booking_id, created_at FROM credit_ledger WHERE user_id=$1 ORDER BY id DESC LIMIT 100', [u.id]);
    const bal = await this.db.one('SELECT COALESCE(sum(amount_piasters),0)::int AS balance FROM credit_ledger WHERE user_id=$1', [u.id]);
    return { balancePiasters: bal!.balance, entries };
  }
}
