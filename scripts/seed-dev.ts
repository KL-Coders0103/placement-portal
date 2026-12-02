/**
 * Synthetic dev seed script.
 *
 * Creates:
 *   - 1 institution ("Test University")
 *   - 1 company ("Test Corp")
 *   - 1 placement admin user + membership
 *   - 1 student user + membership
 *   - 1 recruiter user + membership
 *   - 1 user with memberships in BOTH institution A and B (for multi-tenant test)
 *   - 1 second institution ("Other University") for cross-tenant tests
 *
 * All accounts share password: CorrectHorse9!
 * Never runs in production.
 */
import mongoose from 'mongoose';
import { UserModel, normalizeEmail } from '../apps/api/src/modules/users/user.model.js';
import { InstitutionModel } from '../apps/api/src/modules/institutions/institution.model.js';
import { CompanyModel } from '../apps/api/src/modules/companies/company.model.js';
import { MembershipModel } from '../apps/api/src/modules/memberships/membership.model.js';
import { hashPassword } from '../apps/api/src/lib/password.js';

const MONGO_URI = process.env.MONGODB_URI ?? 'mongodb://localhost:27017/placementPortal?replicaSet=rs0&directConnection=true';
const PASSWORD = 'CorrectHorse9!';

async function upsertUser(email: string, displayName: string) {
  const normalizedEmail = normalizeEmail(email);
  const existing = await UserModel.findOne({ normalizedEmail }).exec();
  if (existing) return existing;
  const passwordHash = await hashPassword(PASSWORD);
  return UserModel.create({
    email,
    normalizedEmail,
    passwordHash,
    displayName,
    emailVerifiedAt: new Date(),
    accountStatus: 'active',
    lastLoginAt: null,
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

  // Institutions
  const testUni =
    (await InstitutionModel.findOne({ slug: 'test-university' }).exec()) ??
    (await InstitutionModel.create({ slug: 'test-university', name: 'Test University', timezone: 'Asia/Kolkata', status: 'active' }));

  const otherUni =
    (await InstitutionModel.findOne({ slug: 'other-university' }).exec()) ??
    (await InstitutionModel.create({ slug: 'other-university', name: 'Other University', timezone: 'Asia/Kolkata', status: 'active' }));

  // Company
  const testCorp =
    (await CompanyModel.findOne({ name: 'Test Corp' }).exec()) ??
    (await CompanyModel.create({ name: 'Test Corp', normalizedDomain: 'testcorp.example', status: 'active' }));

  // Users
  const admin = await upsertUser('admin@test-university.example', 'Placement Admin');
  const student = await upsertUser('student@test-university.example', 'Test Student');
  const recruiter = await upsertUser('recruiter@testcorp.example', 'Test Recruiter');
  const crossTenant = await upsertUser('cross@example.com', 'Cross Tenant User');

  // Memberships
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
  await ensureMembership(recruiter._id as mongoose.Types.ObjectId, 'company', null, testCorp._id as mongoose.Types.ObjectId, 'recruiter');

  // Cross-tenant user: admin at test-uni AND director at other-uni
  await ensureMembership(crossTenant._id as mongoose.Types.ObjectId, 'institution', testUni._id as mongoose.Types.ObjectId, null, 'placement_admin');
  await ensureMembership(crossTenant._id as mongoose.Types.ObjectId, 'institution', otherUni._id as mongoose.Types.ObjectId, null, 'placement_director');

  console.log('[seed:dev] Done. Test accounts (password: ' + PASSWORD + '):');
  console.log('  - admin@test-university.example     (placement_admin @ Test University)');
  console.log('  - student@test-university.example   (student @ Test University)');
  console.log('  - recruiter@testcorp.example        (recruiter @ Test Corp)');
  console.log('  - cross@example.com                 (admin @ Test Uni + director @ Other Uni)');

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('[seed:dev] Failed:', err);
  process.exit(1);
});