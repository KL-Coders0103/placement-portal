import type { Request, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { MembershipModel, type MembershipDocument } from '../modules/memberships/membership.model.js';

declare module 'express-serve-static-core' {
  interface Request {
    membership?: MembershipDocument;
  }
}

/**
 * Resolve the active membership from the DB.
 *
 * Priority:
 *   1. X-Active-Membership header — treated as a HINT only.
 *      If it does not belong to the authenticated user or is not active → 403.
 *   2. First active membership for the user (deterministic sort by createdAt).
 *      If the user has no active membership → 403 MEMBERSHIP_REQUIRED.
 *
 * NEVER trust the header without DB validation.
 *
 * Requires `requireAuth` to have run first (req.auth populated).
 */
export function requireMembership() {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }

      const hint = req.header('x-active-membership');
      let membership: MembershipDocument | null = null;

      if (hint) {
        if (!Types.ObjectId.isValid(hint)) {
          throw new AppError(
            ErrorCode.FORBIDDEN,
            'Invalid membership context.',
            HttpStatus.FORBIDDEN,
          );
        }
        membership = await MembershipModel.findOne({
          _id: new Types.ObjectId(hint),
          userId: new Types.ObjectId(userId),
          status: 'active',
        }).exec();
        if (!membership) {
          throw new AppError(
            ErrorCode.FORBIDDEN,
            'Membership context is invalid or inactive.',
            HttpStatus.FORBIDDEN,
          );
        }
      } else {
        membership = await MembershipModel.findOne({
          userId: new Types.ObjectId(userId),
          status: 'active',
        })
          .sort({ createdAt: 1 })
          .exec();
        if (!membership) {
          throw new AppError(
            ErrorCode.MEMBERSHIP_REQUIRED,
            'No active membership. Please select a workspace.',
            HttpStatus.FORBIDDEN,
          );
        }
      }

      req.membership = membership;
      next();
    } catch (err) {
      next(err);
    }
  };
}