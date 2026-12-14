import { Injectable } from '@nestjs/common';
import type { Tx } from '../prisma/prisma.service';
import { EmailSenderService } from './email-sender.service';
import { WhatsappSenderService } from './whatsapp-sender.service';

export interface EmailMessage {
  /** Same key = same message: a retried request never sends twice. */
  key: string;
  to: string;
  template:
    | 'team-registered'
    | 'team-decision'
    | 'set-password'
    | 'reset-password'
    | 'wildcard-invite'
    | 'stage-group'
    | 'stage-result'
    | 'tournament-reminder'
    | 'complaint-update';
  payload: Record<string, unknown>;
  /** The team it is about. With it, the same update is also queued for the captain's WhatsApp (see WA_FROM_EMAIL). */
  teamId?: string;
}

/** Emails that also go to the captain on WhatsApp (old site: the same events had a WhatsApp text). */
const WA_FROM_EMAIL = new Set(['team-registered', 'team-decision', 'stage-group', 'stage-result', 'tournament-reminder', 'complaint-update']);

/** A WhatsApp message for the admin's queue (sent by hand with a wa.me link; never sent automatically). */
export interface WhatsappMessage {
  key: string;
  /** Captain mobile. */
  to: string;
  template:
    | 'team-registered'
    | 'team-decision'
    | 'stage-result'
    | 'substitute-update'
    | 'stage-group'
    | 'match-result'
    | 'match-room'
    | 'match-reminder'
    | 'tournament-reminder'
    | 'complaint-update';
  /** Must hold tournamentId, team and captain (used to fill the text). */
  payload: Record<string, unknown> & { tournamentId: string; team: string; captain: string };
}

/**
 * Writes messages to the outbox inside the caller's transaction. The BullMQ worker (next phase)
 * sends them through Brevo, retries failures, and blanks one-time links from the payload once sent.
 */
@Injectable()
export class OutboxService {
  constructor(
    private readonly sender: EmailSenderService,
    private readonly wa: WhatsappSenderService,
  ) {}

  async queueEmail(tx: Tx, m: EmailMessage) {
    await tx.messageOutbox.upsert({
      where: { idempotencyKey: m.key },
      create: { idempotencyKey: m.key, channel: 'EMAIL', toAddress: m.to, template: m.template, payload: m.payload as object },
      update: {},
    });
    this.sender.kick();
    if (m.teamId && WA_FROM_EMAIL.has(m.template) && !(m.template === 'team-decision' && m.payload.status !== 'APPROVED')) {
      const team = await tx.team.findUnique({ where: { id: m.teamId }, select: { tournamentId: true } });
      const cap = (await this.captains(tx, [m.teamId])).get(m.teamId);
      if (team && cap)
        await this.queueWhatsapp(tx, {
          key: m.key,
          to: cap.mobile,
          template: m.template as WhatsappMessage['template'],
          payload: { ...m.payload, tournamentId: team.tournamentId, team: cap.team, captain: cap.captain },
        });
    }
  }

  async queueWhatsapp(tx: Tx, m: WhatsappMessage) {
    await tx.messageOutbox.upsert({
      where: { idempotencyKey: 'wa:' + m.key },
      create: { idempotencyKey: 'wa:' + m.key, channel: 'WHATSAPP', toAddress: m.to, template: m.template, payload: m.payload as object },
      update: {},
    });
    this.wa.kick();
  }

  /** Captain name and mobile of each team, for WhatsApp messages. */
  async captains(tx: Tx, teamIds: string[]) {
    const ms = await tx.teamMember.findMany({
      where: { teamId: { in: teamIds }, isCaptain: true },
      select: { teamId: true, ign: true, mobile: true, team: { select: { name: true, loginEmail: true } } },
    });
    return new Map(ms.map((m) => [m.teamId, { captain: m.ign, mobile: m.mobile, team: m.team.name, email: m.team.loginEmail }]));
  }
}
