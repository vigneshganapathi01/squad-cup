import { z } from 'zod';
import { imageKind } from '../ocr/ocr.service';
import type { Tx } from '../prisma/prisma.service';
import { registrationSchema } from './registration-rules';

/** The website shrinks a logo to 256 pixels and under 100 KB before sending it inside the JSON body (200 KB limit). */
export const MAX_LOGO_BYTES = 110 * 1024;

/** A team logo as base64 text. The real file type is read from its first bytes. */
export const logoSchema = z
  .string('Add your team logo')
  .min(1, 'Add your team logo')
  .max(Math.ceil(MAX_LOGO_BYTES / 3) * 4, 'The team logo is too big')
  .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'The team logo could not be read')
  .transform((s) => Buffer.from(s, 'base64'))
  .refine((b) => imageKind(b) !== null, 'The team logo must be a PNG, JPG or WEBP image');

/** The public forms (registration and Wild Card invite) need a logo. CSV import and squad edits do not. */
export const registrationWithLogoSchema = registrationSchema.extend({ logo: logoSchema });
export type RegistrationWithLogo = z.infer<typeof registrationWithLogoSchema>;

/** Saves the logo with the other uploads and returns its id, kept in teams.logo_key. */
export async function saveTeamLogo(tx: Tx, tournamentId: string, logo: Buffer): Promise<string> {
  const m = await tx.media.create({
    data: { tournamentId, mime: `image/${imageKind(logo)}`, size: logo.length, data: new Uint8Array(logo), isPublic: true },
    select: { id: true },
  });
  return m.id;
}
