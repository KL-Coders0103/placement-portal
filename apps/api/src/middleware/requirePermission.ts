import type { Request, Response, NextFunction } from 'express';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { roleHasPermission, type Permission } from '../lib/permissions.js';

/**
 * Require a specific permission for the active membership.
 *
 * Must be mounted AFTER requireMembership.
 */
export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const membership = req.membership;
    if (!membership) {
      next(
        new AppError(
          ErrorCode.MEMBERSHIP_REQUIRED,
          'No active membership.',
          HttpStatus.FORBIDDEN,
        ),
      );
      return;
    }

    if (!roleHasPermission(membership.role, permission)) {
      next(
        new AppError(
          ErrorCode.FORBIDDEN,
          'You do not have permission to do that.',
          HttpStatus.FORBIDDEN,
        ),
      );
      return;
    }
    next();
  };
}