/** Who is calling. Staff permissions are loaded fresh on every request, so removing a role works at once. */
export type Principal = StaffPrincipal | TeamPrincipal;

export interface StaffPrincipal {
  type: 'staff';
  id: string;
  email: string;
  /** permission id -> tournament ids it applies to; '*' = every tournament */
  grants: Map<string, Set<string>>;
}

export interface TeamPrincipal {
  type: 'team';
  id: string;
  tournamentId: string;
  /** Set when the team's manager is logged in (id is then the team they have open). */
  managerId?: string;
}

export function can(p: Principal | null | undefined, permission: string, tournamentId?: string): boolean {
  if (!p || p.type !== 'staff') return false;
  const scopes = p.grants.get(permission);
  if (!scopes) return false;
  if (scopes.has('*')) return true;
  return tournamentId !== undefined && scopes.has(tournamentId);
}

/** Builds the grants map from user_roles × role_permissions rows. */
export function buildGrants(rows: Array<{ tournamentId: string | null; permissions: string[] }>) {
  const grants = new Map<string, Set<string>>();
  for (const r of rows) {
    for (const perm of r.permissions) {
      const set = grants.get(perm) ?? new Set<string>();
      set.add(r.tournamentId ?? '*');
      grants.set(perm, set);
    }
  }
  return grants;
}
