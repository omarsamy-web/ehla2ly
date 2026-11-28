import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Post, UseGuards } from '@nestjs/common';
import { Db } from '../db/db.service';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/guards';

@Controller('favourites')
@UseGuards(AuthGuard)
export class FavouritesController {
  constructor(private db: Db) {}

  private async check(b: { kind: string; targetId: number }) {
    if (!['shop', 'barber'].includes(b?.kind) || !Number.isInteger(b?.targetId)) throw new BadRequestException('kind (shop or barber) and integer targetId required');
    const ok = b.kind === 'shop'
      ? await this.db.one(`SELECT 1 FROM shops WHERE id=$1 AND status='active'`, [b.targetId])
      : await this.db.one(`SELECT 1 FROM barbers WHERE id=$1 AND status='active'`, [b.targetId]);
    if (!ok) throw new NotFoundException();
  }

  @Post()
  async add(@CurrentUser() u: AuthUser, @Body() b: { kind: string; targetId: number }) {
    await this.check(b);
    await this.db.query('INSERT INTO favourites(client_id, kind, target_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [u.id, b.kind, b.targetId]);
    return { ok: true };
  }

  @Delete()
  async remove(@CurrentUser() u: AuthUser, @Body() b: { kind: string; targetId: number }) {
    if (!['shop', 'barber'].includes(b?.kind) || !Number.isInteger(b?.targetId)) throw new BadRequestException('kind and targetId required');
    await this.db.query('DELETE FROM favourites WHERE client_id=$1 AND kind=$2 AND target_id=$3', [u.id, b.kind, b.targetId]);
    return { ok: true };
  }

  @Get()
  async list(@CurrentUser() u: AuthUser) {
    const shops = await this.db.query(
      `SELECT s.id, s.name_ar, s.name_en, s.city, s.avg_rating FROM favourites f JOIN shops s ON s.id=f.target_id WHERE f.client_id=$1 AND f.kind='shop' AND s.status='active' ORDER BY f.created_at DESC`, [u.id]);
    const barbers = await this.db.query(
      `SELECT b.id, un.name, b.shop_id, b.avg_rating FROM favourites f JOIN barbers b ON b.id=f.target_id JOIN users un ON un.id=b.user_id
       WHERE f.client_id=$1 AND f.kind='barber' AND b.status='active' ORDER BY f.created_at DESC`, [u.id]);
    return { shops, barbers };
  }
}
