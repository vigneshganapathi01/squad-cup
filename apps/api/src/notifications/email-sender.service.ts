import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { env } from '../config/env';
import { renderEmail } from './email-templates';

const MAX_ATTEMPTS = 5;
/** Payload keys that hold one-time links or a first password; blanked once the email is sent. */
const SECRET_KEYS = ['link', 'tempPassword'];

/**
 * Sends queued emails (message_outbox, channel EMAIL) through Brevo. Runs inside the API: every 15 seconds,
 * and shortly after a request queues something (kick). Rows are claimed with FOR UPDATE SKIP LOCKED,
 * so two API instances never send the same email. Off when BREVO_API_KEY or EMAIL_FROM is missing.
 */
@Injectable()
export class EmailSenderService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Email');
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private kicked: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService) {}

  get enabled() {
    const e = env();
    return !!e.BREVO_API_KEY && !!e.EMAIL_FROM && e.NODE_ENV !== 'test';
  }

  onModuleInit() {
    if (!this.enabled) return this.log.log('Email sending is off (BREVO_API_KEY / EMAIL_FROM not set); emails wait in the outbox.');
    this.timer = setInterval(() => void this.runOnce(), 15_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.kicked) clearTimeout(this.kicked);
  }

  /** Send soon (after the caller's transaction has committed). */
  kick() {
    if (!this.enabled || this.kicked) return;
    this.kicked = setTimeout(() => {
      this.kicked = null;
      void this.runOnce();
    }, 1500);
    this.kicked.unref();
  }

  async runOnce(limit = 20) {
    if (!this.enabled || this.running) return 0;
    this.running = true;
    let sent = 0;
    try {
      const rows = await this.prisma.$transaction(async (tx) => {
        const ids = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM arena.message_outbox
          WHERE channel = 'EMAIL' AND status = 'PENDING' AND send_after <= now()
          ORDER BY created_at LIMIT ${limit} FOR UPDATE SKIP LOCKED`;
        if (!ids.length) return [];
        await tx.messageOutbox.updateMany({ where: { id: { in: ids.map((x) => x.id) } }, data: { status: 'SENDING', attempts: { increment: 1 } } });
        return tx.messageOutbox.findMany({ where: { id: { in: ids.map((x) => x.id) } }, orderBy: { createdAt: 'asc' } });
      });
      for (const m of rows) {
        try {
          const providerId = await this.send(m.toAddress, m.template, m.payload as Record<string, unknown>);
          const clean = { ...(m.payload as Record<string, unknown>) };
          for (const k of SECRET_KEYS) if (k in clean) clean[k] = '(sent)';
          await this.prisma.messageOutbox.update({ where: { id: m.id }, data: { status: 'SENT', sentAt: new Date(), providerId, lastError: null, payload: clean as object } });
          sent++;
        } catch (e) {
          const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
          const final = m.attempts >= MAX_ATTEMPTS;
          await this.prisma.messageOutbox.update({
            where: { id: m.id },
            // Back off: 1, 4, 9, 16 minutes.
            data: { status: final ? 'FAILED' : 'PENDING', lastError: msg, sendAfter: new Date(Date.now() + m.attempts * m.attempts * 60_000) },
          });
          this.log.warn(`Email ${m.template} failed (try ${m.attempts}): ${msg}`);
        }
      }
    } catch (e) {
      this.log.error(`Outbox run failed: ${e instanceof Error ? e.message : e}`);
    } finally {
      this.running = false;
    }
    return sent;
  }

  private async send(to: string, template: string, payload: Record<string, unknown>) {
    const e = env();
    const { subject, html } = renderEmail(template, payload);
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': e.BREVO_API_KEY!, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { email: e.EMAIL_FROM, name: e.EMAIL_FROM_NAME }, to: [{ email: to }], subject, htmlContent: html }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await r.json().catch(() => ({}))) as { messageId?: string; message?: string; code?: string };
    if (!r.ok) throw new Error(`Brevo ${r.status}: ${body.code ?? ''} ${body.message ?? ''}`.trim());
    return body.messageId ?? null;
  }
}
