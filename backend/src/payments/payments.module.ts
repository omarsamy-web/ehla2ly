import { Global, Module } from '@nestjs/common';
import { FavouritesController } from '../favourites/favourites.controller';
import { FinanceController } from './finance.controller';
import { PaymentsController } from './payments.controller';
import { PaymentProvider, SandboxProvider } from './provider';

@Global()
@Module({
  controllers: [PaymentsController, FinanceController, FavouritesController],
  providers: [SandboxProvider, { provide: PaymentProvider, useExisting: SandboxProvider }],
  exports: [PaymentProvider, SandboxProvider],
})
export class PaymentsModule {}
