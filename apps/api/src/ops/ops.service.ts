import { createHash } from 'node:crypto';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MGR, OutboxService } from '../notifications/outbox.service';
import { can, Principal } from '../auth/principal';
import { waText } from '../notifications/whatsapp-texts';
import { WhatsappSenderService } from '../notifications/whatsapp-sender.service';
import { env } from '../config/env';
import { CompetitionService } from '../competition/competition.service';
import { WA_FOOTER, WA_TPL, waMessage, waParam, type WaName } from '../notifications/whatsapp-templates';
import type { Upload } from '../ocr/ocr.service';
import { SiteService } from '../site/site.service';

/**
 * Admin tools from the old site: WhatsApp queue (wa.me links, old site viewWhatsapp), complaints,
 * the activity log and the email outbox status.
 */

const MAX_SHOTS = 4;
const wantsNews = (t: { newsOptIn: boolean; status: string }) => t.newsOptIn && t.status !== 'REJECTED' && t.status !== 'WITHDRAWN';

@Injectable()
export class OpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly wa: WhatsappSenderService,
    private readonly competition: CompetitionService,
    private readonly site: SiteService,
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

  // ---------------------------------------------------------------- counts (sidebar badges and Dashboard)
  async overview(p: Principal, tournamentId: string) {
    this.need(p, 'registration.view', tournamentId);
    const [byStatus, wildCards, results, complaints, subs, msgs] = await Promise.all([
      this.prisma.team.groupBy({ by: ['status'], where: { tournamentId, entry: 'SLOT' }, _count: true }),
      this.prisma.team.count({ where: { tournamentId, entry: 'WILDCARD', status: 'APPROVED' } }),
      this.prisma.match.count({ where: { stage: { tournamentId }, resultStatus: 'SUBMITTED' } }),
      this.prisma.complaint.count({ where: { tournamentId, status: 'OPEN' } }),
      this.prisma.substituteRequest.count({ where: { status: 'PENDING', team: { tournamentId } } }),
      // The same list as the WhatsApp page, so the numbers always agree.
      this.messages(p, tournamentId),
    ]);
    const n = (s: string) => byStatus.find((x) => x.status === s)?._count ?? 0;
    return {
      pending: n('PENDING'),
      approved: n('APPROVED'),
      waitlist: n('WAITLIST'),
      rejected: n('REJECTED'),
      wildCards,
      results,
      complaints,
      subs,
      waFailed: msgs.whatsapp.filter((w) => w.status === 'failed').length,
      waQueued: msgs.whatsapp.filter((w) => w.status === 'pending').length,
    };
  }

  // ---------------------------------------------------------------- WhatsApp templates (demo waTemplatesCard)
  /** Every template, each filled in for one team with its real group, match and result where it has them. */
  async waTemplates(p: Principal, tournamentId: string, teamId?: string) {
    this.need(p, 'registration.view', tournamentId);
    const teams = await this.prisma.team.findMany({
      where: { tournamentId, status: 'APPROVED' },
      orderBy: [{ entry: 'asc' }, { slotNo: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, name: true, code: true, slotNo: true, members: { orderBy: { slot: 'asc' }, select: { slot: true, ign: true, isCaptain: true } } },
    });
    const c = await this.competition.preview(tournamentId);
    const stages = c.stages.filter((s) => s.status !== 'draft');
    const where = (id: string) => {
      for (const st of [...stages].reverse()) {
        const unit = st.groups.find((g) => g.kind !== 'lobby' && g.teams.some((x) => x.id === id));
        if (!unit) continue;
        const room = st.groups.find((g) => g.matches.length && g.teams.some((x) => x.id === id)) ?? unit;
        const ms = room.matches;
        return { st, unit, room, m: ms.find((x) => x.resultStatus !== 'APPROVED' && x.resultStatus !== 'SKIPPED') ?? ms[0], played: ms.filter((x) => x.resultStatus === 'APPROVED').pop() };
      }
      return null;
    };
    const t = teams.find((x) => x.id === teamId) ?? teams.find((x) => where(x.id)) ?? teams[0] ?? null;
    const w = t ? where(t.id) : null;
    const info = await this.prisma.tournament.findUniqueOrThrow({ where: { id: tournamentId }, select: { startsAt: true } });
    const team = t?.name ?? 'Team Thunder';
    const captain = t ? (t.members.find((m) => m.isCaptain) ?? t.members[0])?.ign : 'THxRavi';
    const tn = c.tournament.name;
    const stage = w?.st.name ?? 'Stage 1';
    const group = w?.unit.name ?? 'Group 1';
    const label = (m?: { no: number }) => `${stage} · ${w?.room.name ?? group} · Match ${m?.no ?? 1}`;
    const at = (w?.m?.scheduledAt ?? info.startsAt ?? new Date(Date.now() + 7 * 86_400_000)).toISOString();
    const start = (info.startsAt ?? new Date(at)).toISOString();
    const time = new Date(at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
    const now = new Date().toISOString();
    const slot = w ? Math.max(1, w.room.teams.findIndex((x) => x.id === t?.id) + 1) : (t?.slotNo ?? 1);
    const r = w?.played?.results.find((x) => x.teamId === t?.id && x.place);
    const row = w?.unit.standings.find((x) => x.teamId === t?.id && x.played);
    const rank = row?.rank ?? 3;
    const points = row?.points ?? 46;
    // The same function fills the real messages, so the preview cannot say something else.
    const fill = (tpl: string, d: Record<string, unknown>) => waMessage(tpl, { team, tournament: tn, ...d }, captain ?? '')?.params ?? [];
    const values: Record<WaName, unknown[]> = {
      team_registered: fill('team-registered', { code: t?.code ?? 'FF-0001' }),
      team_approved: fill('team-decision', { status: 'APPROVED', code: t?.code ?? 'FF-0001', slotNo: t ? t.slotNo : 1 }),
      tournament_reminder: fill('tournament-reminder', { at: start }),
      stage_group: fill('stage-group', { group, stage, slot, firstMatch: at }),
      match_reminder: fill('match-reminder', { match: label(w?.m), time, map: w?.m?.map ?? 'Bermuda' }),
      match_room: fill('match-room', { match: label(w?.m), roomId: '48213907', roomPassword: 'jc2026', slot }),
      match_rescheduled: fill('match-moved', { match: label(w?.m), at: new Date(new Date(at).getTime() + 7_200_000).toISOString(), reason: 'server issue in the room' }),
      match_cancelled: fill('match-cancelled', { match: label(w?.m), reason: 'not enough teams checked in' }),
      match_result: fill('match-result', { match: label(w?.played), place: r?.place ?? 2, kills: r?.kills ?? 9, points: r?.points ?? 18 }),
      stage_standings: fill('stage-result', { stage, group, rank, points, outcome: 'Qualified for the next stage' }),
      team_eliminated: fill('stage-result', { stage, group, rank, points, outcome: 'Eliminated' }),
      substitute_update: fill('substitute-update', { leaves: t?.members[3]?.ign ?? 'Player 4', comesIn: 'NewPlayer07', approved: true }),
      password_changed: fill('password-changed', { at: now }),
      login_details_changed: fill('login-changed', { what: 'captain mobile number', at: now }),
      next_tournament: fill('next-tournament', { next: 'our next cup', at: new Date(Date.now() + 30 * 86_400_000).toISOString() }),
      complaint_update: fill('complaint-update', { match: label(w?.played), answer: 'we checked the screenshot and corrected your kills to 9' }),
    };
    return {
      footer: WA_FOOTER,
      site: env().WEB_URL.replace(/\/$/, ''),
      full: env().WA_TEMPLATES === 'full',
      team: t ? { id: t.id, name: t.name } : null,
      teams: teams.map((x) => ({ id: x.id, name: x.name })),
      templates: Object.entries(WA_TPL).map(([name, x]) => ({ name, ...x, values: values[name as WaName].map(waParam) })),
    };
  }

  // ---------------------------------------------------------------- emails + WhatsApp
  async messages(p: Principal, tournamentId: string) {
    this.need(p, 'registration.view', tournamentId);
    const teams = await this.prisma.team.findMany({
      where: { tournamentId },
      select: { id: true, name: true, loginEmail: true, waOptIn: true, newsOptIn: true, status: true, managerId: true, members: { where: { isCaptain: true }, select: { ign: true, mobile: true } } },
    });
    const managers = await this.prisma.manager.findMany({ where: { tournamentId }, select: { id: true, name: true, mobile: true, email: true } });
    const mgrByEmail = new Map(managers.map((m) => [m.email.toLowerCase(), m]));
    const byEmail = new Map(teams.map((t) => [t.loginEmail.toLowerCase(), t]));
    const optIn = new Map<string, { waOptIn: boolean; newsOptIn: boolean }>(teams.filter((t) => t.members[0]).map((t) => [t.members[0].mobile, t]));
    // A manager gets automatic messages when the box was ticked for any of their teams (same rule as the sender).
    for (const m of managers) {
      const own = teams.filter((t) => t.managerId === m.id);
      optIn.set(m.mobile, { waOptIn: own.some((t) => t.waOptIn), newsOptIn: own.some((t) => t.newsOptIn) });
    }
    const full = env().WA_TEMPLATES === 'full';
    const emails = await this.prisma.messageOutbox.findMany({
      where: { channel: 'EMAIL', toAddress: { in: [...byEmail.keys(), ...mgrByEmail.keys()] } },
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
      /** WhatsApp template it uses (Admin → WhatsApp lists them). */
      template: string;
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
    const tplName = (m: { template: string; payload: unknown }, captain: string) =>
      waMessage(m.template, m.payload as Record<string, unknown>, captain)?.name ?? m.template.replace(/-/g, '_');
    const row = (key: string, template: string, team: string, mobile: string, text: string, at: Date): Wa => {
      const m = waByKey.get(key);
      const status = m ? (m.status === 'SENDING' ? 'PENDING' : m.status) : 'PENDING';
      return {
        key,
        template,
        team,
        mobile,
        text,
        at,
        sent: status === 'SENT',
        status: status.toLowerCase(),
        auto: !!m?.providerId,
        // News only goes out by itself with its own tick and its own Meta template.
        optIn: (template === 'next_tournament' ? full && optIn.get(mobile)?.newsOptIn : optIn.get(mobile)?.waOptIn) ?? false,
        error: m?.status === 'FAILED' ? m.lastError : null,
      };
    };
    for (const m of emails) {
      if (m.status === 'SENT') email.sent++;
      else if (m.status === 'FAILED') email.failed++;
      else email.pending++;
      const mgr = mgrByEmail.get(m.toAddress.toLowerCase());
      if (mgr) {
        // The manager's copy: the message itself says which of their teams it is about. Their own login emails have no WhatsApp copy.
        const d = m.payload as Record<string, unknown>;
        const text = m.idempotencyKey.endsWith(MGR) ? waText(m.template, d, mgr.name) : null;
        if (text) wa.push(row('wa:' + m.idempotencyKey, tplName(m, mgr.name), String(d.teamName ?? d.team ?? ''), mgr.mobile, text, m.createdAt));
        continue;
      }
      const t = byEmail.get(m.toAddress.toLowerCase());
      const cap = t?.members[0];
      if (!t || !cap) continue;
      const text = waText(m.template, m.payload as Record<string, unknown>, cap.ign);
      if (!text) continue;
      wa.push(row('wa:' + m.idempotencyKey, tplName(m, cap.ign), t.name, cap.mobile, text, m.createdAt));
    }
    // WhatsApp-only messages (match results, rooms, reminders, substitutes) queued for this tournament.
    const seen = new Set(wa.map((x) => x.key));
    for (const m of waRows) {
      if (m.template === 'wa-manual' || seen.has(m.idempotencyKey)) continue;
      const d = m.payload as Record<string, unknown>;
      const text = waText(m.template, d, String(d.captain ?? ''));
      if (text) wa.push(row(m.idempotencyKey, tplName(m, String(d.captain ?? '')), String(d.team ?? ''), m.toAddress, text, m.createdAt));
    }
    wa.sort((a, b) => +b.at - +a.at);
    const failed = emails
      .filter((m) => m.status === 'FAILED')
      .slice(0, 50)
      .map((m) => ({ to: m.toAddress, template: m.template, error: m.lastError, at: m.createdAt }));
    const auto = {
      on: this.wa.enabled,
      paused: (await this.prisma.tournament.findUnique({ where: { id: tournamentId }, select: { notifyPaused: true } }))?.notifyPaused ?? false,
      sentToday: await this.wa.sentToday(),
      cap: env().WHATSAPP_DAILY_CAP,
      optedIn: teams.filter((t) => t.waOptIn).length,
      news: teams.filter(wantsNews).length,
      teams: teams.length,
    };
    return { email, failed, whatsapp: wa, auto };
  }

  /** Queues "our next tournament opens" for captains who ticked the news box when they registered, and nobody else. */
  async announceNext(p: Principal, tournamentId: string, next: string, opens: Date) {
    this.need(p, 'tournament.manage', tournamentId);
    const t = await this.prisma.tournament.findUnique({ where: { id: tournamentId }, select: { name: true } });
    if (!t) throw new NotFoundException('Tournament not found');
    const teams = (await this.prisma.team.findMany({ where: { tournamentId, newsOptIn: true }, select: { id: true, status: true, newsOptIn: true } })).filter(wantsNews);
    if (!teams.length) throw new BadRequestException('No captain has asked for news yet');
    // The same announcement twice is queued once.
    const tag = createHash('sha256').update(`${next}|${opens.toISOString()}`).digest('hex').slice(0, 12);
    await this.prisma.$transaction(
      async (tx) => {
        const caps = await this.outbox.captains(tx, teams.map((x) => x.id));
        const mgrs = await this.outbox.managers(tx, teams.map((x) => x.id));
        const told = new Set<string>(); // a manager of several teams gets the news once
        for (const [id, cap] of caps) {
          const news = { tournamentId, team: cap.team, tournament: t.name, next, at: opens.toISOString() };
          const mgr = mgrs.get(id);
          if (mgr && !told.has(mgr.id)) {
            told.add(mgr.id);
            await this.outbox.queueWhatsapp(tx, { key: `next:${tag}:${mgr.id}`, to: mgr.mobile, template: 'next-tournament', payload: { ...news, captain: mgr.name } });
          }
          await this.outbox.queueWhatsapp(tx, { key: `next:${tag}:${id}`, to: cap.mobile, template: 'next-tournament', payload: { ...news, captain: cap.captain } });
        }
        await this.audit.log(p, { action: 'tournament.next_announced', entity: 'tournament', entityId: tournamentId, summary: `${next}: ${caps.size} captains` }, tx);
      },
      { timeout: 60_000 },
    );
    return { queued: teams.length };
  }

  // ---------------------------------------------------------------- result screenshots
  private async matchOf(p: Principal, matchId: string) {
    const m = await this.prisma.match.findUnique({ where: { id: matchId }, select: { resultStatus: true, stage: { select: { tournamentId: true, status: true } } } });
    if (!m) throw new NotFoundException('Match not found');
    this.need(p, 'result.submit', m.stage.tournamentId);
    return { tournamentId: m.stage.tournamentId, stage: m.stage.status, resultStatus: m.resultStatus };
  }

  async addShot(p: Principal, matchId: string, file: Upload | undefined) {
    const m = await this.matchOf(p, matchId);
    if (m.stage !== 'LIVE') throw new BadRequestException('The stage is not running');
    if ((await this.prisma.media.count({ where: { matchId } })) >= MAX_SHOTS) throw new BadRequestException(`${MAX_SHOTS} screenshots is the limit for one match. Delete one first.`);
    const x = await this.site.store(m.tournamentId, file, false, true, matchId);
    return { id: x.id };
  }

  async shotFile(p: Principal, matchId: string, id: string) {
    await this.matchOf(p, matchId);
    const x = await this.prisma.media.findFirst({ where: { id, matchId } });
    if (!x) throw new NotFoundException('No screenshot');
    return { mime: x.mime, data: Buffer.from(x.data) };
  }

  async dropShot(p: Principal, matchId: string, id: string) {
    const m = await this.matchOf(p, matchId);
    // Once a result is published, its proof is removed only by someone who may approve results.
    if (m.resultStatus === 'APPROVED') this.need(p, 'result.approve', m.tournamentId);
    const n = await this.prisma.media.deleteMany({ where: { id, matchId } });
    if (!n.count) throw new NotFoundException('No screenshot');
    await this.audit.log(p, { action: 'result.screenshot_deleted', entity: 'match', entityId: matchId });
    return { ok: true };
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
    return { ok: true, id: c.id };
  }

  /** The team's screenshot for a complaint it just sent. Only staff can open it. */
  async complaintShot(p: Principal, id: string, file: Upload | undefined) {
    if (p.type !== 'team') throw new ForbiddenException();
    const c = await this.prisma.complaint.findFirst({ where: { id, teamId: p.id, status: 'OPEN' } });
    if (!c) throw new NotFoundException('Complaint not found');
    if (c.screenshotKey) throw new BadRequestException('This complaint already has a screenshot');
    const m = await this.site.store(c.tournamentId, file, false, true);
    await this.prisma.complaint.update({ where: { id }, data: { screenshotKey: m.id } });
    return { ok: true };
  }

  async complaintShotFile(p: Principal, id: string) {
    const c = await this.prisma.complaint.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Complaint not found');
    this.need(p, 'complaint.answer', c.tournamentId);
    const m = c.screenshotKey ? await this.prisma.media.findFirst({ where: { id: c.screenshotKey, tournamentId: c.tournamentId } }) : null;
    if (!m) throw new NotFoundException('No screenshot');
    return { mime: m.mime, data: Buffer.from(m.data) };
  }

  async complaints(p: Principal, tournamentId: string) {
    this.need(p, 'complaint.answer', tournamentId);
    const rows = await this.prisma.complaint.findMany({
      where: { tournamentId },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: {
        team: { select: { name: true, code: true } },
        match: {
          select: {
            gameNo: true,
            resultStatus: true,
            stage: { select: { name: true } },
            group: { select: { label: true } },
            results: { select: { teamId: true, place: true, kills: true, rounds: true, noShow: true } },
          },
        },
      },
    });
    const onRecord = (c: (typeof rows)[number]) => {
      const r = c.match?.resultStatus === 'APPROVED' ? c.match.results.find((x) => x.teamId === c.teamId) : null;
      if (!r) return null;
      return r.noShow ? 'No-show' : r.rounds != null ? `${r.rounds} rounds, ${r.kills} kills` : `#${r.place}, ${r.kills} kills`;
    };
    return rows.map((c) => ({
      id: c.id,
      onRecord: onRecord(c),
      hasShot: !!c.screenshotKey,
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
}
