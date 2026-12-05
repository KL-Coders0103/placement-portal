/**
 * Synthetic dev seed.
 *
 * Creates:
 *   - 2 institutions
 *   - 2 companies (Test Corp + Acme Corp), both approved
 *   - 5 users + 6 memberships
 *   - Full academic structure for Test University:
 *       - Academic year 2024-2025
 *       - 2 programs (BTECH-CSE, BTECH-ECE)
 *       - 2 departments (CSE, ECE)
 *       - 2 cohorts (CSE 2025, ECE 2025)
 *   - One active institution policy for Test University
 *   - One student profile linked to the CSE cohort
 *
 * Password for all accounts: CorrectHorse9!
 * Never runs in production.
 */
import mongoose from 'mongoose';
import { UserModel, normalizeEmail } from '../apps/api/src/modules/users/user.model.js';
import { InstitutionModel } from '../apps/api/src/modules/institutions/institution.model.js';
import { CompanyModel } from '../apps/api/src/modules/companies/company.model.js';
import { CompanyMembershipModel } from '../apps/api/src/modules/companies/company-membership.model.js';
import { MembershipModel } from '../apps/api/src/modules/memberships/membership.model.js';
import { AcademicYearModel } from '../apps/api/src/modules/academic/academic-year.model.js';
import { ProgramModel } from '../apps/api/src/modules/academic/program.model.js';
import { DepartmentModel } from '../apps/api/src/modules/academic/department.model.js';
import { CohortModel } from '../apps/api/src/modules/academic/cohort.model.js';
import { InstitutionPolicyModel } from '../apps/api/src/modules/policies/institution-policy.model.js';
import { hashPassword } from '../apps/api/src/lib/password.js';
import { StudentProfileModel } from '../apps/api/src/modules/students/student-profile.model.js';

const MONGO_URI = process.env.MONGODB_URI ?? 'mongodb://localhost:27017/placementPortal?replicaSet=rs0&directConnection=true';
const PASSWORD = 'CorrectHorse9!';

async function upsertUser(email: string, displayName: string) {
  const normalizedEmail = normalizeEmail(email);
  const existing = await UserModel.findOne({ normalizedEmail }).exec();
  if (existing) return existing;
  const passwordHash = await hashPassword(PASSWORD);
  return UserModel.create({
    email, normalizedEmail, passwordHash, displayName,
    emailVerifiedAt: new Date(), accountStatus: 'active', lastLoginAt: null,
  });
}

