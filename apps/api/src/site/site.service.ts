import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { can, type Principal } from '../auth/principal';
import { imageKind, type Upload } from '../ocr/ocr.service';
import { mediaPath } from '../common/media-path';
import { PrismaService } from '../prisma/prisma.service';

/** Uploads are kept in the database (arena.media), so the sizes are small on purpose. */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_BYTES = 120 * 1024 * 1024;
/** Result screenshots have their own room, so they never use up the space for ads. */
const MAX_SHOT_BYTES = 200 * 1024 * 1024;
export const MAX_ADS = 6;
export const MAX_SPONSORS = 6;

/** Files no ad, sponsor, logo or banner uses: only these may be deleted. */
const UNUSED = { ads: { none: {} }, sponsors: { none: {} }, logoOf: { none: {} }, bannerOf: { none: {} }, bannerUser: { none: {} } };

const MB = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;

/** The real file type, from its first bytes (never the name or the browser's label). */
export function mediaMime(b: Buffer): string | null {
  const img = imageKind(b);
  if (img) return `image/${img}`;
  if (b.length >= 12 && b.toString('latin1', 4, 8) === 'ftyp') return 'video/mp4';
  if (b.length >= 4 && b.readUInt32BE(0) === 0x1a45dfa3) return 'video/webm';
  return null;
}

/** "bytes=0-99" → [0, 99]. Null = send the whole file; 'bad' = outside the file. Safari plays videos only with ranges. */
export function byteRange(header: string | undefined, size: number): [number, number] | null | 'bad' {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start >= size || start > end ? 'bad' : [start, end];
}

export { mediaPath };

