import { Types } from 'mongoose';
import { StudentProfileModel } from '../students/student-profile.model.js';
import { ApplicationModel } from '../applications/application.model.js';
import { OpportunityModel } from '../opportunities/opportunity.model.js';
import { InterviewModel } from '../interviews/interview.model.js';
import { OfferModel } from '../offers/offer.model.js';
import { CompanyModel } from '../companies/company.model.js';
import { PlacementOutcomeModel } from '../placements/placement-outcome.model.js';
import { getActivePolicy } from '../policies/policy.service.js';
import { computeCompleteness } from '../students/profile-completeness.service.js';

/**
 * Student dashboard — everything relevant to one student in the active institution.
 */
export async function studentDashboard(userId: string, institutionId: string) {
  const profile = await StudentProfileModel.findOne({
    userId: new Types.ObjectId(userId),
    institutionId: new Types.ObjectId(institutionId),
  }).lean().exec();
  if (!profile) {
    return {
      profileCompleteness: null,
      eligibleOpportunities: 0,
      activeApplications: 0,
      upcomingInterviews: 0,
      openOffers: 0,
      unreadNotifications: 0,
    };
  }

  const policy = await getActivePolicy(institutionId);
  const completeness = computeCompleteness(profile, policy);

  const now = new Date();

  // Eligible opportunities — published, in window, visible to student's cohort
  const eligibleOpportunities = await OpportunityModel.countDocuments({
    institutionId: new Types.ObjectId(institutionId),
    status: 'published',
    applicationOpensAt: { $lte: now },
    applicationClosesAt: { $gte: now },
    visibilityCohortIds: profile.academic.cohortId,
  }).exec();

  const activeApplications = await ApplicationModel.countDocuments({
    studentUserId: new Types.ObjectId(userId),
    currentStatus: { $in: ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'OFFERED'] },
  }).exec();

  const upcomingInterviews = await InterviewModel.countDocuments({
    applicationId: {
      $in: (await ApplicationModel.find({ studentUserId: new Types.ObjectId(userId) }).select('_id').lean().exec()).map((a) => a._id),
    },
    scheduledStartAt: { $gt: now },
    status: 'scheduled',
  }).exec();

  const openOffers = await OfferModel.countDocuments({
    studentUserId: new Types.ObjectId(userId),
    status: 'issued',
    expiresAt: { $gt: now },
  }).exec();

  return {
    profileCompleteness: {
      score: completeness.score,
      complete: completeness.complete,
      missingFields: completeness.missingFields,
    },
    eligibleOpportunities,
    activeApplications,
    upcomingInterviews,
    openOffers,
    unreadNotifications: 0, // filled by notification service in route
  };
}

/**
 * Placement admin dashboard.
 */
export async function placementAdminDashboard(institutionId: string) {
  const now = new Date();
  const [
    pendingCompanies,
    pendingOpportunities,
    activeDrives,
    applicationsByStatus,
    upcomingInterviews,
    totalPlacements,
  ] = await Promise.all([
    CompanyModel.countDocuments({ verificationStatus: 'pending' }).exec(),
    OpportunityModel.countDocuments({
      institutionId: new Types.ObjectId(institutionId),
      status: 'submitted',
    }).exec(),
    OpportunityModel.countDocuments({
      institutionId: new Types.ObjectId(institutionId),
      status: 'published',
      applicationClosesAt: { $gt: now },
    }).exec(),
    ApplicationModel.aggregate([
      { $match: { institutionId: new Types.ObjectId(institutionId) } },
      { $group: { _id: '$currentStatus', count: { $sum: 1 } } },
    ]).exec(),
    InterviewModel.countDocuments({
      institutionId: new Types.ObjectId(institutionId),
      scheduledStartAt: { $gt: now },
      status: 'scheduled',
    }).exec(),
    PlacementOutcomeModel.countDocuments({
      institutionId: new Types.ObjectId(institutionId),
    }).exec(),
  ]);

  return {
    pendingCompanies,
    pendingOpportunities,
    activeDrives,
    applicationsByStatus,
    upcomingInterviews,
    totalPlacements,
  };
}

/**
 * Recruiter dashboard.
 */
export async function recruiterDashboard(companyId: string) {
  const now = new Date();
  const [openOpportunities, pipelineByStatus, upcomingInterviews, openOffers] = await Promise.all([
    OpportunityModel.countDocuments({
      companyId: new Types.ObjectId(companyId),
      status: 'published',
      applicationClosesAt: { $gt: now },
    }).exec(),
    ApplicationModel.aggregate([
      { $match: { companyId: new Types.ObjectId(companyId) } },
      { $group: { _id: '$currentStatus', count: { $sum: 1 } } },
    ]).exec(),
    InterviewModel.countDocuments({
      status: 'scheduled',
      scheduledStartAt: { $gt: now },
      applicationId: {
        $in: (await ApplicationModel.find({ companyId: new Types.ObjectId(companyId) }).select('_id').lean().exec()).map((a) => a._id),
      },
    }).exec(),
    OfferModel.countDocuments({
      companyId: new Types.ObjectId(companyId),
      status: 'issued',
    }).exec(),
  ]);

  return { openOpportunities, pipelineByStatus, upcomingInterviews, openOffers };
}