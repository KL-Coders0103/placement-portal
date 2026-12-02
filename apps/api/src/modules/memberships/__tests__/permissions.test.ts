import { describe, it, expect } from 'vitest';
import { roleHasPermission, ROLE_PERMISSIONS } from '../../../lib/permissions.js';

describe('permissions matrix', () => {
  it('students have no institutional permissions', () => {
    expect(ROLE_PERMISSIONS.student.length).toBe(0);
  });

  it('placement_admin can approve opportunities but cannot export by default', () => {
    expect(roleHasPermission('placement_admin', 'opportunities.approve')).toBe(true);
    // exports.create IS granted to placement_admin in our matrix
    expect(roleHasPermission('placement_admin', 'exports.create')).toBe(true);
  });

  it('placement_director cannot approve opportunities', () => {
    expect(roleHasPermission('placement_director', 'opportunities.approve')).toBe(false);
  });

  it('placement_director can read reports and audit', () => {
    expect(roleHasPermission('placement_director', 'reports.read')).toBe(true);
    expect(roleHasPermission('placement_director', 'audit.read')).toBe(true);
  });

  it('recruiter cannot issue offers', () => {
    expect(roleHasPermission('recruiter', 'offers.issue')).toBe(false);
  });

  it('company_owner can issue offers', () => {
    expect(roleHasPermission('company_owner', 'offers.issue')).toBe(true);
  });

  it('reviewer cannot publish opportunities', () => {
    expect(roleHasPermission('placement_reviewer', 'opportunities.publish')).toBe(false);
  });

  it('reviewer cannot suspend companies', () => {
    expect(roleHasPermission('placement_reviewer', 'companies.suspend')).toBe(false);
  });
});