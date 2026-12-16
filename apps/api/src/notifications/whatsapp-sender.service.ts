import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { env } from '../config/env';
import { waMessage, waParam } from './whatsapp-templates';
import { waText } from './whatsapp-texts';

const MAX_ATTEMPTS = 3;

/**
 * Which approved Meta template a queued message uses, and its values in order (same as the old site, WHATSAPP-SETUP.md):
 *   team_registered  Hi {{1}}, your team {{2}} is registered for {{3}}. Team ID: {{4}} · Temporary password: {{5}} …
 *   team_approved    Hi {{1}}, your team {{2}} is approved for {{3}} ✅ Team ID: {{4}} · Slot: {{5}} …
 *   team_update      Hello from the Justice Cup organisers. Update for team {{1}}: {{2}} …  (every other message)
 * With WA_TEMPLATES=full every message uses its own template from whatsapp-templates.ts instead (Admin → WhatsApp lists
 * them); switch to it only after Meta has approved them all.
 * The new site never makes a temporary password: the team sets its own from the email link, so {{5}} says so.
 */
export function metaTemplate(template: string, d: Record<string, unknown>): { name: string; params: string[] } | null {
  const e = env();
  const captain = String(d.captain ?? '');
  const own = e.WA_TEMPLATES === 'full' ? waMessage(template, d, captain) : null;
  if (own) return own;
  const team = String(d.team ?? d.teamName ?? '');
  if (template === 'team-registered')
    return {
      name: e.WA_TPL_REGISTERED,
      params: [captain, team, String(d.tournament ?? ''), String(d.code ?? ''), 'set it with the link in your email'].map(waParam),
    };
  if (template === 'team-decision') {
    if (d.status !== 'APPROVED') return null;
    return {
      name: e.WA_TPL_APPROVED,
      params: [captain, team, String(d.tournament ?? ''), String(d.code ?? ''), d.slotNo ? String(d.slotNo) : 'Wild Card'].map(waParam),
    };
  }
  // News about the next tournament is marketing: Meta wants its own approved template, so the update template must not carry it.
  if (template === 'next-tournament') return null;
  const text = waText(template, d, captain);
  if (!text) return null;
  return { name: e.WA_TPL_UPDATE, params: [team, text].map(waParam) };
}

/**
 * Sends queued WhatsApp messages (message_outbox, channel WHATSAPP) through Meta's WhatsApp Cloud API, like
 * EmailSenderService does for email. Only captains who ticked the WhatsApp box at registration get them
 * automatically; every other message stays in Admin → WhatsApp for the manual wa.me button.
 * A daily cap (default 240) keeps a new, unverified Meta account under its 250-people-a-day limit.
 * Off when WHATSAPP_TOKEN or WHATSAPP_PHONE_ID is missing.
 */
