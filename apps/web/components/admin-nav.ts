import type { AdminCounts } from './admin-dashboard';

export type AdminView =
  | 'dashboard'
  | 'teams'
  | 'wildcards'
  | 'stages'
  | 'room'
  | 'results'
  | 'ocr'
  | 'whatsapp'
  | 'complaints'
  | 'ads'
  | 'settings'
  | 'admins'
  | 'banner'
  | 'log';

type Item = [view: AdminView, label: string, icon: string, count?: (n: AdminCounts) => number];
/** Sections only for staff with this permission (the super admin). The server checks it too. */
export const VIEW_NEEDS: Partial<Record<AdminView, string>> = { ads: 'announcement.publish', admins: 'staff.manage', banner: 'staff.manage' };
/** Admin sidebar, in the demo's three parts. The number is what waits for a person. */
export const ADMIN_NAV: Array<[title: string, items: Item[]]> = [
  [
    'Manage',
    [
      ['dashboard', 'Dashboard', 'admin'],
      ['teams', 'Teams', 'admin/teams', (n) => n.pending + n.subs],
      ['wildcards', 'Wild Cards', 'admin/wildcards'],
      ['stages', 'Stages & groups', 'admin/stages'],
    ],
  ],
  [
    'Match day',
    [
      ['room', 'Room panel', 'room'],
      ['results', 'Results', 'admin/results', (n) => n.results],
      ['ocr', 'Upload screenshots', 'admin/ocr'],
      ['whatsapp', 'WhatsApp', 'admin/whatsapp', (n) => n.waQueued],
      ['complaints', 'Complaints', 'admin/complaints', (n) => n.complaints],
    ],
  ],
  [
    'System',
    [
      ['ads', 'Ads & sponsors', 'admin/ads'],
      ['admins', 'Admins', 'admin/admins'],
      ['banner', 'Dashboard banner', 'admin/banner'],
      ['settings', 'Settings', 'admin/settings'],
      ['log', 'Activity log', 'admin/log'],
    ],
  ],
];
