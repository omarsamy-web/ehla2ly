import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseIntPipe, Put, UseGuards } from '@nestjs/common';
import { Db } from '../db/db.service';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/guards';

@Controller()
export class LoyaltyController {
  constructor(private db: Db) {}

  /** Public: does this shop run a loyalty program, and what are its terms? */
  @Get('shops/:id/loyalty')
  async get(@Param('id', ParseIntPipe) id: number) {
    const p = await this.db.one('SELECT enabled, visits_required, voucher_valid_days FROM loyalty_programs WHERE shop_id=$1', [id]);
    return p ?? { enabled: false, visits_required: 10, voucher_valid_days: 60 };
  }

  /** The shop owner switches loyalty on or off and sets the terms. Off keeps progress and vouchers. */
  @Put('shops/:id/loyalty')
  @UseGuards(AuthGuard)
  async set(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() b: { enabled: boolean; visitsRequired?: number; voucherValidDays?: number }) {
    const shop = await this.db.one('SELECT owner_id FROM shops WHERE id=$1', [id]);
    if (!shop) throw new NotFoundException();
    if (u.role !== 'admin' && Number(shop.owner_id) !== u.id) throw new ForbiddenException();
    if (typeof b?.enabled !== 'boolean') throw new BadRequestException('enabled must be true or false');
    try {
      return await this.db.one(
        `INSERT INTO loyalty_programs(shop_id, enabled, visits_required, voucher_valid_days) VALUES ($1,$2, COALESCE($3,10), COALESCE($4,60))
         ON CONFLICT (shop_id) DO UPDATE SET enabled=$2,
           visits_required = COALESCE($3, loyalty_programs.visits_required),
           voucher_valid_days = COALESCE($4, loyalty_programs.voucher_valid_days), updated_at = now()
         RETURNING enabled, visits_required, voucher_valid_days`, [id, b.enabled, b.visitsRequired ?? null, b.voucherValidDays ?? null]);
    } catch (e: any) {
      if (e.code === '23514') throw new BadRequestException('visitsRequired must be 2 to 50 and voucherValidDays 7 to 365');
      throw e;
    }
  }

  /** The client's progress at every shop, plus usable vouchers. */
  @Get('loyalty/mine')
  @UseGuards(AuthGuard)
  async mine(@CurrentUser() u: AuthUser) {
    const accounts = await this.db.query(
      `SELECT a.shop_id, s.name_ar, s.name_en, a.counted_visits AS progress, COALESCE(p.visits_required,10) AS required, COALESCE(p.enabled,false) AS enabled
       FROM loyalty_accounts a JOIN shops s ON s.id=a.shop_id LEFT JOIN loyalty_programs p ON p.shop_id=a.shop_id WHERE a.client_id=$1 ORDER BY a.shop_id`, [u.id]);
    const vouchers = await this.db.query(
      `SELECT id, shop_id, expires_at FROM vouchers WHERE client_id=$1 AND status='available' AND expires_at > now() ORDER BY expires_at`, [u.id]);
    return { accounts, vouchers };
  }
}
