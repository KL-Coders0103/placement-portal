import type { Request, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { CompanyMembershipModel, type CompanyMembershipDocument } from '../modules/companies/company-membership.model.js';
import { CompanyModel } from '../modules/companies/company.model.js';

declare module 'express-serve-static-core' {
  interface Request {
    companyMembership?: CompanyMembershipDocument;
    company?: {
      _id: Types.ObjectId;
      name: string;
      verificationStatus: string;
      status: string;
    };
  }
}

/**
 * Requires the active membership to be a company membership (owner or recruiter).
 * Rejects if:
 *   - Membership is not for a company scope
 *   - Company is suspended
 *   - Company membership is not active
 *
 * Populates req.companyMembership and req.company.
 */
export function requireActiveCompany() {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const membership = req.membership;
      if (!membership) {
        throw new AppError(ErrorCode.MEMBERSHIP_REQUIRED, 'No active membership.', HttpStatus.FORBIDDEN);
      }
      if (membership.scope !== 'company' || !membership.companyId) {
        throw new AppError(
          ErrorCode.FORBIDDEN,
          'This endpoint is for company members only.',
          HttpStatus.FORBIDDEN,
        );
      }

      const companyMembership = await CompanyMembershipModel.findOne({
        userId: membership.userId,
        companyId: membership.companyId,
        status: 'active',
      }).exec();
      if (!companyMembership) {
        throw new AppError(
          ErrorCode.FORBIDDEN,
          'Your company membership is inactive or revoked.',
          HttpStatus.FORBIDDEN,
        );
      }

      const company = await CompanyModel.findById(membership.companyId).lean().exec();
      if (!company) {
        throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Company not found.', HttpStatus.NOT_FOUND);
      }
      if (company.status === 'suspended') {
        throw new AppError(
          ErrorCode.FORBIDDEN,
          'Your company has been suspended. Contact the placement cell.',
          HttpStatus.FORBIDDEN,
        );
      }

      req.companyMembership = companyMembership;
      req.company = {
        _id: company._id,
        name: company.name,
        verificationStatus: company.verificationStatus,
        status: company.status,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}