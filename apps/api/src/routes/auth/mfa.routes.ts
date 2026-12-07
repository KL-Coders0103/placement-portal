import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { UserModel } from '../../modules/users/user.model.js';
import { generateMfaEnrollment, verifyMfaToken } from '../../lib/mfa.js';
import { recordAudit } from '../../lib/audit.js';

export function mfaRouter(): Router {
  const router = Router();

  // POST /auth/mfa/enroll — generate secret + QR code
  router.post('/enroll', requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const user = await UserModel.findById(new Types.ObjectId(userId)).exec();
      if (!user) {
        throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'User not found.', HttpStatus.NOT_FOUND);
      }
      if (user.mfaEnabled) {
        throw new AppError(
          ErrorCode.VALIDATION_ERROR,
          'MFA is already enabled. Disable it first.',
          HttpStatus.BAD_REQUEST,
        );
      }
      const { secret, qrCodeDataUrl } = await generateMfaEnrollment(user.email);
      // Store the pending secret (not yet enabled)
      user.mfaSecret = secret;
      await user.save();
      res.json({
        success: true,
        data: { secret, qrCodeDataUrl },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) { next(err); }
  });

  // POST /auth/mfa/confirm — verify the first token, enable MFA
  router.post('/confirm', requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const token = req.body?.token;
      if (typeof token !== 'string' || !/^\d{6}$/.test(token)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'token must be a 6-digit code.', HttpStatus.BAD_REQUEST);
      }
      const user = await UserModel.findById(new Types.ObjectId(userId)).select('+mfaSecret').exec();
      if (!user || !user.mfaSecret) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'No pending MFA enrollment.', HttpStatus.BAD_REQUEST);
      }
      if (!verifyMfaToken(user.mfaSecret, token)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid code.', HttpStatus.BAD_REQUEST);
      }
      user.mfaEnabled = true;
      await user.save();
      await recordAudit(req, {
        action: 'auth.mfa.enable',
        resourceType: 'user',
        resourceId: userId,
        outcome: 'success',
      });
      res.json({ success: true, data: { mfaEnabled: true }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) { next(err); }
  });

  // POST /auth/mfa/disable — requires a valid token to confirm
  router.post('/disable', requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const token = req.body?.token;
      if (typeof token !== 'string' || !/^\d{6}$/.test(token)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'token must be a 6-digit code.', HttpStatus.BAD_REQUEST);
      }
      const user = await UserModel.findById(new Types.ObjectId(userId)).select('+mfaSecret').exec();
      if (!user || !user.mfaEnabled || !user.mfaSecret) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'MFA is not enabled.', HttpStatus.BAD_REQUEST);
      }
      if (!verifyMfaToken(user.mfaSecret, token)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid code.', HttpStatus.BAD_REQUEST);
      }
      user.mfaEnabled = false;
      user.mfaSecret = null;
      await user.save();
      await recordAudit(req, {
        action: 'auth.mfa.disable',
        resourceType: 'user',
        resourceId: userId,
        outcome: 'success',
      });
      res.json({ success: true, data: { mfaEnabled: false }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) { next(err); }
  });

  return router;
}