import { randomInt } from 'node:crypto';
import { z } from 'zod';

export const ADMIN_PREFIX = 'AD';

const fields = {
  name: z.string().trim().min(2, 'Write the person\'s name').max(80),
  email: z.string().trim().toLowerCase().email('Write a correct email address').max(191),
  mobile: z.string().trim().regex(/^[6-9]\d{9}$/, 'Mobile must be 10 digits starting 6–9'),
};
export const adminInput = z.object(fields).strict();
export const adminChange = z.object({ ...fields, isActive: z.boolean() }).partial().strict();
export type AdminInput = z.infer<typeof adminInput>;
export type AdminChange = z.infer<typeof adminChange>;

/** The next Admin ID: one above the highest. */
export function adminCode(codes: Array<string | null>): string {
  return `${ADMIN_PREFIX}-${String(Math.max(0, ...codes.map((c) => Number(c?.split('-')[1]) || 0)) + 1).padStart(4, '0')}`;
}

/** Without look-alikes (0/O, 1/l/I), so it can be typed from the email. 14 characters, about 80 random bits. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
export function tempPassword(length = 14): string {
  return Array.from({ length }, () => LETTERS[randomInt(LETTERS.length)]).join('');
}
