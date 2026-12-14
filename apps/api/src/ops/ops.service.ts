import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../notifications/outbox.service';
import { can, Principal } from '../auth/principal';
import { waText } from '../notifications/whatsapp-texts';
import { WhatsappSenderService } from '../notifications/whatsapp-sender.service';
import { env } from '../config/env';

/**
 * Admin tools from the old site: WhatsApp queue (wa.me links, old site viewWhatsapp), complaints, ads,
 * the activity log and the email outbox status.
 */

@Injectable()
export class OpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly wa: WhatsappSenderService,
  ) {}

  private need(p: Principal, perm: string, tournamentId?: string) {
    if (!can(p, perm, tournamentId)) throw new ForbiddenException('You do not have permission for this');
  }

  // ---------------------------------------------------------------- activity log
  async log(p: Principal, limit: number) {
    this.need(p, 'audit.view');
    const rows = await this.prisma.auditLog.findMany({ orderBy: { at: 'desc' }, take: Math.min(Math.max(limit, 1), 500) });
    const staffIds = [...new Set(rows.filter((r) => r.actorType === 'staff' && r.actorId).map((r) => r.actorId!))];
    const users = await this.prisma.user.findMany({ where: { id: { in: staffIds } }, select: { id: true, email: true } });
    const name = new Map(users.map((u) => [u.id, u.email]));
    return rows.map((r) => ({
      at: r.at,
      who: r.actorType === 'staff' ? (name.get(r.actorId ?? '') ?? 'staff') : r.actorType,
      action: r.action,
      summary: r.summary ?? '',
    }));
  }

  // ---------------------------------------------------------------- emails + WhatsApp
  async messages(p: Principal, tournamentId: string) {
    this.need(p, 'registration.view', tournamentId);
    const teams = await this.prisma.team.findMany({
      where: { tournamentId },
      select: { id: true, name: true, loginEmail: true, waOptIn: true, members: { where: { isCaptain: true }, select: { ign: true, mobile: true } } },
    });
    const byEmail = new Map(teams.map((t) => [t.loginEmail.toLowerCase(), t]));
    const optIn = new Map(teams.filter((t) => t.members[0]).map((t) => [t.members[0].mobile, t.waOptIn]));
    const emails = await this.prisma.messageOutbox.findMany({
      where: { channel: 'EMAIL', toAddress: { in: [...byEmail.keys()] } },
      orderBy: { createdAt: 'desc' },
      take: 2000,
    });
    // WhatsApp-only messages of this tournament (not the "marked as sent" notes, looked up by key below).
    const waRows = await this.prisma.messageOutbox.findMany({
      where: { channel: 'WHATSAPP', template: { not: 'wa-manual' }, payload: { path: ['tournamentId'], equals: tournamentId } },
      orderBy: { createdAt: 'desc' },
      take: 5000,
    });
    // The state of each message shown, by its own key, so thousands of marks never push older ones out of view.
    const keys = emails.map((m) => 'wa:' + m.idempotencyKey);
    const marks: typeof waRows = [];
    for (let i = 0; i < keys.length; i += 1000)
      marks.push(...(await this.prisma.messageOutbox.findMany({ where: { idempotencyKey: { in: keys.slice(i, i + 1000) } } })));
    const waByKey = new Map([...waRows, ...marks].map((m) => [m.idempotencyKey, m]));
    const email = { pending: 0, sent: 0, failed: 0 };
    type Wa = {
      key: string;
      team: string;
      mobile: string;
      text: string;
      at: Date;
      sent: boolean;
      status: string;
      auto: boolean;
      optIn: boolean;
      error: string | null;
    };
    const wa: Wa[] = [];
    const row = (key: string, team: string, mobile: string, text: string, at: Date): Wa => {
      const m = waByKey.get(key);
      const status = m ? (m.status === 'SENDING' ? 'PENDING' : m.status) : 'PENDING';
      return {
        key,
        team,
        mobile,
        text,
        at,
        sent: status === 'SENT',
        status: status.toLowerCase(),
        auto: !!m?.providerId,
        optIn: optIn.get(mobile) ?? false,
        error: m?.status === 'FAILED' ? m.lastError : null,
      };
    };
    for (const m of emails) {
      if (m.status === 'SENT') email.sent++;
      else if (m.status === 'FAILED') email.failed++;
      else email.pending++;
      const t = byEmail.get(m.toAddress.toLowerCase());
      const cap = t?.members[0];
      if (!t || !cap) continue;
      const text = waText(m.template, m.payload as Record<string, unknown>, cap.ign);
      if (!text) continue;
      wa.push(row('wa:' + m.idempotencyKey, t.name, cap.mobile, text, m.createdAt));
    }
    // WhatsApp-only messages (match results, rooms, reminders, substitutes) queued for this tournament.
    const seen = new Set(wa.map((x) => x.key));
    for (const m of waRows) {
      if (m.template === 'wa-manual' || seen.has(m.idempotencyKey)) continue;
      const d = m.payload as Record<string, unknown>;
      const text = waText(m.template, d, String(d.captain ?? ''));
      if (text) wa.push(row(m.idempotencyKey, String(d.team ?? ''), m.toAddress, text, m.createdAt));
    }
    wa.sort((a, b) => +b.at - +a.at);
    const failed = emails
      .filter((m) => m.status === 'FAILED')
      .slice(0, 50)
      .map((m) => ({ to: m.toAddress, template: m.template, error: m.lastError, at: m.createdAt }));
    const auto = {
      on: this.wa.enabled,
      sentToday: await this.wa.sentToday(),
      cap: env().WHATSAPP_DAILY_CAP,
      optedIn: teams.filter((t) => t.waOptIn).length,
      teams: teams.length,
    };
    return { email, failed, whatsapp: wa, auto };
  }

  /** Mark WhatsApp messages as sent (the admin sent them with the wa.me link, or through another provider). */
  async markWhatsapp(p: Principal, tournamentId: string, items: Array<{ key: string; mobile: string }>) {
    this.need(p, 'registration.view', tournamentId);
    if (items.some((x) => !/^wa:[\w:.-]{3,110}$/.test(x.key))) throw new BadRequestException('Unknown message');
    // Two bulk writes, so "Mark all as sent" stays quick with thousands of messages.
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.messageOutbox.updateMany({ where: { idempotencyKey: { in: items.map((x) => x.key) } }, data: { status: 'SENT', sentAt: now } }),
      this.prisma.messageOutbox.createMany({
        data: items.map(({ key, mobile }) => ({
          idempotencyKey: key,
          channel: 'WHATSAPP' as const,
          toAddress: mobile,
          template: 'wa-manual',
          payload: { tournamentId },
          status: 'SENT' as const,
          sentAt: now,
        })),
        skipDuplicates: true,
      }),
    ]);
    if (items.length > 1)
      await this.audit.log(p, {
        action: 'whatsapp.marked_sent',
        entity: 'tournament',
        entityId: tournamentId,
        summary: `${items.length} messages marked as sent`,
      });
    return { ok: true, marked: items.length };
  }

  /** Try a failed WhatsApp message again through Meta (demo "Retry automatically"). */
  async retryWhatsapp(p: Principal, tournamentId: string, keys: string[]) {
    this.need(p, 'registration.view', tournamentId);
    const r = await this.prisma.messageOutbox.updateMany({
      where: {
        idempotencyKey: { in: keys },
        channel: 'WHATSAPP',
        status: 'FAILED',
        template: { not: 'wa-manual' },
        payload: { path: ['tournamentId'], equals: tournamentId },
      },
      data: { status: 'PENDING', attempts: 0, lastError: null, sendAfter: new Date() },
    });
    this.wa.kick();
    return { retried: r.count };
  }

  // ---------------------------------------------------------------- complaints
  async teamComplaints(p: Principal) {
    if (p.type !== 'team') throw new ForbiddenException();
    return this.prisma.complaint.findMany({
      where: { teamId: p.id },
      orderBy: { createdAt: 'desc' },
      select: { id: true, reason: true, status: true, answer: true, createdAt: true, matchId: true },
    });
  }

  async fileComplaint(p: Principal, reason: string, matchId?: string) {
    if (p.type !== 'team') throw new ForbiddenException();
    const open = await this.prisma.complaint.count({ where: { teamId: p.id, status: 'OPEN' } });
    if (open >= 5) throw new BadRequestException('You already have 5 open complaints. Wait for an answer first.');
    if (matchId) {
      const ok = await this.prisma.match.findFirst({ where: { id: matchId, stage: { groups: { some: { teams: { some: { teamId: p.id } } } } } } });
      if (!ok) throw new BadRequestException('That match is not one of yours');
    }
    const c = await this.prisma.complaint.create({ data: { tournamentId: p.tournamentId, teamId: p.id, matchId: matchId ?? null, reason } });
    await this.audit.log(p, { action: 'complaint.filed', entity: 'complaint', entityId: c.id, summary: reason.slice(0, 120) });
    return { ok: true };
  }

  async complaints(p: Principal, tournamentId: string) {
    this.need(p, 'complaint.answer', tournamentId);
    const rows = await this.prisma.complaint.findMany({
      where: { tournamentId },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: {
        team: { select: { name: true, code: true } },
        match: { select: { gameNo: true, stage: { select: { name: true } }, group: { select: { label: true } } } },
      },
    });
    return rows.map((c) => ({
      id: c.id,
      team: `${c.team.name} (${c.team.code})`,
      match: c.match ? `${c.match.stage.name} · Group ${c.match.group?.label ?? ''} · Match ${c.match.gameNo}` : null,
      matchId: c.matchId,
      reason: c.reason,
      status: c.status,
      answer: c.answer,
      createdAt: c.createdAt,
    }));
  }

  async answerComplaint(p: Principal, id: string, answer: string, close: boolean) {
    const c = await this.prisma.complaint.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Complaint not found');
    this.need(p, 'complaint.answer', c.tournamentId);
    await this.prisma.$transaction(async (tx) => {
      await tx.complaint.update({ where: { id }, data: { answer, status: close ? 'CLOSED' : 'ANSWERED', answeredById: p.id, answeredAt: new Date() } });
      // Tell the team (old site complaint_update).
      const t = await tx.tournament.findUniqueOrThrow({ where: { id: c.tournamentId }, select: { name: true } });
      const m = c.matchId ? await tx.match.findUnique({ where: { id: c.matchId }, select: { gameNo: true, stage: { select: { name: true } } } }) : null;
      const cap = (await this.outbox.captains(tx, [c.teamId])).get(c.teamId);
      const n = await tx.messageOutbox.count({ where: { idempotencyKey: { startsWith: `complaint-update:${id}:` } } });
      const payload = {
        tournamentId: c.tournamentId,
        tournament: t.name,
        team: cap?.team ?? '',
        captain: cap?.captain ?? '',
        match: m ? `${m.stage.name} Match ${m.gameNo}` : null,
        answer,
      };
      if (cap) {
        await this.outbox.queueEmail(tx, { key: `complaint-update:${id}:${n}`, to: cap.email, template: 'complaint-update', teamId: c.teamId, payload });
      }
      await this.audit.log(p, { action: 'complaint.answered', entity: 'complaint', entityId: id, summary: answer.slice(0, 120) }, tx);
    });
    return this.complaints(p, c.tournamentId);
  }

  // ---------------------------------------------------------------- ads
  async ads(p: Principal, tournamentId: string) {
    this.need(p, 'announcement.publish', tournamentId);
    return this.prisma.ad.findMany({ where: { tournamentId }, orderBy: { createdAt: 'desc' } });
  }

  async saveAd(
    p: Principal,
    tournamentId: string,
    a: { sponsor?: string; message?: string; mediaUrl?: string; mediaType?: 'image' | 'video'; linkUrl?: string; isActive: boolean },
  ) {
    this.need(p, 'announcement.publish', tournamentId);
    const ad = await this.prisma.ad.create({
      data: {
        tournamentId,
        sponsor: a.sponsor ?? null,
        message: a.message ?? null,
        mediaKey: a.mediaUrl ?? null,
        mediaType: a.mediaUrl ? (a.mediaType ?? 'image') : null,
        linkUrl: a.linkUrl ?? null,
        isActive: a.isActive,
      },
    });
    await this.audit.log(p, { action: 'ad.created', entity: 'ad', entityId: ad.id, summary: a.sponsor ?? a.message ?? '' });
    return this.ads(p, tournamentId);
  }

  async setAd(p: Principal, id: string, isActive: boolean | null) {
    const ad = await this.prisma.ad.findUnique({ where: { id } });
    if (!ad?.tournamentId) throw new NotFoundException('Ad not found');
    this.need(p, 'announcement.publish', ad.tournamentId);
    if (isActive === null) await this.prisma.ad.delete({ where: { id } });
    else await this.prisma.ad.update({ where: { id }, data: { isActive } });
    await this.audit.log(p, { action: isActive === null ? 'ad.deleted' : 'ad.updated', entity: 'ad', entityId: id });
    return this.ads(p, ad.tournamentId);
  }

  async publicAds(slug: string) {
    const t = await this.prisma.tournament.findUnique({ where: { slug }, select: { id: true } });
    if (!t) throw new NotFoundException('Tournament not found');
    const now = new Date();
    const ads = await this.prisma.ad.findMany({
      where: {
        tournamentId: t.id,
        isActive: true,
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    return ads.map((a) => ({ id: a.id, sponsor: a.sponsor, message: a.message, mediaUrl: a.mediaKey, mediaType: a.mediaType, linkUrl: a.linkUrl }));
  }
}
