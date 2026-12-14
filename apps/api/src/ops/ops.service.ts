import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../notifications/outbox.service';
import { can, Principal } from '../auth/principal';
import { groupText, scoreText } from '../notifications/email-templates';

/**
 * Admin tools from the old site: WhatsApp queue (wa.me links, old site viewWhatsapp), complaints, ads,
 * the activity log and the email outbox status.
 */

// Old site WA_TPL texts, filled from the email that was queued for the same event.
function waText(template: string, d: Record<string, unknown>, captain: string): string | null {
  switch (template) {
    case 'team-registered':
      return `Hi ${captain}, your team ${d.teamName} is registered for ${d.tournament}. Your Team ID is ${d.code}. Please check your email inbox and watch My Team for your registration status.`;
    case 'team-decision':
      return d.status === 'APPROVED'
        ? `Hi ${captain}, your team ${d.teamName} is approved for ${d.tournament}. Your Team ID is ${d.code}${d.slotNo ? ` and your slot number is ${d.slotNo}` : ''}. Please watch My Team for your group and match times.`
        : null;
    case 'stage-group': {
      const t = d.firstMatch ? new Date(String(d.firstMatch)) : null;
      const day = t ? t.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }) : '';
      const time = t ? t.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }) : '';
      return `Hi ${captain}, your team is in ${groupText(d.group)} for ${d.tournament} ${d.stage}, slot ${d.slot}. Your first match starts on ${day} at ${time}. Please check in on My Team before each match.`;
    }
    case 'stage-result':
      return String(d.outcome).startsWith('Qualified') || d.outcome === 'Champions'
        ? `Hi ${captain}, ${d.team} finished #${d.rank} in ${d.stage} with ${scoreText(d)}. ${d.outcome}!`
        : `Hi ${captain}, ${d.team} finished #${d.rank} in ${d.stage} with ${scoreText(d)}. Thank you for playing ${d.tournament}.`;
    // WhatsApp-only messages (old site WA_TPL texts).
    case 'match-result':
      return d.rounds != null
        ? `Hi ${captain}, the result for ${d.match} is published. You ${d.won ? 'won' : 'lost'} the game ${d.rounds}–${d.opponentRounds} with ${d.kills} kills. See the full table on the website.`
        : `Hi ${captain}, the result for ${d.match} is published. You placed #${d.place} with ${d.kills} kills for a total of ${d.points} points. See the full table on the website.`;
    case 'match-room':
      return `Hi ${captain}, the Free Fire custom room for ${d.match} is open. Room ID: ${d.roomId}. Room entry: ${d.roomPassword}. Please sit in slot ${d.slot} and be ready before the match starts.`;
    case 'match-reminder':
      return `Hi ${captain}, your next match, ${d.match}, starts today at ${d.time}${d.map ? ` on the ${d.map} map` : ''}. Please check in on My Team now. Room details will be shared before the start.`;
    case 'tournament-reminder':
      return `Hi ${captain}, this is a reminder that ${d.tournament} starts on ${d.when}. Please check in on My Team before your first match and keep your players ready.`;
    case 'complaint-update':
      return `Hi ${captain}, your result complaint${d.match ? ` about ${d.match}` : ''} has been checked. The answer from the organisers: ${d.answer}. Please check My Team for the result.`;
    default:
      return null;
  }
}

