import { Injectable } from '@nestjs/common';
import type { Tx } from '../prisma/prisma.service';

export interface EmailMessage {
  /** Same key = same message: a retried request never sends twice. */
  key: string;
  to: string;
  template: 'team-registered' | 'team-decision' | 'set-password' | 'reset-password' | 'wildcard-invite';
  payload: Record<string, unknown>;
}

/**
 * Writes messages to the outbox inside the caller's transaction. The BullMQ worker (next phase)
 * sends them through Brevo, retries failures, and blanks one-time links from the payload once sent.
 */
@Injectable()
export class OutboxService {
  async queueEmail(tx: Tx, m: EmailMessage) {
    await tx.messageOutbox.upsert({
      where: { idempotencyKey: m.key },
      create: {
        idempotencyKey: m.key,
        channel: 'EMAIL',
        toAddress: m.to,
        template: m.template,
        payload: m.payload as object,
      },
      update: {},
    });
  }
}
