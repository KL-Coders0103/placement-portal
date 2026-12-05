import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireActiveCompany } from '../../middleware/requireActiveCompany.js';
import { validateBody } from '../../middleware/validate.js';
import { inviteRecruiterSchema } from '../../modules/companies/company.schemas.js';
import {
  inviteRecruiter,
  listCompanyInvitations,
  listCompanyMembers,
  revokeCompanyMember,
} from '../../modules/companies/invitation.service.js';
import { recordAudit } from '../../lib/audit.js';

export function employerTeamRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requireActiveCompany()];

  /**
   * GET /employer/team — list active members.
   */
  router.get('/', ...guard, async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const members = await listCompanyMembers(companyId);
      res.json({
        success: true,
        data: { members },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /employer/team/invitations — list pending invitations.
   */
  router.get('/invitations', ...guard, async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const invitations = await listCompanyInvitations(companyId);
      res.json({
        success: true,
        data: { invitations },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /employer/team/invitations — invite a recruiter (owner only).
   */
  router.post(
    '/invitations',
    ...guard,
    validateBody(inviteRecruiterSchema),
    async (req, res, next) => {
      try {
        if (req.companyMembership?.role !== 'company_owner') {
          throw new AppError(
            ErrorCode.FORBIDDEN,
            'Only company owners can invite recruiters.',
            HttpStatus.FORBIDDEN,
          );
        }
        const companyId = String(req.membership?.companyId ?? '');
        const inviterUserId = req.auth?.sub;
        if (!inviterUserId) {
          throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
        }
        const result = await inviteRecruiter(companyId, inviterUserId, req.body.email);
        await recordAudit(req, {
          action: 'company.invite_recruiter',
          resourceType: 'companyInvitation',
          resourceId: result.invitationId,
          outcome: 'success',
          reason: `email=${req.body.email}`,
        });
        res.status(HttpStatus.CREATED).json({
          success: true,
          data: {
            invitationId: result.invitationId,
            expiresAt: result.expiresAt,
            // In production, token is emailed. For dev, we return it for testing.
            token: result.token,
          },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  /**
   * DELETE /employer/team/:membershipId — revoke a member (owner only).
   */
  router.delete('/:membershipId', ...guard, async (req, res, next) => {
    try {
      if (req.companyMembership?.role !== 'company_owner') {
        throw new AppError(
          ErrorCode.FORBIDDEN,
          'Only company owners can remove members.',
          HttpStatus.FORBIDDEN,
        );
      }
      const companyId = String(req.membership?.companyId ?? '');
      const actingUserId = req.auth?.sub;
      if (!actingUserId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const membershipId = req.params.membershipId;
      if (typeof membershipId !== 'string' || !Types.ObjectId.isValid(membershipId)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid membership id.', HttpStatus.BAD_REQUEST);
      }
      await revokeCompanyMember(companyId, membershipId, actingUserId);
      await recordAudit(req, {
        action: 'company.remove_member',
        resourceType: 'companyMembership',
        resourceId: membershipId,
        outcome: 'success',
      });
      res.status(HttpStatus.NO_CONTENT).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}