@Injectable()
export class OpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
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
    return rows.map((r) => ({ at: r.at, who: r.actorType === 'staff' ? (name.get(r.actorId ?? '') ?? 'staff') : r.actorType, action: r.action, summary: r.summary ?? '' }));
  }

  // ---------------------------------------------------------------- emails + WhatsApp
  async messages(p: Principal, tournamentId: string) {
    this.need(p, 'registration.view', tournamentId);
    const teams = await this.prisma.team.findMany({
      where: { tournamentId },
      select: { id: true, name: true, loginEmail: true, members: { where: { isCaptain: true }, select: { ign: true, mobile: true } } },
    });
    const byEmail = new Map(teams.map((t) => [t.loginEmail.toLowerCase(), t]));
    const emails = await this.prisma.messageOutbox.findMany({ where: { channel: 'EMAIL', toAddress: { in: [...byEmail.keys()] } }, orderBy: { createdAt: 'desc' }, take: 2000 });
    const sentWa = new Set(
      (await this.prisma.messageOutbox.findMany({ where: { channel: 'WHATSAPP', status: 'SENT' }, select: { idempotencyKey: true } })).map((x) => x.idempotencyKey),
    );
    const email = { pending: 0, sent: 0, failed: 0 };
    const wa: Array<{ key: string; team: string; mobile: string; text: string; at: Date; sent: boolean }> = [];
    for (const m of emails) {
      if (m.status === 'SENT') email.sent++;
      else if (m.status === 'FAILED') email.failed++;
      else email.pending++;
      const t = byEmail.get(m.toAddress.toLowerCase());
      const cap = t?.members[0];
      if (!t || !cap) continue;
      const text = waText(m.template, m.payload as Record<string, unknown>, cap.ign);
      if (!text) continue;
      const key = 'wa:' + m.idempotencyKey;
      wa.push({ key, team: t.name, mobile: cap.mobile, text, at: m.createdAt, sent: sentWa.has(key) });
    }
    // WhatsApp-only messages (match results, rooms, reminders) queued for this tournament.
    const waRows = await this.prisma.messageOutbox.findMany({
      where: { channel: 'WHATSAPP', template: { not: 'wa-manual' }, payload: { path: ['tournamentId'], equals: tournamentId } },
      orderBy: { createdAt: 'desc' },
      take: 3000,
    });
    for (const m of waRows) {
      const d = m.payload as Record<string, unknown>;
      // Email-based reminders/complaint answers already appear once from their email row.
      if (wa.some((x) => x.key === m.idempotencyKey)) continue;
      const text = waText(m.template, d, String(d.captain ?? ''));
      if (text) wa.push({ key: m.idempotencyKey, team: String(d.team ?? ''), mobile: m.toAddress, text, at: m.createdAt, sent: m.status === 'SENT' });
    }
    wa.sort((a, b) => +b.at - +a.at);
    const failed = emails.filter((m) => m.status === 'FAILED').slice(0, 50).map((m) => ({ to: m.toAddress, template: m.template, error: m.lastError, at: m.createdAt }));
    return { email, failed, whatsapp: wa };
  }

  /** Mark a WhatsApp message as sent (the admin sent it with the wa.me link). */
  async markWhatsapp(p: Principal, tournamentId: string, key: string, mobile: string) {
    this.need(p, 'registration.view', tournamentId);
    if (!/^wa:[\w:.-]{3,110}$/.test(key)) throw new BadRequestException('Unknown message');
    await this.prisma.messageOutbox.upsert({
      where: { idempotencyKey: key },
      create: { idempotencyKey: key, channel: 'WHATSAPP', toAddress: mobile, template: 'wa-manual', payload: { tournamentId }, status: 'SENT', sentAt: new Date() },
      update: { status: 'SENT', sentAt: new Date() },
    });
    return { ok: true };
  }

  // ---------------------------------------------------------------- complaints
  async teamComplaints(p: Principal) {
    if (p.type !== 'team') throw new ForbiddenException();
    return this.prisma.complaint.findMany({ where: { teamId: p.id }, orderBy: { createdAt: 'desc' }, select: { id: true, reason: true, status: true, answer: true, createdAt: true, matchId: true } });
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
      include: { team: { select: { name: true, code: true } }, match: { select: { gameNo: true, stage: { select: { name: true } }, group: { select: { label: true } } } } },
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
      const payload = { tournamentId: c.tournamentId, tournament: t.name, team: cap?.team ?? '', captain: cap?.captain ?? '', match: m ? `${m.stage.name} Match ${m.gameNo}` : null, answer };
      if (cap) {
        await this.outbox.queueEmail(tx, { key: `complaint-update:${id}:${n}`, to: cap.email, template: 'complaint-update', payload });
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

  async saveAd(p: Principal, tournamentId: string, a: { sponsor?: string; message?: string; mediaUrl?: string; mediaType?: 'image' | 'video'; linkUrl?: string; isActive: boolean }) {
    this.need(p, 'announcement.publish', tournamentId);
    const ad = await this.prisma.ad.create({
      data: { tournamentId, sponsor: a.sponsor ?? null, message: a.message ?? null, mediaKey: a.mediaUrl ?? null, mediaType: a.mediaUrl ? (a.mediaType ?? 'image') : null, linkUrl: a.linkUrl ?? null, isActive: a.isActive },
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
      where: { tournamentId: t.id, isActive: true, OR: [{ startsAt: null }, { startsAt: { lte: now } }], AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    return ads.map((a) => ({ id: a.id, sponsor: a.sponsor, message: a.message, mediaUrl: a.mediaKey, mediaType: a.mediaType, linkUrl: a.linkUrl }));
  }
}
