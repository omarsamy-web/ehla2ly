import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { BookingsController } from './bookings/bookings.controller';
import { DbModule } from './db/db.module';
import { LoyaltyController } from './loyalty/loyalty.controller';
import { DashboardController } from './kpi/dashboard.controller';
import { KpiAdminController } from './kpi/kpi.controller';
import { PaymentsModule } from './payments/payments.module';
import { GrowthController } from './growth/growth.controller';
import { HealthController } from './health.controller';
import { ShopsController } from './shops/shops.controller';

@Module({ imports: [DbModule, AuthModule, PaymentsModule], controllers: [HealthController, ShopsController, BookingsController, LoyaltyController, GrowthController, KpiAdminController, DashboardController] })
export class AppModule {}
