import type { Request, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { StudentProfileModel, type StudentProfileDocument } from '../modules/students/student-profile.model.js';
import type { HydratedDocument } from 'mongoose';

declare module 'express-serve-static-core' {
  interface Request {
    studentProfile?: HydratedDocument<StudentProfileDocument>;
  }
}

/**
 * Ensures a student profile exists for the authenticated user + active membership.
 * Rejects if the membership is not a student membership.
 */
export function requireOwnStudentProfile() {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.auth?.sub;
      const membership = req.membership;
      if (!userId || !membership) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      if (membership.scope !== 'institution' || membership.role !== 'student') {
        throw new AppError(
          ErrorCode.FORBIDDEN,
          'This endpoint is available to students only.',
          HttpStatus.FORBIDDEN,
        );
      }

      const profile = await StudentProfileModel.findOne({
        userId: new Types.ObjectId(userId),
        institutionId: membership.institutionId!,
      }).exec();

      if (!profile) {
        throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Profile not found.', HttpStatus.NOT_FOUND);
      }
      req.studentProfile = profile;
      next();
    } catch (err) {
      next(err);
    }
  };
}