async function main(): Promise<void> {
  const env = process.env.NODE_ENV ?? 'development';
  if (env === 'production') {
    console.error('[seed:dev] Refusing to run in production.');
    process.exit(1);
  }

  console.log('[seed:dev] Connecting…');
  await mongoose.connect(MONGO_URI);
  console.log('[seed:dev] Connected.');

  // ── 1. Institutions ──────────────────────────────────────
  const testUni =
    (await InstitutionModel.findOne({ slug: 'test-university' }).exec()) ??
    (await InstitutionModel.create({ slug: 'test-university', name: 'Test University', timezone: 'Asia/Kolkata', status: 'active' }));

  const otherUni =
    (await InstitutionModel.findOne({ slug: 'other-university' }).exec()) ??
    (await InstitutionModel.create({ slug: 'other-university', name: 'Other University', timezone: 'Asia/Kolkata', status: 'active' }));

  // ── 2. Companies ─────────────────────────────────────────
  const testCorp =
    (await CompanyModel.findOne({ normalizedDomain: 'testcorp.example' }).exec()) ??
    (await CompanyModel.create({
      name: 'Test Corp',
      normalizedDomain: 'testcorp.example',
      industry: 'Technology',
      description: 'A fictional test company used for development and testing.',
      contactEmail: 'recruiter@testcorp.example',
      contactName: 'Test Recruiter',
      verificationStatus: 'approved',
      status: 'active',
    }));

  let acmeCorp = await CompanyModel.findOne({ normalizedDomain: 'acme.example' }).exec();
  if (!acmeCorp) {
    acmeCorp = await CompanyModel.create({
      name: 'Acme Corp',
      normalizedDomain: 'acme.example',
      website: 'https://acme.example',
      industry: 'Technology',
      description: 'A fictional tech company for testing employer onboarding workflows.',
      contactEmail: 'owner@acme.example',
      contactName: 'Jane Owner',
      contactPhone: '+91-9000000020',
      verificationStatus: 'approved',
      status: 'active',
    });
  }

  // ── 3. Users ─────────────────────────────────────────────
  const admin = await upsertUser('admin@test-university.example', 'Placement Admin');
  const student = await upsertUser('student@test-university.example', 'Test Student');
  const recruiter = await upsertUser('recruiter@testcorp.example', 'Test Recruiter');
  const companyOwner = await upsertUser('owner@acme.example', 'Jane Owner');
  const crossTenant = await upsertUser('cross@example.com', 'Cross Tenant User');

  // ── 4. Memberships (general) ─────────────────────────────
  async function ensureMembership(
    userId: mongoose.Types.ObjectId,
    scope: 'institution' | 'company',
    institutionId: mongoose.Types.ObjectId | null,
    companyId: mongoose.Types.ObjectId | null,
    role: string,
  ) {
    const filter: Record<string, unknown> = { userId, role };
    if (institutionId) filter.institutionId = institutionId;
    if (companyId) filter.companyId = companyId;
    const existing = await MembershipModel.findOne(filter).exec();
    if (existing) return existing;
    return MembershipModel.create({ userId, scope, institutionId, companyId, role, status: 'active' });
  }

  await ensureMembership(admin._id as mongoose.Types.ObjectId, 'institution', testUni._id as mongoose.Types.ObjectId, null, 'placement_admin');
  await ensureMembership(student._id as mongoose.Types.ObjectId, 'institution', testUni._id as mongoose.Types.ObjectId, null, 'student');
  await ensureMembership(recruiter._id as mongoose.Types.ObjectId, 'company', null, testCorp._id as mongoose.Types.ObjectId, 'company_owner');
  await ensureMembership(companyOwner._id as mongoose.Types.ObjectId, 'company', null, acmeCorp._id as mongoose.Types.ObjectId, 'company_owner');
  await ensureMembership(crossTenant._id as mongoose.Types.ObjectId, 'institution', testUni._id as mongoose.Types.ObjectId, null, 'placement_admin');
  await ensureMembership(crossTenant._id as mongoose.Types.ObjectId, 'institution', otherUni._id as mongoose.Types.ObjectId, null, 'placement_director');

  // ── 5. Company memberships (company-specific) ────────────
  async function ensureCompanyMembership(
    userId: mongoose.Types.ObjectId,
    companyId: mongoose.Types.ObjectId,
    role: 'company_owner' | 'recruiter',
  ) {
    const existing = await CompanyMembershipModel.findOne({
      userId,
      companyId,
      role,
    }).exec();
    if (existing) return existing;
    return CompanyMembershipModel.create({
      userId,
      companyId,
      role,
      status: 'active',
      invitedBy: null,
      acceptedAt: new Date(),
    });
  }

  await ensureCompanyMembership(recruiter._id as mongoose.Types.ObjectId, testCorp._id as mongoose.Types.ObjectId, 'company_owner');
  await ensureCompanyMembership(companyOwner._id as mongoose.Types.ObjectId, acmeCorp._id as mongoose.Types.ObjectId, 'company_owner');

  // ── 6. Academic structure ────────────────────────────────
  const academicYear =
    (await AcademicYearModel.findOne({ institutionId: testUni._id, label: '2024-2025' }).exec()) ??
    (await AcademicYearModel.create({
      institutionId: testUni._id,
      label: '2024-2025',
      startsAt: new Date('2024-07-01'),
      endsAt: new Date('2025-06-30'),
      status: 'active',
    }));

  const cseDept =
    (await DepartmentModel.findOne({ institutionId: testUni._id, code: 'CSE' }).exec()) ??
    (await DepartmentModel.create({ institutionId: testUni._id, code: 'CSE', name: 'Computer Science & Engineering', status: 'active' }));

  const eceDept =
    (await DepartmentModel.findOne({ institutionId: testUni._id, code: 'ECE' }).exec()) ??
    (await DepartmentModel.create({ institutionId: testUni._id, code: 'ECE', name: 'Electronics & Communication Engineering', status: 'active' }));

  const btechCse =
    (await ProgramModel.findOne({ institutionId: testUni._id, code: 'BTECH-CSE' }).exec()) ??
    (await ProgramModel.create({ institutionId: testUni._id, code: 'BTECH-CSE', name: 'B.Tech Computer Science', degree: 'B.Tech', status: 'active' }));

  const btechEce =
    (await ProgramModel.findOne({ institutionId: testUni._id, code: 'BTECH-ECE' }).exec()) ??
    (await ProgramModel.create({ institutionId: testUni._id, code: 'BTECH-ECE', name: 'B.Tech Electronics', degree: 'B.Tech', status: 'active' }));

  const cseCohort = await CohortModel.findOneAndUpdate(
    { institutionId: testUni._id, academicYearId: academicYear._id, programId: btechCse._id, departmentId: cseDept._id, section: null },
    { $setOnInsert: { graduationYear: 2025, status: 'active' } },
    { upsert: true, new: true },
  );

  const eceCohort = await CohortModel.findOneAndUpdate(
    { institutionId: testUni._id, academicYearId: academicYear._id, programId: btechEce._id, departmentId: eceDept._id, section: null },
    { $setOnInsert: { graduationYear: 2025, status: 'active' } },
    { upsert: true, new: true },
  );

  // ── 7. Student profile ───────────────────────────────────
  const studentMembership = await MembershipModel.findOne({
    userId: student._id,
    role: 'student',
  }).exec();

  if (studentMembership) {
    const existingProfile = await StudentProfileModel.findOne({
      userId: student._id,
      institutionId: testUni._id,
    }).exec();
    if (!existingProfile) {
      await StudentProfileModel.create({
        userId: student._id,
        institutionId: testUni._id,
        membershipId: studentMembership._id,
        studentNumber: 'STU2025001',
        personal: {
          firstName: 'Test',
          lastName: 'Student',
          phone: '+91-9000000001',
          dateOfBirth: new Date('2003-01-15'),
          address: 'Hostel A, Test University',
        },
        academic: {
          programId: btechCse._id,
          departmentId: cseDept._id,
          cohortId: cseCohort._id,
          graduationYear: 2025,
          cgpa: { value: 8.5, scale: '10' },
          backlogs: { active: 0, historical: 0 },
        },
        skills: [
          { name: 'TypeScript', level: 'advanced' },
          { name: 'React', level: 'intermediate' },
        ],
        projects: [
          {
            title: 'Campus Events App',
            description: 'A React app for browsing campus events',
            link: null,
            techStack: ['React', 'Node.js'],
          },
        ],
        experiences: [],
        certifications: [],
        preferences: {
          opportunityTypes: ['internship', 'full_time'],
          preferredLocations: ['Bengaluru', 'Hyderabad'],
          workModes: ['hybrid', 'onsite'],
        },
        profileVersion: 1,
        recruiterVisibleFieldsVersion: 1,
        status: 'active',
      });
    }
  }

  // ── 8. Policy ────────────────────────────────────────────
  const existingPolicy = await InstitutionPolicyModel.findOne({ institutionId: testUni._id }).lean();
  if (!existingPolicy) {
    await InstitutionPolicyModel.create({
      institutionId: testUni._id,
      version: 1,
      effectiveFrom: new Date('2024-07-01'),
      eligibility: {
        cgpaScale: '10',
        minimumCgpa: 6.0,
        allowActiveBacklogs: true,
        maximumActiveBacklogs: 2,
        allowHistoricalBacklogs: true,
        graduationYearsAllowed: [2025, 2026],
      },
      profileRequirements: {
        requireStudentNumber: true,
        requireCgpa: true,
        requireResume: true,
        requiredSections: ['personal', 'academic'],
      },
      applicationRules: {
        maximumActiveApplications: 10,
        withdrawalAllowedBeforeDeadlineHours: 24,
        offerAcceptanceClosesOtherApplications: false,
      },
      recruiterVisibility: {
        canSeeContact: false,
        canSeeCgpa: true,
        canSeeBacklogs: true,
        canSeeResume: true,
      },
      retention: {
        resumeRetentionDays: 365,
        applicationRetentionDays: 730,
        auditRetentionDays: 1825,
      },
      createdBy: admin._id,
    });
  }

  console.log('[seed:dev] Done. Test accounts (password: ' + PASSWORD + '):');
  console.log('  - admin@test-university.example     (placement_admin @ Test University)');
  console.log('  - student@test-university.example   (student @ Test University)');
  console.log('  - recruiter@testcorp.example        (company_owner @ Test Corp)');
  console.log('  - owner@acme.example                (company_owner @ Acme Corp)');
  console.log('  - cross@example.com                 (admin @ Test Uni + director @ Other Uni)');
  console.log('Companies: Test Corp, Acme Corp (both approved).');
  console.log('Academic structure: 1 year, 2 departments, 2 programs, 2 cohorts, 1 policy, 1 student profile.');

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('[seed:dev] Failed:', err);
  process.exit(1);
});