import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { BookingsController } from './bookings/bookings.controller';
import { DbModule } from './db/db.module';
import { ShopsController } from './shops/shops.controller';

@Module({ imports: [DbModule, AuthModule], controllers: [ShopsController, BookingsController] })
export class AppModule {}
