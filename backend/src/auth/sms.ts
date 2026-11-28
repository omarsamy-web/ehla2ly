import { Injectable, Logger } from '@nestjs/common';

export abstract class SmsSender {
  abstract send(phone: string, text: string): Promise<void>;
}

/** Dev sender: logs the message and keeps the last one per phone so tests can read the code. */
@Injectable()
export class ConsoleSms extends SmsSender {
  private log = new Logger('SMS');
  readonly last = new Map<string, string>();
  async send(phone: string, text: string) {
    this.last.set(phone, text);
    this.log.log(`to ${phone}: ${text}`);
  }
}
