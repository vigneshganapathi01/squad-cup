/** Every permission the app checks. The seed inserts these and the default roles. */
export const PERMISSIONS = {
  'tournament.manage': 'Create and edit tournaments, open/close registration',
  'staff.manage': 'Add staff and change their roles',
  'registration.view': 'See registered teams with contact details',
  'registration.approve': 'Approve, reject, withdraw and promote teams',
  'wildcard.manage': 'Create, send and revoke Wild Card invites',
  'match.room.manage': 'Set room ID/password and run check-in',
  'result.submit': 'Enter or upload match results',
  'result.approve': 'Approve match results (changes standings)',
  'ocr.run': 'Run screenshot reading (OCR)',
  'complaint.answer': 'Answer team complaints',
  'announcement.publish': 'Publish announcements and ads',
  'audit.view': 'Read the activity log',
} as const;

export type PermissionId = keyof typeof PERMISSIONS;

/** Default roles (owner can add custom roles later). Ads & sponsors and the Admins section are for the super admin only. Note: room creators cannot approve results (fixes S-01). */
export const DEFAULT_ROLES: Record<string, { name: string; permissions: PermissionId[] }> = {
  super_admin: { name: 'Super admin', permissions: Object.keys(PERMISSIONS) as PermissionId[] },
  tournament_admin: {
    name: 'Tournament admin',
    permissions: [
      'tournament.manage',
      'registration.view',
      'registration.approve',
      'wildcard.manage',
      'match.room.manage',
      'result.submit',
      'result.approve',
      'ocr.run',
      'complaint.answer',
      'audit.view',
    ],
  },
  result_reviewer: { name: 'Result reviewer', permissions: ['result.submit', 'result.approve', 'ocr.run', 'complaint.answer'] },
  room_creator: { name: 'Room creator', permissions: ['match.room.manage', 'result.submit'] },
};
