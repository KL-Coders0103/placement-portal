import { Router } from 'express';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { registerCompany } from '../../modules/companies/company.service.js';
import { registerCompanySchema } from '../../modules/companies/company.schemas.js';
import { validateBody } from '../../middleware/validate.js';
import { z } from 'zod';

const registerSchema = registerCompanySchema.extend({
  password: z
    .string()
    .min(12, 'Password must be at least 12 characters')
    .max(128)
    .regex(/[a-zA-Z]/, 'Password must contain a letter')
    .regex(/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/, 'Password must contain a number or symbol'),
});

/**
 * Public employer self-registration.
 * No authentication required. Creates a pending company + owner user.
 */
export function publicEmployerRouter(): Router {
  const router = Router();

  router.post('/register', validateBody(registerSchema), async (req, res, next) => {
    try {
      const { password, ...companyData } = req.body;
      const result = await registerCompany(companyData, password);
      res.status(HttpStatus.CREATED).json({
        success: true,
        data: {
          companyId: result.companyId,
          ownerUserId: result.ownerUserId,
          message:
            'Your company registration is under review. You will be notified once approved.',
        },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      if (err instanceof AppError) {
        next(err);
        return;
      }
      next(err);
    }
  });

    // Accept a recruiter invitation (public — anyone with a valid token)
  router.post('/invitations/accept', async (req, res, next) => {
    try {
      const { acceptInvitationSchema } = await import('../../modules/companies/company.schemas.js');
      const parsed = acceptInvitationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(HttpStatus.BAD_REQUEST).json({
          success: false,
          error: {
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Request could not be processed',
            details: parsed.error.issues.map((i) => ({
              path: i.path.join('.'),
              message: i.message,
            })),
          },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
        return;
      }

      const { acceptInvitation } = await import('../../modules/companies/invitation.service.js');
      const result = await acceptInvitation(
        parsed.data.token,
        parsed.data.password,
        parsed.data.displayName,
      );
      res.status(HttpStatus.OK).json({
        success: true,
        data: {
          userId: result.userId,
          companyId: result.companyId,
          membershipId: result.membershipId,
          message: 'Invitation accepted. You can now sign in.',
        },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}