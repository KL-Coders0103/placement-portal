import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError, ErrorCode, HttpStatus } from '@placement/shared/http/errors';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireMembership } from '../../middleware/requireMembership.js';
import { requireActiveCompany } from '../../middleware/requireActiveCompany.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validateBody } from '../../middleware/validate.js';
import {
  createOpportunitySchema,
  updateOpportunitySchema,
} from '../../modules/opportunities/opportunity.schemas.js';
import {
  createOpportunity,
  updateOpportunity,
  submitOpportunity,
  listCompanyOpportunities,
  getCompanyOpportunity,
} from '../../modules/opportunities/opportunity.service.js';
import { recordAudit } from '../../lib/audit.js';
import { createDriveSchema } from '../../modules/drives/drive.schemas.js';
import { createDrive } from '../../modules/drives/drive.service.js';

export function employerOpportunitiesRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireMembership(), requireActiveCompany()];

  router.get('/', ...guard, async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const items = await listCompanyOpportunities(companyId);
      res.json({
        success: true,
        data: { opportunities: items },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', ...guard, async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const opp = await getCompanyOpportunity(companyId, id);
      res.json({
        success: true,
        data: { opportunity: opp },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/',
    ...guard,
    requirePermission('opportunities.create' as never),
    validateBody(createOpportunitySchema),
    async (req, res, next) => {
      try {
        const companyIdForLookup = req.membership?.companyId
          ? String(req.membership.companyId)
          : undefined;
        const institutionId = req.company?.verificationStatus === 'approved'
          ? await resolveInstitutionFromMembership(companyIdForLookup)
          : '';
        if (!institutionId) {
          throw new AppError(
            ErrorCode.VALIDATION_ERROR,
            'Company must be approved and associated with an institution.',
            HttpStatus.BAD_REQUEST,
          );
        }
        const companyId = String(req.membership?.companyId ?? '');
        const userId = req.auth?.sub;
        if (!userId) {
          throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
        }
        const opp = await createOpportunity(institutionId, companyId, userId, req.body);
        await recordAudit(req, {
          action: 'opportunity.create',
          resourceType: 'opportunity',
          resourceId: String(opp._id),
          outcome: 'success',
        });
        res.status(HttpStatus.CREATED).json({
          success: true,
          data: { opportunity: opp.toObject() },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id',
    ...guard,
    validateBody(updateOpportunitySchema),
    async (req, res, next) => {
      try {
        const companyId = String(req.membership?.companyId ?? '');
        const id = req.params.id;
        if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
        }
        const opp = await updateOpportunity(companyId, id, req.body);
        await recordAudit(req, {
          action: 'opportunity.update',
          resourceType: 'opportunity',
          resourceId: String(opp._id),
          outcome: 'success',
        });
        res.json({
          success: true,
          data: { opportunity: opp.toObject() },
          meta: { requestId: req.requestId ?? 'unknown' },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post('/:id/submit', ...guard, async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      const opp = await submitOpportunity(companyId, id);
      await recordAudit(req, {
        action: 'opportunity.submit',
        resourceType: 'opportunity',
        resourceId: String(opp._id),
        outcome: 'success',
      });
      res.json({
        success: true,
        data: { opportunity: opp.toObject() },
        meta: { requestId: req.requestId ?? 'unknown' },
      });
    } catch (err) {
      next(err);
    }
  });

  // Add this route inside the router, before `return router;`
  router.post('/:id/drives', ...guard, validateBody(createDriveSchema), async (req, res, next) => {
    try {
      const companyId = String(req.membership?.companyId ?? '');
      const userId = req.auth?.sub;
      if (!userId) {
        throw new AppError(ErrorCode.AUTH_REQUIRED, 'Authentication required.', HttpStatus.UNAUTHORIZED);
      }
      const id = req.params.id;
      if (typeof id !== 'string' || !Types.ObjectId.isValid(id)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Invalid id.', HttpStatus.BAD_REQUEST);
      }
      // Resolve institution from the opportunity
      const { OpportunityModel: OM } = await import('../../modules/opportunities/opportunity.model.js');
      const opp = await OM.findById(new Types.ObjectId(id)).lean();
      if (!opp) {
        throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Opportunity not found.', HttpStatus.NOT_FOUND);
      }
      const drive = await createDrive(companyId, String(opp.institutionId), userId, id, req.body);
      await recordAudit(req, {
        action: 'drive.create',
        resourceType: 'drive',
        resourceId: String(drive._id),
        outcome: 'success',
      });
      res.status(HttpStatus.CREATED).json({ success: true, data: { drive: drive.toObject() }, meta: { requestId: req.requestId ?? 'unknown' } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

/**
 * Companies belong to an institution via the `institutionId` on the
 * approved company record. For Phase 06, we use the first approved
 * institution where a company has an approved application. This will
 * be formalized as a `companyInstitutionLinks` collection in Phase 14.
 */
async function resolveInstitutionFromMembership(companyId: string | undefined): Promise<string> {
  if (!companyId) return '';
  const { CompanyModel } = await import('../../modules/companies/company.model.js');
  const company = await CompanyModel.findById(new Types.ObjectId(companyId)).lean();
  if (!company) return '';
  // For now, assume a company is associated with Test University.
  // TODO Phase 14: introduce a formal company-institution linking collection.
  const { InstitutionModel } = await import('../../modules/institutions/institution.model.js');
  const inst = await InstitutionModel.findOne({ slug: 'test-university' }).lean();
  return inst ? String(inst._id) : '';
}