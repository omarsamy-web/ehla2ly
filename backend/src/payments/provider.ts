import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';

export interface ChargeRequest { paymentId: number; amountPiasters: number; customerPhone: string }
export interface ChargeResult { providerRef: string; paymentUrl: string }

/**
 * Adapter for one payment aggregator (for example Paymob or Fawry Pay). The rest of the code only knows this
 * interface, so adding the real provider means implementing these two methods plus its webhook signature check.
 */
export abstract class PaymentProvider {
  abstract readonly name: string;
  abstract createCharge(r: ChargeRequest): Promise<ChargeResult>;
  abstract refund(providerRef: string, amountPiasters: number): Promise<void>;
}

/** Fake provider for development and tests. It never moves money. */
@Injectable()
export class SandboxProvider extends PaymentProvider {
  readonly name = 'sandbox';
  readonly refunds: string[] = [];
  async createCharge(r: ChargeRequest): Promise<ChargeResult> {
    const providerRef = `sbx_${randomUUID()}`;
    return { providerRef, paymentUrl: `https://sandbox.invalid/pay/${providerRef}` };
  }
  async refund(providerRef: string) { this.refunds.push(providerRef); }
}