@Injectable()
export class WhatsappSenderService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('WhatsApp');
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private kicked: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService) {}

  get enabled() {
    const e = env();
    return !!e.WHATSAPP_TOKEN && !!e.WHATSAPP_PHONE_ID && e.NODE_ENV !== 'test';
  }

  onModuleInit() {
    if (!this.enabled) return this.log.log('WhatsApp sending is off (WHATSAPP_TOKEN / WHATSAPP_PHONE_ID not set); messages wait for the manual button.');
    this.timer = setInterval(() => void this.runOnce(), 20_000);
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
    }, 2000);
    this.kicked.unref();
  }

  /** Messages Meta accepted in the last 24 hours (manual wa.me sends do not count). */
  sentToday() {
    return this.prisma.messageOutbox.count({
      where: { channel: 'WHATSAPP', status: 'SENT', providerId: { not: null }, sentAt: { gt: new Date(Date.now() - 86_400_000) } },
    });
  }

  async runOnce(limit = 20) {
    if (!this.enabled || this.running) return 0;
    this.running = true;
    let sent = 0;
    try {
      const room = env().WHATSAPP_DAILY_CAP - (await this.sentToday());
      if (room <= 0) return 0;
      const full = env().WA_TEMPLATES === 'full';
      const rows = await this.prisma.$transaction(async (tx) => {
        // Only captains who opted in: the captain of an active team in the message's tournament, with that mobile (or its manager).
        const ids = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT o.id FROM arena.message_outbox o
          WHERE o.channel = 'WHATSAPP' AND o.status = 'PENDING' AND o.send_after <= now() AND o.template <> 'wa-manual'
            AND EXISTS (
              SELECT 1 FROM arena.team_members m JOIN arena.teams t ON t.id = m.team_id LEFT JOIN arena.managers g ON g.id = t.manager_id
              WHERE m.is_captain AND m.active_tournament_id IS NOT NULL AND t.tournament_id = o.payload->>'tournamentId'
                -- "Your number was changed" also goes to the captain's old number.
                AND (m.mobile = o.to_address OR g.mobile = o.to_address OR (o.template = 'login-changed' AND t.id = o.payload->>'teamId'))
                -- News needs its own tick and its own Meta template (WA_TEMPLATES=full); until then it waits for the Send button.
                AND CASE WHEN o.template = 'next-tournament' THEN t.news_opt_in AND ${full}::boolean ELSE t.wa_opt_in END)
            -- Settings → "Pause automatic WhatsApp messages": they wait in the queue.
            AND NOT EXISTS (SELECT 1 FROM arena.tournaments x WHERE x.id = o.payload->>'tournamentId' AND x.notify_paused)
          ORDER BY o.created_at LIMIT ${Math.min(limit, room)} FOR UPDATE OF o SKIP LOCKED`;
        if (!ids.length) return [];
        await tx.messageOutbox.updateMany({ where: { id: { in: ids.map((x) => x.id) } }, data: { status: 'SENDING', attempts: { increment: 1 } } });
        return tx.messageOutbox.findMany({ where: { id: { in: ids.map((x) => x.id) } }, orderBy: { createdAt: 'asc' } });
      });
      for (const m of rows) {
        const tpl = metaTemplate(m.template, m.payload as Record<string, unknown>);
        if (!tpl) {
          await this.prisma.messageOutbox.update({ where: { id: m.id }, data: { status: 'FAILED', lastError: 'No WhatsApp template for this message' } });
          continue;
        }
        try {
          const providerId = await this.send(m.toAddress, tpl.name, tpl.params);
          await this.prisma.messageOutbox.update({ where: { id: m.id }, data: { status: 'SENT', sentAt: new Date(), providerId, lastError: null } });
          sent++;
        } catch (e) {
          const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
          // Meta's "won't work" answers (bad number, template not approved, no payment method) are not retried.
          const final = m.attempts >= MAX_ATTEMPTS || /\((100|131026|131030|131047|131051|132000|132001|132005|132007|132012|133010|131042)\)/.test(msg);
          await this.prisma.messageOutbox.update({
            where: { id: m.id },
            data: { status: final ? 'FAILED' : 'PENDING', lastError: msg, sendAfter: new Date(Date.now() + m.attempts * m.attempts * 60_000) },
          });
          this.log.warn(`WhatsApp ${m.template} failed (try ${m.attempts}): ${msg}`);
        }
      }
    } catch (e) {
      this.log.error(`WhatsApp run failed: ${e instanceof Error ? e.message : e}`);
    } finally {
      this.running = false;
    }
    return sent;
  }

  private async send(mobile: string, name: string, params: string[]) {
    const e = env();
    const r = await fetch(`${e.WHATSAPP_API_URL}/${e.WHATSAPP_API_VERSION}/${e.WHATSAPP_PHONE_ID}/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${e.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: '91' + mobile,
        type: 'template',
        template: { name, language: { code: e.WHATSAPP_LANG }, components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }] },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await r.json().catch(() => ({}))) as {
      messages?: Array<{ id: string }>;
      error?: { message?: string; code?: number; error_data?: { details?: string } };
    };
    if (!r.ok || !body.messages?.[0]?.id) {
      const er = body.error ?? {};
      throw new Error(
        `Meta ${r.status}: ${er.message ?? 'no message id'}${er.code ? ` (${er.code})` : ''}${er.error_data?.details ? ' · ' + er.error_data.details : ''}`,
      );
    }
    return body.messages[0].id;
  }
}
