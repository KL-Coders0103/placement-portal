import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { requestId } from './middleware/requestId.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.routes.js';
import { membershipsRouter } from './routes/memberships.routes.js';
import { getEnv } from './env.js';
import { academicAdminRouter } from './routes/admin/academic.routes.js';
import { policiesAdminRouter } from './routes/admin/policies.routes.js';
import { studentProfileRouter } from './routes/student/profile.routes.js';
import { adminStudentsRouter } from './routes/admin/students.routes.js';
import { studentReviewRequestsRouter } from './routes/student/review-requests.routes.js';
import { adminReviewRequestsRouter } from './routes/admin/review-requests.routes.js';
import { adminImportsRouter } from './routes/admin/imports.routes.js';
import { studentResumesRouter } from './routes/student/resumes.routes.js';
import { publicEmployerRouter } from './routes/public/employer-register.routes.js';
import { adminCompaniesRouter } from './routes/admin/companies.routes.js';
import { employerCompanyRouter } from './routes/employer/company.routes.js';
import { employerTeamRouter } from './routes/employer/team.routes.js';
import { employerOpportunitiesRouter } from './routes/employer/opportunities.routes.js';
import { adminOpportunitiesRouter } from './routes/admin/opportunities.routes.js';
import { studentOpportunitiesRouter } from './routes/student/opportunities.routes.js';
import { studentEligibilityRouter } from './routes/student/eligibility.routes.js';
import { studentApplicationsRouter } from './routes/student/applications.routes.js';
import { adminApplicationsRouter } from './routes/admin/applications.routes.js';
import { employerApplicationsRouter } from './routes/employer/applications.routes.js';
import { adminDrivesRouter } from './routes/admin/drives.routes.js';
import { adminInterviewsRouter } from './routes/admin/interviews.routes.js';
import { studentInterviewsRouter } from './routes/student/interviews.routes.js';
import { employerInterviewsRouter } from './routes/employer/interviews.routes.js';
import { employerOffersRouter } from './routes/employer/offers.routes.js';
import { studentOffersRouter } from './routes/student/offers.routes.js';
import { adminOffersRouter } from './routes/admin/offers.routes.js';
import { notificationsRouter } from './routes/notifications.routes.js';
import { dashboardRouter } from './routes/dashboard.routes.js';
import { adminAnnouncementsRouter } from './routes/admin/announcements.routes.js';
import { studentAnnouncementsRouter } from './routes/student/announcements.routes.js';
import { adminReportsRouter } from './routes/admin/reports.routes.js';
import { adminExportsRouter } from './routes/admin/exports.routes.js';
import { adminAuditRouter } from './routes/admin/audit.routes.js';
import { adminAiRouter } from './routes/admin/ai.routes.js';
import { studentAiRouter } from './routes/student/ai.routes.js';
import { mfaRouter } from './routes/auth/mfa.routes.js';
import rateLimit from 'express-rate-limit';

export function createApp(): Express {
  const env = getEnv();
  const app = express();

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again later.' } },
  });

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.WEB_ORIGIN,
      credentials: true,
    }),
  );

  app.use(requestId);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.use('/health', healthRouter());
  api.use('/auth', authLimiter, authRouter());
  api.use('/auth/mfa', authLimiter, mfaRouter());
  api.use('/memberships', membershipsRouter());
  
  api.use('/student/profile', studentProfileRouter());
  api.use('/student/profile/review-requests', studentReviewRequestsRouter());
  api.use('/student/resumes', studentResumesRouter());
  api.use('/student', studentApplicationsRouter());
  api.use('/student/opportunities', studentEligibilityRouter());
  api.use('/student/opportunities', studentOpportunitiesRouter());
  api.use('/student/interviews', studentInterviewsRouter());
  api.use('/student/offers', studentOffersRouter());
  api.use('/student/announcements', studentAnnouncementsRouter());
  api.use('/student/ai', studentAiRouter());
  
  api.use('/employers', publicEmployerRouter());
  api.use('/employer/company', employerCompanyRouter());
  api.use('/employer/team', employerTeamRouter());
  api.use('/employer/opportunities', employerOpportunitiesRouter());
  api.use('/employer/applications', employerApplicationsRouter());
  api.use('/employer/interviews', employerInterviewsRouter());
  api.use('/employer', employerOffersRouter());
  
  api.use('/admin', academicAdminRouter());
  api.use('/admin/profile-review-requests', adminReviewRequestsRouter());
  api.use('/admin/companies', adminCompaniesRouter());
  api.use('/admin/policies', policiesAdminRouter());
  api.use('/admin/students', adminStudentsRouter());
  api.use('/admin/imports', adminImportsRouter());
  api.use('/admin/opportunities', adminOpportunitiesRouter());
  api.use('/admin/applications', adminApplicationsRouter());
  api.use('/admin/drives', adminDrivesRouter());
  api.use('/admin/interviews', adminInterviewsRouter());
  api.use('/admin/offers', adminOffersRouter());
  api.use('/admin/announcements', adminAnnouncementsRouter());
  api.use('/admin/reports', adminReportsRouter());
  api.use('/admin/exports', adminExportsRouter());
  api.use('/admin/audit-events', adminAuditRouter());
  api.use('/admin/ai', adminAiRouter());
  
  api.use('/notifications', notificationsRouter());
  api.use('/dashboard', dashboardRouter());
  app.use(env.API_PREFIX, api);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}