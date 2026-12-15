// Pure registration rules (no database). Unit-tested in test/registration-rules.spec.ts.
import * as E from '@justice/engine';
import { z } from 'zod';

export type Status = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WAITLIST' | 'WITHDRAWN';
export type Entry = 'SLOT' | 'WILDCARD';
export type Action = 'APPROVE' | 'REJECT' | 'WITHDRAW' | 'PROMOTE' | 'RESTORE';

const MOBILE = /^[6-9]\d{9}$/;
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

const player = z.object({
  ign: z.string().trim().min(1, 'In Game Name is required').max(20, 'In Game Name is too long (max 20 characters)'),
  uid: z.string().trim(),
  mobile: z.string().trim().regex(MOBILE, 'Mobile must be 10 digits starting 6–9'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(191)
    .regex(EMAIL, 'Email is not valid')
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export const registrationSchema = z.object({
  name: z.string().trim().min(1, 'Team name is required').max(30, 'Team name is too long (max 30 characters)'),
  players: z.array(player).length(4, '4 players are required'),
  sub: z
    .object({ ign: z.string().optional(), uid: z.string().optional(), mobile: z.string().optional(), email: z.string().optional() })
    .optional(),
  /** The captain agreed to get match updates on WhatsApp. */
  waOptIn: z.boolean().optional(),
  /** The captain wants to hear on WhatsApp when the next tournament opens. */
  newsOptIn: z.boolean().optional(),
});
export type RegistrationInput = z.infer<typeof registrationSchema>;

export interface CleanPlayer {
  slot: number;
  isCaptain: boolean;
  isSub: boolean;
  ign: string;
  uid: string;
  mobile: string;
  email?: string;
}

/**
 * Turns the form into the roster and runs the shared engine checks (same rules as today's site).
 * `uidPattern` comes from the game (Free Fire: 8–12 digits). Returns the roster or a list of problems.
 */
export function buildRoster(
  input: RegistrationInput,
  others: { players: E.ExistingPlayer[]; teamNames: string[] },
  uidPattern: RegExp,
): { ok: true; roster: CleanPlayer[] } | { ok: false; errors: string[] } {
  const errors: string[] = []; // the engine also requires the captain's (Player 1) email

  const subRaw = input.sub;
  const hasSub = !!subRaw && !E.isBlankPlayer({ name: subRaw.ign, uid: subRaw.uid, mobile: subRaw.mobile, email: subRaw.email });
  const sub = hasSub ? player.safeParse(subRaw) : null;
  if (sub && !sub.success) sub.error.issues.forEach((i) => errors.push(`Substitute: ${i.message}`));

  const all = [...input.players, ...(sub?.success ? [sub.data] : [])];
  all.forEach((p, i) => {
    if (!uidPattern.test(p.uid)) errors.push(`${i < 4 ? 'Player ' + (i + 1) : 'Substitute'}: game UID is not valid`);
  });

  // Shared engine rules: duplicates inside the team and against every other active team.
  const engineErrors = E.validateTeam(
    {
      name: input.name,
      players: input.players.map((p) => ({ name: p.ign, uid: p.uid, mobile: p.mobile, email: p.email })),
      subs: sub?.success ? [{ name: sub.data.ign, uid: sub.data.uid, mobile: sub.data.mobile, email: sub.data.email }] : [],
    },
    others.players,
    others.teamNames,
  ).filter((m) => !/Free Fire UID must be/.test(m)); // UID format is checked per game above
  errors.push(...engineErrors);

  if (errors.length) return { ok: false, errors: [...new Set(errors)] };
  return {
    ok: true,
    roster: all.map((p, i) => ({
      slot: i + 1,
      isCaptain: i === 0,
      isSub: i >= 4,
      ign: p.ign.trim(),
      uid: p.uid.trim(),
      mobile: p.mobile,
      email: p.email,
    })),
  };
}

export function teamCode(prefix: string, n: number): string {
  return `${prefix.toUpperCase()}-${String(n).padStart(4, '0')}`;
}

/** Lowest free slot number from 1..capacity, or null when all are taken. */
export function firstFreeSlot(used: Iterable<number>, capacity: number): number | null {
  const taken = new Set(used);
  for (let n = 1; n <= capacity; n++) if (!taken.has(n)) return n;
  return null;
}

export function isActive(status: Status) {
  return status !== 'REJECTED' && status !== 'WITHDRAWN';
}

/** A SLOT entry holds a slot only while PENDING or APPROVED. */
export function holdsSlot(status: Status, entry: Entry) {
  return entry === 'SLOT' && (status === 'PENDING' || status === 'APPROVED');
}

/**
 * What an admin action does. `needsSlot` = the team must be given a free slot first;
 * `needsWildcardPlace` = a Wild Card place must be free.
 */
export function decide(
  current: { status: Status; entry: Entry },
  action: Action,
): { ok: true; next: Status; needsSlot: boolean; needsWildcardPlace: boolean } | { ok: false; error: string } {
  const { status, entry } = current;
  const fail = (error: string) => ({ ok: false as const, error });
  const go = (next: Status, needsSlot = false, needsWildcardPlace = false) => ({ ok: true as const, next, needsSlot, needsWildcardPlace });
  switch (action) {
    case 'APPROVE':
      if (status === 'PENDING') return go('APPROVED');
      if (status === 'WAITLIST') return go('APPROVED', true);
      return fail(`A ${status.toLowerCase()} team cannot be approved`);
    case 'PROMOTE':
      if (status === 'WAITLIST') return go('PENDING', true);
      return fail('Only waitlisted teams can be promoted');
    case 'REJECT':
      if (status === 'PENDING' || status === 'WAITLIST' || status === 'APPROVED') return go('REJECTED');
      return fail(`A ${status.toLowerCase()} team cannot be rejected`);
    case 'WITHDRAW':
      if (isActive(status)) return go('WITHDRAWN');
      return fail('This team is already out');
    case 'RESTORE':
      if (status === 'REJECTED' || status === 'WITHDRAWN') return entry === 'SLOT' ? go('PENDING', true) : go('PENDING', false, true);
      return fail('Only rejected or withdrawn teams can be restored');
  }
}
