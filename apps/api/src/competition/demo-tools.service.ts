import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { can, Principal } from '../auth/principal';
import { RegistrationsService } from '../registrations/registrations.service';
import { CompetitionService, ResultRow } from './competition.service';

/** Demo tools are on only when DEMO_TOOLS=true (local and test sites). Never set it on the live site. */
export const demoToolsOn = () => process.env.DEMO_TOOLS === 'true';

const NAMES = [
  'Thunder',
  'Phoenix',
  'Cobra',
  'Titans',
  'Vipers',
  'Wolves',
  'Falcons',
  'Raptors',
  'Spartans',
  'Ninjas',
  'Hawks',
  'Sharks',
  'Dragons',
  'Rangers',
  'Panthers',
  'Knights',
  'Ghosts',
  'Storm',
  'Blaze',
  'Legends',
];
const FIRST = ['Ravi', 'Arun', 'Karthik', 'Vijay', 'Surya', 'Ajith', 'Hari', 'Bala', 'Dinesh', 'Gokul', 'Mani', 'Naveen', 'Prakash', 'Ram', 'Siva', 'Vikram'];
const rnd = (n: number) => Math.floor(Math.random() * n);

/**
 * Demo data tools from the demo site's Settings → Demo data: sample teams, simulated results, reset everything.
 * Sample teams get fake @example.test emails and are created "quiet", so nothing is ever emailed or sent on WhatsApp.
 */
@Injectable()
export class DemoToolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly regs: RegistrationsService,
    private readonly c: CompetitionService,
  ) {}

  private guard(p: Principal, tournamentId: string) {
    if (!demoToolsOn()) throw new NotFoundException();
    if (!can(p, 'tournament.manage', tournamentId)) throw new ForbiddenException('You do not have permission for this tournament');
  }

  /** Adds `count` approved sample teams (or as many as there are free slots). */
  async sampleTeams(p: Principal, tournamentId: string, count: number) {
    this.guard(p, tournamentId);
    const t = await this.prisma.tournament.findUniqueOrThrow({ where: { id: tournamentId }, select: { nextTeamNo: true, capacity: true } });
    // Only fill the free slots, so no sample team ends up on the waitlist.
    const taken = await this.prisma.team.count({ where: { tournamentId, entry: 'SLOT', status: { in: ['PENDING', 'APPROVED'] } } });
    count = Math.min(count, Math.max(0, t.capacity - taken));
    let made = 0;
    let n = t.nextTeamNo + 1000;
    for (let i = 0; i < count; i++) {
      n++;
      const tag = `T${n}`;
      const name = `${NAMES[n % NAMES.length]} ${n}`;
      const players = [0, 1, 2, 3].map((k) => ({
        ign: `${tag}x${FIRST[(n + k * 5) % FIRST.length]}`.slice(0, 20),
        uid: String(100000000 + n * 10 + k),
        mobile: String(9000000000 + n * 10 + k),
        email: k === 0 ? `captain${n}@example.test` : '',
      }));
      try {
        const team = await this.prisma.$transaction(
          (tx) => this.regs.createTeam(tx, tournamentId, { name, players }, { entry: 'SLOT', source: 'demo', skipOpenCheck: true, quiet: true }),
          { isolationLevel: 'ReadCommitted' },
        );
        if (team.status === 'PENDING') await this.prisma.team.update({ where: { id: team.id }, data: { status: 'APPROVED', decidedAt: new Date() } });
        made++;
      } catch {
        // Slots full, or registration already has stages: stop quietly.
        break;
      }
    }
    await this.audit.log(p, { action: 'demo.sample_teams', entity: 'tournament', entityId: tournamentId, summary: `${made} sample teams` });
    return { added: made };
  }

  /** Random results (approved) for every match of a stage that has none yet (demo simulate). */
  async simulateStage(p: Principal, stageId: string) {
    const st = await this.prisma.stage.findUnique({ where: { id: stageId }, select: { tournamentId: true, config: true, name: true } });
    if (!st) throw new NotFoundException('Stage not found');
    this.guard(p, st.tournamentId);
    const cs = (st.config as { kind?: string } | null)?.kind === 'cs';
    const ids = await this.prisma.match.findMany({
      where: { stageId, resultStatus: { not: 'APPROVED' } },
      orderBy: [{ groupId: 'asc' }, { gameNo: 'asc' }],
      select: { id: true },
    });
    let done = 0;
    for (const { id } of ids) {
      const m = await this.prisma.match.findUniqueOrThrow({ where: { id }, include: { stage: true, group: { include: { teams: true } } } });
      if (m.status === 'SKIPPED' || m.resultStatus === 'APPROVED' || m.resultStatus === 'SKIPPED') continue;
      const teams = await this.c.playTeamIds(m);
      if (!teams.length) continue;
      let rows: ResultRow[];
      if (cs) {
        const [a, b] = rnd(2) ? [teams[0], teams[1]] : [teams[1], teams[0]];
        rows = [
          { teamId: a, rounds: 4, kills: 8 + rnd(10) },
          { teamId: b, rounds: rnd(4), kills: rnd(12) },
        ];
      } else {
        const order = [...teams].sort(() => Math.random() - 0.5);
        rows = order.map((teamId, i) => ({ teamId, place: i + 1, kills: Math.max(0, rnd(10) - Math.floor(i / 3)) }));
      }
      await this.c.saveResults(p, id, rows, true, 'manual', true); // made-up results have no screenshot
      done++;
    }
    await this.audit.log(p, { action: 'demo.simulated', entity: 'stage', entityId: stageId, summary: `${st.name}: ${done} matches` });
    return { simulated: done };
  }

  /** Deletes every team, stage, result and invite of the tournament and opens registration again (demo reset). */
  async reset(p: Principal, tournamentId: string) {
    this.guard(p, tournamentId);
    await this.prisma.$transaction(async (tx) => {
      await tx.stage.deleteMany({ where: { tournamentId } });
      await tx.team.deleteMany({ where: { tournamentId } });
      await tx.manager.deleteMany({ where: { tournamentId } });
      await tx.wildcardInvite.deleteMany({ where: { tournamentId } });
      // Queued messages of the deleted teams (demo data only), so the WhatsApp page starts empty too.
      await tx.messageOutbox.deleteMany({ where: { channel: 'WHATSAPP', payload: { path: ['tournamentId'], equals: tournamentId } } });
      await tx.messageOutbox.deleteMany({ where: { channel: 'EMAIL', toAddress: { endsWith: '@example.test' } } });
      await tx.tournament.update({ where: { id: tournamentId }, data: { status: 'REGISTRATION', regOpen: true } });
      await this.audit.log(
        p,
        {
          action: 'demo.reset',
          entity: 'tournament',
          entityId: tournamentId,
          summary: 'All teams, stages, results and queued messages deleted; registration open',
        },
        tx,
      );
    });
    return { ok: true };
  }
}
