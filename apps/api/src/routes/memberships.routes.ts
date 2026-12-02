import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { MembershipModel } from '../modules/memberships/membership.model.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireMembership } from '../middleware/requireMembership.js';
import { requirePermission } from '../middleware/requirePermission.js';
import { recordAudit } from '../lib/audit.js';
import { ROLE_PERMISSIONS } from '../lib/permissions.js';

// Register referenced models so populate() can resolve them.
import '../modules/institutions/institution.model.js';
import '../modules/companies/company.model.js';

export function membershipsRouter(): Router {
  const router = Router();

  /**
   * List the current user's active memberships.
   */
  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId)
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);

      const memberships = await MembershipModel.find({
        userId: new Types.ObjectId(userId),
        status: 'active',
      })
        .populate('institutionId', 'name slug')
        .populate('companyId', 'name')
        .lean()
        .exec();

      const data = memberships.map((m) => ({
        id: String(m._id),
        scope: m.scope,
        role: m.role,
        institution: m.institutionId
          ? {
              id: String((m.institutionId as unknown as { _id: unknown })._id),
              name: (m.institutionId as unknown as { name: string }).name,
            }
          : null,
        company: m.companyId
          ? {
              id: String((m.companyId as unknown as { _id: unknown })._id),
              name: (m.companyId as unknown as { name: string }).name,
            }
          : null,
        permissions: ROLE_PERMISSIONS[m.role],
      }));

      res.status(HttpStatus.OK).json({
        success: true,
        data: { memberships: data },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * Return the active membership as resolved by requireMembership().
   *
   * Demonstrates the full middleware chain:
   *   requireAuth        → ensure caller is logged in
   *   requireMembership  → resolve active membership from DB
   *                        (X-Active-Membership is a hint only; invalid /
   *                        cross-user / inactive ids are rejected)
   *   requirePermission  → ensure the role has `applications.read`
   */
  router.get(
    '/active',
    requireAuth,
    requireMembership(),
    requirePermission('applications.read'),
    (req, res, next) => {
      try {
        const m = req.membership;
        if (!m) {
          throw new AppError(ErrorCode.MEMBERSHIP_REQUIRED, 'No active membership.', HttpStatus.FORBIDDEN);
        }
        res.status(HttpStatus.OK).json({
          success: true,
          data: {
            membershipId: String(m._id),
            role: m.role,
            scope: m.scope,
            institutionId: m.institutionId ? String(m.institutionId) : null,
            companyId: m.companyId ? String(m.companyId) : null,
            permissions: ROLE_PERMISSIONS[m.role],
          },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  /**
   * Probe endpoint — requires `audit.read`.
   * Only placement_admin and placement_director have this in the matrix.
   * Recruiters and students must get 403.
   */
  router.get(
    '/audit-probe',
    requireAuth,
    requireMembership(),
    requirePermission('audit.read'),
    (req, res) => {
      res.status(HttpStatus.OK).json({
        success: true,
        data: { ok: true },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    },
  );

  /**
   * Activate a membership — validates ownership, then returns a fresh
   * access context. The client should store this in memory and send
   * `X-Active-Membership` on every subsequent request.
   *
   * The access token itself does NOT change — memberships are resolved
   * from the DB on every request.
   */
  router.post('/:membershipId/activate', requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId)
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);

      const { membershipId } = req.params;
      if (typeof membershipId !== 'string' || !Types.ObjectId.isValid(membershipId)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid membership id.', HttpStatus.BAD_REQUEST);
      }

      const membership = await MembershipModel.findOne({
        _id: new Types.ObjectId(membershipId),
        userId: new Types.ObjectId(userId),
        status: 'active',
      })
        .lean()
        .exec();

      if (!membership) {
        await recordAudit(req, {
          action: 'membership.activate',
          resourceType: 'membership',
          resourceId: membershipId,
          outcome: 'failure',
          reason: 'not_found_or_inactive',
        });
        throw new AppError(
          ErrorCode.FORBIDDEN,
          'Membership context is invalid or inactive.',
          HttpStatus.FORBIDDEN,
        );
      }

      await recordAudit(req, {
        action: 'membership.activate',
        resourceType: 'membership',
        resourceId: membershipId,
        outcome: 'success',
      });

      res.status(HttpStatus.OK).json({
        success: true,
        data: {
          membershipId: String(membership._id),
          role: membership.role,
          scope: membership.scope,
          permissions: ROLE_PERMISSIONS[membership.role],
        },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}