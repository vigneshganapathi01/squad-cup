import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as E from '@justice/engine';
import { AuditService } from '../audit/audit.service';
import { can, type Principal } from '../auth/principal';
import { env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

export const MAX_SHOT_BYTES = 10 * 1024 * 1024;

/** What multer hands over for one uploaded file (memory storage). */
export interface Upload {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/** One player as the OCR service returns it. */
interface OcrPlayer {
  name: string;
  alts?: string[];
  conf: number;
  kills: number | null;
  kills_conf?: number;
  kills_checked?: boolean;
  crop?: string;
  kills_crop?: string;
}
interface OcrTeam {
  rank: number;
  shot?: number;
  partial?: boolean;
  players: OcrPlayer[];
}

type Roster = { id: string; code: string; name: string; players: { uid: string; name: string; slot: number }[] }[];

/** Real image types only: checks the file's first bytes, not just the name or the browser's label. */
export function imageKind(b: Buffer): 'png' | 'jpeg' | 'webp' | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/**
 * Screenshot results: sends the end-of-match screenshots to the OCR service (server to server, with the shared key),
 * then finds each rank's team and links each name to a registered player with the same engine rules as the
 * current site (owner's rule, 14 Nov 2026: exact, look-alike or clan tag only; anything else is a suggestion).
 * Nothing is saved: the admin checks the table and publishes the result in a later step.
 */
@Injectable()
export class OcrService {
  private readonly log = new Logger('OCR');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  status() {
    return { enabled: !!env().OCR_URL };
  }

  async extract(p: Principal, tournamentId: string, shots: Upload[], ip?: string) {
    if (!can(p, 'ocr.run', tournamentId)) throw new ForbiddenException('You do not have permission for this tournament');
    const { OCR_URL, OCR_API_KEY } = env();
    if (!OCR_URL) throw new ServiceUnavailableException('Screenshot reading is not set up on this server');
    if (!shots.length) throw new BadRequestException('Add the result screenshot first');
    for (const s of shots) {
      if (s.size > MAX_SHOT_BYTES) throw new PayloadTooLargeException(`${s.originalname}: screenshot must be under 10 MB`);
      if (!imageKind(s.buffer)) throw new BadRequestException(`${s.originalname}: use a PNG, JPG or WebP screenshot`);
    }
    const t = await this.prisma.tournament.findUnique({ where: { id: tournamentId }, select: { id: true } });
    if (!t) throw new NotFoundException('Tournament not found');

    const form = new FormData();
    shots.forEach((s, i) => form.append(`shot${i + 1}`, new Blob([new Uint8Array(s.buffer)], { type: `image/${imageKind(s.buffer)}` }), `shot${i + 1}`));
    let res: Response;
    try {
      res = await fetch(`${OCR_URL.replace(/\/$/, '')}/extract`, {
        method: 'POST',
        body: form,
        headers: OCR_API_KEY ? { 'X-OCR-Key': OCR_API_KEY } : {},
        signal: AbortSignal.timeout(120_000),
      });
    } catch (e) {
      this.log.error(`OCR service not reachable: ${e instanceof Error ? e.message : e}`);
      throw new BadGatewayException('The screenshot reader is not answering. Try again in a minute.');
    }
    const body = (await res.json().catch(() => ({}))) as { teams?: OcrTeam[]; seconds?: number; detail?: string };
    if (!res.ok) {
      // 400/413/422 are about the picture itself: show the reader's own words. Anything else is our problem.
      if ([400, 413, 422].includes(res.status) && typeof body.detail === 'string') throw new BadRequestException(body.detail.slice(0, 200));
      this.log.error(`OCR service answered ${res.status}`);
      throw new BadGatewayException('The screenshot reader had a problem. Try again in a minute.');
    }
    const result = this.link(body.teams ?? [], await this.roster(tournamentId));
    await this.audit.log(p, {
      action: 'ocr.extract',
      entity: 'tournament',
      entityId: tournamentId,
      summary: `Read ${shots.length} screenshot(s): ${result.teams.length} ranks, ${result.teams.filter((x) => x.team).length} teams found`,
      ip,
    });
    return { seconds: body.seconds ?? null, ...result };
  }

  /** Every team still in the tournament with its registered players. The game UID is the identity. */
  private async roster(tournamentId: string): Promise<Roster> {
    const teams = await this.prisma.team.findMany({
      where: { tournamentId, status: { in: ['PENDING', 'APPROVED', 'WAITLIST'] } },
      select: { id: true, code: true, name: true, members: { select: { slot: true, ign: true, gameUid: true }, orderBy: { slot: 'asc' } } },
      orderBy: { code: 'asc' },
    });
    return teams.map((t) => ({ id: t.id, code: t.code, name: t.name, players: t.members.map((m) => ({ uid: m.gameUid, name: m.ign, slot: m.slot })) }));
  }

  /** Pure: OCR ranks + roster → table rows. Exported through the class for tests. */
  link(blocks: OcrTeam[], roster: Roster) {
    const readsOf = (x: OcrPlayer) => [x.name, ...(x.alts ?? [])];
    const byId = new Map(roster.map((t) => [t.id, t]));
    const brief = (id?: string) => {
      const t = id ? byId.get(id) : undefined;
      return t ? { id: t.id, code: t.code, name: t.name } : null;
    };
    const found = E.assignTeams(blocks.map((b) => b.players.map(readsOf)), roster) as {
      teamId: string; linked: number; sure: boolean; second: { teamId: string; linked: number } | null;
    }[];
    const teams = blocks.map((b, i) => {
      const a = found[i];
      const t = byId.get(a.teamId);
      const tm = t ? (E.teamMatch(b.players.map(readsOf), t.players) as { pairs: ({ uid: string; how: string; linked: boolean; r: number } | null)[] }) : null;
      return {
        rank: b.rank,
        shot: b.shot ?? 1,
        partial: !!b.partial,
        team: brief(a.teamId),
        sure: !!a.sure,
        linked: a.linked,
        second: a.second ? { ...brief(a.second.teamId), linked: a.second.linked } : null,
        players: b.players.map((x, j) => {
          const pr = tm?.pairs[j];
          const reg = pr && t ? t.players.find((y) => y.uid === pr.uid) : undefined;
          const alsoIn = (E.nameMatches(readsOf(x), roster) as { teamId: string }[])
            .filter((m) => m.teamId !== a.teamId)
            .map((m) => brief(m.teamId));
          return {
            read: x.name,
            conf: x.conf,
            kills: x.kills,
            killsChecked: !!x.kills_checked,
            crop: x.crop ?? null,
            killsCrop: x.kills_crop ?? null,
            // linked = the exact registered name; suggestion = only a guess the admin must confirm
            link: pr?.linked && reg ? { slot: reg.slot, ign: reg.name, how: pr.how } : null,
            suggestion: pr && !pr.linked && pr.r >= 0.6 && reg ? { slot: reg.slot, ign: reg.name } : null,
            alsoIn,
          };
        }),
      };
    });
    const used = new Set(teams.map((x) => x.team?.id).filter(Boolean));
    return { teams, totals: { ranks: teams.length, found: used.size, players: teams.reduce((n, x) => n + x.players.length, 0) } };
  }
}
