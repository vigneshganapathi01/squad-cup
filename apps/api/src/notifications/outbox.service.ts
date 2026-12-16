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
    | 'admin-login'
    | 'staff-reset-password'
    | 'wildcard-invite'
    | 'stage-group'
    | 'stage-result'
    | 'match-moved'
    | 'match-cancelled'
    | 'password-changed'
    | 'login-changed'
    | 'tournament-reminder'
    | 'complaint-update';
  payload: Record<string, unknown>;
  /** The team it is about. With it, the same update is also queued for the captain's WhatsApp (see WA_FROM_EMAIL). */
  teamId?: string;
  /** What differs in the manager's copy (their own login link). */
  managerPayload?: Record<string, unknown>;
}

/** Ends the key of the manager's copy of a message. */
export const MGR = ':mgr';
/** About one person's own login: no copy for the manager. */
const OWN_LOGIN = new Set(['password-changed', 'login-changed']);

/** Emails that also go to the captain on WhatsApp (old site: the same events had a WhatsApp text). */
const WA_FROM_EMAIL = new Set(['team-registered', 'team-decision', 'stage-group', 'stage-result', 'tournament-reminder', 'complaint-update', 'match-moved', 'match-cancelled', 'password-changed', 'login-changed']);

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
    | 'match-moved'
    | 'match-cancelled'
    | 'password-changed'
    | 'login-changed'
    | 'next-tournament'
    | 'tournament-reminder'
    | 'complaint-update';
  /** The team it is about: its manager, if it has one, gets the message first. */
  teamId?: string;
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

  /**
   * With teamId, a managed team's message goes to the manager first and then to the captain. Messages about one person's
   * own login (password or contact details changed) go only to that person.
   */
  async queueEmail(tx: Tx, m: EmailMessage) {
    const mgr = m.teamId && !OWN_LOGIN.has(m.template) ? (await this.managers(tx, [m.teamId])).get(m.teamId) : undefined;
    const at = Date.now();
    const put = (key: string, to: string, payload: object, ms: number) =>
      tx.messageOutbox.upsert({
        where: { idempotencyKey: key },
        create: { idempotencyKey: key, channel: 'EMAIL', toAddress: to, template: m.template, payload, createdAt: new Date(at + ms) },
        update: {},
      });
    if (mgr) await put(m.key + MGR, mgr.email, { ...m.payload, ...m.managerPayload }, 0);
    await put(m.key, m.to, m.payload, 1); // sent in order of createdAt, so the manager's copy goes out first
    this.sender.kick();
    if (m.teamId && WA_FROM_EMAIL.has(m.template) && !(m.template === 'team-decision' && m.payload.status !== 'APPROVED')) {
      const team = await tx.team.findUnique({ where: { id: m.teamId }, select: { tournamentId: true } });
      const cap = (await this.captains(tx, [m.teamId])).get(m.teamId);
      if (team && cap)
        await this.queueWhatsapp(tx, {
          key: m.key,
          to: cap.mobile,
          template: m.template as WhatsappMessage['template'],
          teamId: OWN_LOGIN.has(m.template) ? undefined : m.teamId,
          payload: { ...m.payload, tournamentId: team.tournamentId, team: cap.team, captain: cap.captain },
        });
    }
  }

  /** With teamId, a managed team's message goes to the manager first and then to the captain. */
  async queueWhatsapp(tx: Tx, m: WhatsappMessage) {
    const mgr = m.teamId ? (await this.managers(tx, [m.teamId])).get(m.teamId) : undefined;
    const at = Date.now();
    const put = (key: string, to: string, payload: object, ms: number) =>
      tx.messageOutbox.upsert({
        where: { idempotencyKey: 'wa:' + key },
        create: { idempotencyKey: 'wa:' + key, channel: 'WHATSAPP', toAddress: to, template: m.template, payload, createdAt: new Date(at + ms) },
        update: {},
      });
    if (mgr) await put(m.key + MGR, mgr.mobile, { ...m.payload, captain: mgr.name }, 0);
    await put(m.key, m.to, m.payload, 1);
    this.wa.kick();
  }

  /** A match got a new time or was cancelled: older messages about it that have not gone out yet would now be wrong. */
  async dropMatchMessages(tx: Tx, matchId: string) {
    await tx.messageOutbox.deleteMany({
      where: {
        status: 'PENDING',
        OR: ['match-room', 'match-reminder', 'match-moved', 'match-cancelled'].flatMap((k) => [
          { idempotencyKey: { startsWith: `${k}:${matchId}:` } },
          { idempotencyKey: { startsWith: `wa:${k}:${matchId}:` } },
        ]),
      },
    });
  }

  /**
   * The captain's email or mobile changed: tell the new address, and the old one too, so a change nobody asked for is noticed.
   * Call it after the new captain details are saved.
   */
  async loginChanged(tx: Tx, team: { id: string; tournamentId: string; name: string; tournament: { name: string } }, old: { email: string; mobile?: string; ign?: string }) {
    const cap = (await this.captains(tx, [team.id])).get(team.id);
    if (!cap) return;
    const mail = cap.email !== old.email;
    const phone = !!old.mobile && cap.mobile !== old.mobile;
    if (!mail && !phone) return;
    const now = new Date().toISOString();
    const what = `captain ${mail && phone ? 'email and mobile number' : mail ? 'email' : 'mobile number'}`;
    const payload = { tournamentId: team.tournamentId, teamId: team.id, tournament: team.tournament.name, team: cap.team, captain: cap.captain, what, at: now };
    const key = `login-changed:${team.id}:${Date.now()}`;
    await this.queueEmail(tx, { key, to: cap.email, template: 'login-changed', teamId: team.id, payload });
    if (mail) await this.queueEmail(tx, { key: `${key}:old`, to: old.email, template: 'login-changed', payload });
    if (phone) await this.queueWhatsapp(tx, { key: `${key}:oldwa`, to: old.mobile!, template: 'login-changed', payload: { ...payload, captain: old.ign ?? cap.captain } });
  }

  /** Captain name, mobile and email of each team. */
  async captains(tx: Tx, teamIds: string[]) {
    const ms = await tx.teamMember.findMany({
      where: { teamId: { in: teamIds }, isCaptain: true },
      select: { teamId: true, ign: true, mobile: true, team: { select: { name: true, loginEmail: true } } },
    });
    return new Map(ms.map((m) => [m.teamId, { captain: m.ign, mobile: m.mobile, team: m.team.name, email: m.team.loginEmail }]));
  }

  /** The manager of each team that has one. */
  async managers(tx: Tx, teamIds: string[]) {
    const ts = await tx.team.findMany({ where: { id: { in: teamIds }, managerId: { not: null } }, select: { id: true, manager: { select: { id: true, name: true, mobile: true, email: true } } } });
    return new Map(ts.map((t) => [t.id, t.manager!]));
  }

  /** The organiser changed a manager's email or mobile: tell the new address and the old one. */
  async managerChanged(
    tx: Tx,
    team: { id: string; tournamentId: string; name: string; tournament: { name: string } },
    old: { id: string; email: string; mobile: string; name: string },
    now: { email: string; mobile: string; name: string },
  ) {
    const mail = now.email !== old.email;
    const phone = now.mobile !== old.mobile;
    if (!mail && !phone) return;
    const what = `manager ${mail && phone ? 'email and mobile number' : mail ? 'email' : 'mobile number'}`;
    const payload = { tournamentId: team.tournamentId, teamId: team.id, tournament: team.tournament.name, team: team.name, captain: now.name, what, at: new Date().toISOString() };
    const key = `login-changed:${old.id}:${Date.now()}`;
    await this.queueEmail(tx, { key, to: now.email, template: 'login-changed', payload });
    if (mail) await this.queueEmail(tx, { key: `${key}:old`, to: old.email, template: 'login-changed', payload });
    await this.queueWhatsapp(tx, { key, to: now.mobile, template: 'login-changed', payload });
    if (phone) await this.queueWhatsapp(tx, { key: `${key}:oldwa`, to: old.mobile, template: 'login-changed', payload: { ...payload, captain: old.name } });
  }
}
