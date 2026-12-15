/**
 * The approved WhatsApp templates (and links shared from the old site) open addresses like
 * https://www.justicearena.org/#/my-team. This gives the page of the new site for them, or null.
 */
const PAGES: Record<string, string> = {
  overview: '/',
  register: '/register',
  registered: '/register',
  'my-team': '/team',
  groups: '/groups',
  schedule: '/schedule',
  match: '/schedule',
  leaderboard: '/leaderboard',
  bracket: '/bracket',
  info: '/info',
  staff: '/staff/login',
  room: '/admin',
  admin: '/admin',
};
export function oldLinkPage(hash: string): string | null {
  const key = /^#\/([a-z-]+)/.exec(hash)?.[1];
  return key && Object.hasOwn(PAGES, key) ? PAGES[key] : null;
}
