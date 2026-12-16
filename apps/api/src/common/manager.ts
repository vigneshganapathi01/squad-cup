/** A manager's columns as the pages need them. */
export const MANAGER_SELECT = { id: true, code: true, name: true, mobile: true, gameUid: true, email: true, passwordHash: true } as const;

/** The manager as the pages show it, or null when a captain registered the team. Never holds the password hash. */
export const managerOf = (
  m: { id: string; code: string; name: string; mobile: string; gameUid: string; email: string; passwordHash: string | null } | null,
) => (m ? { id: m.id, code: m.code, name: m.name, mobile: m.mobile, uid: m.gameUid, email: m.email, hasPassword: !!m.passwordHash } : null);
