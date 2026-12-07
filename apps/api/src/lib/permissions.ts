import type { MembershipRole } from '../modules/memberships/membership.model.js';

/**
 * Permission matrix — extracted from SECURITY_GUIDELINES.md §13.
 *
 * Permission naming: `resource.action`.
 * Every protected route declares ONE permission it needs.
 *
 * This matrix is intentionally conservative — Phase 03/05 extend it as
 * features land. Adding a permission is cheap; forgetting one is a security bug.
 */
export type Permission =
  // Students
  | 'students.read'
  | 'students.invite'
  | 'students.verify'
  | 'students.update_verified'
  // Companies
  | 'companies.read'
  | 'companies.review'
  | 'companies.approve'
  | 'companies.suspend'
  // Opportunities
  | 'opportunities.create'
  | 'opportunities.submit'
  | 'opportunities.approve'
  | 'opportunities.publish'
  | 'opportunities.close'
  // Applications
  | 'applications.read'
  | 'applications.assign'
  | 'applications.transition'
  | 'applications.add_internal_note'
  // Interviews
  | 'interviews.manage'
  // Offers
  | 'offers.issue'
  | 'offers.revoke'
  // Reports / audit
  | 'reports.read'
  | 'exports.create'
  | 'audit.read'
  | 'placements.read'
  // Institution settings
  | 'institution.settings.manage'
  // Platform
  | 'platform.tenants.manage';

/**
 * Role → Permission[].
 *
 * A role with NO entry has NO permissions (deny by default).
 */
export const ROLE_PERMISSIONS: Record<MembershipRole, readonly Permission[]> = {
  student: [
    // Own profile is accessible via /student/* which checks ownership,
    // not permissions. Students have no institutional permissions.
  ],

  placement_reviewer: [
    'students.read',
    'applications.read',
    'applications.add_internal_note',
    'interviews.manage',
    'reports.read',
  ],

  placement_admin: [
    'students.read',
    'students.invite',
    'students.verify',
    'students.update_verified',
    'companies.read',
    'companies.review',
    'companies.approve',
    'companies.suspend',
    'opportunities.approve',
    'opportunities.publish',
    'opportunities.close',
    'applications.read',
    'applications.assign',
    'applications.transition',
    'applications.add_internal_note',
    'interviews.manage',
    'offers.issue',
    'offers.revoke',
    'reports.read',
    'exports.create',
    'audit.read',
    'institution.settings.manage',
    'placements.read'
  ],

  placement_director: [
    'students.read',
    'companies.read',
    'applications.read',
    'reports.read',
    'audit.read',
    'placements.read'
  ],

  company_owner: [
    'opportunities.create',
    'opportunities.submit',
    'applications.read',
    'interviews.manage',
    'offers.issue',
  ],

  recruiter: [
    'opportunities.create',
    'opportunities.submit',
    'applications.read',
    'interviews.manage',
  ],
};

export function roleHasPermission(role: MembershipRole, permission: Permission): boolean {
  const allowed = ROLE_PERMISSIONS[role];
  return allowed.includes(permission);
}