/** Admin → Ads & sponsors, and the files they use (demo site viewAds, sponsorsCard, tournament logo). */
@Injectable()
export class SiteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private need(p: Principal, tournamentId: string) {
    if (!can(p, 'announcement.publish', tournamentId)) throw new ForbiddenException('You do not have permission for this');
  }

  // ---------------------------------------------------------------- files
  async store(tournamentId: string, file: Upload | undefined, isPublic: boolean, imagesOnly = false, matchId: string | null = null) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a file first');
    const mime = mediaMime(file.buffer);
    if (!mime || (imagesOnly && !mime.startsWith('image/')))
      throw new BadRequestException(imagesOnly ? 'Use a PNG, JPG or WEBP image.' : 'Use a PNG, JPG or WEBP image, or an MP4 or WEBM video.');
    const max = mime.startsWith('image/') ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
    if (file.buffer.length > max) throw new BadRequestException(`That file is too big. Use one under ${MB(max)}.`);
    const used = await this.prisma.media.aggregate({ where: { tournamentId, matchId: matchId ? { not: null } : null }, _sum: { size: true } });
    if ((used._sum.size ?? 0) + file.buffer.length > (matchId ? MAX_SHOT_BYTES : MAX_TOTAL_BYTES))
      throw new BadRequestException(matchId ? 'The space for result screenshots is full. Publish without one, or delete old ones.' : 'The storage for this tournament is full. Delete some ads first.');
    return this.prisma.media.create({
      data: { tournamentId, mime, size: file.buffer.length, data: new Uint8Array(file.buffer), isPublic, matchId },
      select: { id: true, mime: true },
    });
  }

  /** Used by Ads & sponsors (super admin) and by Settings → Tournament logo (every admin, images only). */
  async upload(p: Principal, tournamentId: string, file: Upload | undefined) {
    if (!can(p, 'tournament.manage', tournamentId)) throw new ForbiddenException('You do not have permission for this');
    // Files nobody used within a day (the form was closed before saving) are removed.
    const logos = await this.prisma.team.findMany({ where: { tournamentId, logoKey: { not: null } }, select: { logoKey: true } });
    await this.prisma.media.deleteMany({
      where: { id: { notIn: logos.map((x) => x.logoKey!) }, tournamentId, isPublic: true, createdAt: { lt: new Date(Date.now() - 86_400_000) }, ...UNUSED },
    });
    const m = await this.store(tournamentId, file, true, !can(p, 'announcement.publish', tournamentId));
    return { id: m.id, kind: m.mime.startsWith('video/') ? 'video' : 'image', url: mediaPath(m.id) };
  }

  async publicFile(id: string) {
    const m = await this.prisma.media.findFirst({ where: { id, isPublic: true }, select: { mime: true, data: true } });
    if (!m) throw new NotFoundException('File not found');
    return { mime: m.mime, data: Buffer.from(m.data) };
  }

  /** The file must be a public upload of the same tournament. */
  private async own(tournamentId: string, mediaId: string, imagesOnly: boolean) {
    const m = await this.prisma.media.findFirst({ where: { id: mediaId, tournamentId, isPublic: true }, select: { id: true, mime: true } });
    if (!m || (imagesOnly && !m.mime.startsWith('image/'))) throw new BadRequestException('Upload the file again');
    return m;
  }

  private async drop(mediaId: string | null) {
    if (mediaId) await this.prisma.media.deleteMany({ where: { id: mediaId, ...UNUSED } });
  }

  // ---------------------------------------------------------------- tournament logo
  async setLogo(p: Principal, tournamentId: string, mediaId: string | null) {
    if (!can(p, 'tournament.manage', tournamentId)) throw new ForbiddenException('You do not have permission for this');
    const t = await this.prisma.tournament.findUnique({ where: { id: tournamentId }, select: { logoId: true, name: true } });
    if (!t) throw new NotFoundException('Tournament not found');
    if (mediaId) await this.own(tournamentId, mediaId, true);
    await this.prisma.tournament.update({ where: { id: tournamentId }, data: { logoId: mediaId } });
    if (t.logoId !== mediaId) await this.drop(t.logoId);
    await this.audit.log(p, { action: mediaId ? 'logo.updated' : 'logo.removed', entity: 'tournament', entityId: tournamentId, summary: t.name });
    return { logoUrl: mediaPath(mediaId) };
  }

  // ---------------------------------------------------------------- dashboard banners (super admin only)
  async banners(p: Principal, tournamentId: string) {
    if (!can(p, 'staff.manage')) throw new ForbiddenException('Only the super admin can do this');
    const t = await this.prisma.tournament.findUnique({ where: { id: tournamentId }, select: { bannerId: true } });
    if (!t) throw new NotFoundException('Tournament not found');
    const users = await this.prisma.user.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true, code: true, name: true, email: true, bannerId: true, roles: { select: { roleId: true } } },
    });
    return {
      everyone: mediaPath(t.bannerId),
      people: users.map(({ roles, bannerId, ...u }) => ({ ...u, isSuper: roles.some((r) => r.roleId === 'super_admin'), bannerUrl: mediaPath(bannerId) })),
    };
  }

  /** userId null = the banner for everyone; mediaId null = take the banner away. */
  async setBanner(p: Principal, tournamentId: string, userId: string | null, mediaId: string | null) {
    const before = await this.banners(p, tournamentId);
    const who = userId ? before.people.find((x) => x.id === userId) : null;
    if (userId && !who) throw new NotFoundException('Admin not found');
    if (mediaId) await this.own(tournamentId, mediaId, true);
    let old: string | null;
    if (userId) {
      old = (await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { bannerId: true } })).bannerId;
      await this.prisma.user.update({ where: { id: userId }, data: { bannerId: mediaId } });
    } else {
      old = (await this.prisma.tournament.findUniqueOrThrow({ where: { id: tournamentId }, select: { bannerId: true } })).bannerId;
      await this.prisma.tournament.update({ where: { id: tournamentId }, data: { bannerId: mediaId } });
    }
    if (old !== mediaId) await this.drop(old);
    await this.audit.log(p, {
      action: mediaId ? 'banner.updated' : 'banner.removed',
      entity: userId ? 'user' : 'tournament',
      entityId: userId ?? tournamentId,
      summary: who ? `${who.code ?? ''} ${who.name}`.trim() : 'All admins',
    });
    return this.banners(p, tournamentId);
  }

  // ---------------------------------------------------------------- ads
  async ads(p: Principal, tournamentId: string) {
    this.need(p, tournamentId);
    const rows = await this.prisma.ad.findMany({ where: { tournamentId }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
    return rows.map((a) => ({
      id: a.id,
      sponsor: a.sponsor,
      message: a.message,
      mediaUrl: mediaPath(a.mediaId) ?? a.mediaKey,
      mediaType: a.mediaType,
      linkUrl: a.linkUrl,
      isActive: a.isActive,
    }));
  }

  async addAd(
    p: Principal,
    tournamentId: string,
    a: { sponsor?: string; message?: string; mediaId?: string; mediaUrl?: string; mediaType?: 'image' | 'video'; linkUrl?: string; isActive: boolean },
  ) {
    this.need(p, tournamentId);
    const n = await this.prisma.ad.aggregate({ where: { tournamentId }, _count: true, _max: { sortOrder: true } });
    if (n._count >= MAX_ADS) throw new BadRequestException(`${MAX_ADS} ads is the limit. Delete one first.`);
    const file = a.mediaId ? await this.own(tournamentId, a.mediaId, false) : null;
    const ad = await this.prisma.ad.create({
      data: {
        tournamentId,
        sponsor: a.sponsor ?? null,
        message: a.message ?? null,
        mediaId: file?.id ?? null,
        mediaKey: file ? null : (a.mediaUrl ?? null),
        mediaType: file ? (file.mime.startsWith('video/') ? 'video' : 'image') : a.mediaUrl ? (a.mediaType ?? 'image') : null,
        linkUrl: a.linkUrl ?? null,
        isActive: a.isActive,
        sortOrder: (n._max.sortOrder ?? 0) + 1,
      },
    });
    await this.audit.log(p, { action: 'ad.created', entity: 'ad', entityId: ad.id, summary: a.message ?? a.sponsor ?? '' });
    return this.ads(p, tournamentId);
  }

  async changeAd(p: Principal, id: string, c: { isActive?: boolean; move?: number } | 'delete') {
    const ad = await this.prisma.ad.findUnique({ where: { id } });
    if (!ad?.tournamentId) throw new NotFoundException('Ad not found');
    this.need(p, ad.tournamentId);
    if (c === 'delete') {
      await this.prisma.ad.delete({ where: { id } });
      await this.drop(ad.mediaId);
    } else {
      if (c.isActive !== undefined) await this.prisma.ad.update({ where: { id }, data: { isActive: c.isActive } });
      if (c.move) {
        const ids = (await this.ads(p, ad.tournamentId)).map((x) => x.id);
        await this.prisma.$transaction(moved(ids, id, c.move).map((x, i) => this.prisma.ad.update({ where: { id: x }, data: { sortOrder: i + 1 } })));
      }
    }
    await this.audit.log(p, { action: c === 'delete' ? 'ad.deleted' : 'ad.updated', entity: 'ad', entityId: id, summary: ad.message ?? ad.sponsor ?? '' });
    return this.ads(p, ad.tournamentId);
  }

  async publicAds(slug: string) {
    const t = await this.prisma.tournament.findUnique({ where: { slug }, select: { id: true, status: true } });
    if (!t || t.status === 'DRAFT') throw new NotFoundException('Tournament not found');
    const now = new Date();
    const ads = await this.prisma.ad.findMany({
      where: {
        tournamentId: t.id,
        isActive: true,
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      take: MAX_ADS,
    });
    return ads.map((a) => ({
      id: a.id,
      sponsor: a.sponsor,
      message: a.message,
      mediaUrl: mediaPath(a.mediaId) ?? a.mediaKey,
      mediaType: a.mediaType,
      linkUrl: a.linkUrl,
    }));
  }

  // ---------------------------------------------------------------- sponsors
  async sponsors(p: Principal, tournamentId: string) {
    this.need(p, tournamentId);
    const rows = await this.prisma.sponsor.findMany({ where: { tournamentId }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
    return rows.map((s) => ({ id: s.id, name: s.name, logoUrl: mediaPath(s.logoId), linkUrl: s.linkUrl, isActive: s.isActive }));
  }

  async addSponsor(p: Principal, tournamentId: string, s: { name: string; logoId: string; linkUrl?: string; isActive: boolean }) {
    this.need(p, tournamentId);
    const n = await this.prisma.sponsor.aggregate({ where: { tournamentId }, _count: true, _max: { sortOrder: true } });
    if (n._count >= MAX_SPONSORS) throw new BadRequestException(`${MAX_SPONSORS} sponsors is the limit. Delete one first.`);
    await this.own(tournamentId, s.logoId, true);
    const row = await this.prisma.sponsor.create({
      data: { tournamentId, name: s.name, logoId: s.logoId, linkUrl: s.linkUrl ?? null, isActive: s.isActive, sortOrder: (n._max.sortOrder ?? 0) + 1 },
    });
    await this.audit.log(p, { action: 'sponsor.created', entity: 'sponsor', entityId: row.id, summary: s.name });
    return this.sponsors(p, tournamentId);
  }

  async changeSponsor(p: Principal, id: string, c: { isActive?: boolean; move?: number } | 'delete') {
    const s = await this.prisma.sponsor.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Sponsor not found');
    this.need(p, s.tournamentId);
    if (c === 'delete') {
      await this.prisma.sponsor.delete({ where: { id } });
      await this.drop(s.logoId);
    } else {
      if (c.isActive !== undefined) await this.prisma.sponsor.update({ where: { id }, data: { isActive: c.isActive } });
      if (c.move) {
        const ids = (await this.sponsors(p, s.tournamentId)).map((x) => x.id);
        await this.prisma.$transaction(moved(ids, id, c.move).map((x, i) => this.prisma.sponsor.update({ where: { id: x }, data: { sortOrder: i + 1 } })));
      }
    }
    await this.audit.log(p, { action: c === 'delete' ? 'sponsor.deleted' : 'sponsor.updated', entity: 'sponsor', entityId: id, summary: s.name });
    return this.sponsors(p, s.tournamentId);
  }
}

/** The list with one id moved up (-1) or down (1). */
export function moved(ids: string[], id: string, by: number): string[] {
  const out = ids.filter((x) => x !== id);
  out.splice(Math.max(0, Math.min(out.length, ids.indexOf(id) + Math.sign(by))), 0, id);
  return out;
}
