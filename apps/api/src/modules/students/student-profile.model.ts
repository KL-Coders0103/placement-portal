import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Student profile — one per (userId, institutionId).
 *
 * Fields are grouped into sections. Each section can be independently
 * verified. Self-reported fields can be edited by the student. Verified
 * fields can only be changed via profileReviewRequests (Batch 3C).
 *
 * recruiterVisibleFieldsVersion records which institution policy version
 * was active when this profile was last saved. Used to compute what the
 * recruiter can see without re-reading the policy on every request.
 */

export interface StudentProfileDocument {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId;
  membershipId: mongoose.Types.ObjectId;
  studentNumber: string | null;

  personal: {
    firstName: string;
    lastName: string;
    phone: string | null;
    dateOfBirth: Date | null;
    address: string | null;
  };

  academic: {
    programId: mongoose.Types.ObjectId | null;
    departmentId: mongoose.Types.ObjectId | null;
    cohortId: mongoose.Types.ObjectId | null;
    graduationYear: number | null;
    cgpa: { value: number; scale: '10' | '4' | '100' } | null;
    backlogs: { active: number; historical: number };
  };

  skills: Array<{ name: string; level: 'beginner' | 'intermediate' | 'advanced' }>;
  projects: Array<{ title: string; description: string; link: string | null; techStack: string[] }>;
  experiences: Array<{
    company: string;
    role: string;
    startDate: Date;
    endDate: Date | null;
    description: string | null;
  }>;
  certifications: Array<{ name: string; issuer: string; issuedAt: Date; link: string | null }>;

  preferences: {
    opportunityTypes: string[];
    preferredLocations: string[];
    workModes: Array<'remote' | 'hybrid' | 'onsite'>;
  };

  profileVersion: number;
  recruiterVisibleFieldsVersion: number;
  status: 'active' | 'inactive';

  createdAt: Date;
  updatedAt: Date;
}

const ObjectId = Schema.Types.ObjectId;

const PersonalSchema = new Schema(
  {
    firstName: { type: String, required: true, trim: true, maxlength: 80 },
    lastName: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, default: null, trim: true, maxlength: 20 },
    dateOfBirth: { type: Date, default: null },
    address: { type: String, default: null, trim: true, maxlength: 500 },
  },
  { _id: false },
);

const AcademicSchema = new Schema(
  {
    programId: { type: ObjectId, default: null, ref: 'Program' },
    departmentId: { type: ObjectId, default: null, ref: 'Department' },
    cohortId: { type: ObjectId, default: null, ref: 'Cohort' },
    graduationYear: { type: Number, default: null },
    cgpa: {
      type: new Schema(
        {
          value: { type: Number, required: true },
          scale: { type: String, required: true, enum: ['10', '4', '100'] },
        },
        { _id: false },
      ),
      default: null,
    },
    backlogs: {
      type: new Schema(
        {
          active: { type: Number, required: true, default: 0, min: 0 },
          historical: { type: Number, required: true, default: 0, min: 0 },
        },
        { _id: false },
      ),
      required: true,
      default: () => ({ active: 0, historical: 0 }),
    },
  },
  { _id: false },
);

const SkillSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    level: { type: String, required: true, enum: ['beginner', 'intermediate', 'advanced'] },
  },
  { _id: false },
);

const ProjectSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    link: { type: String, default: null, trim: true },
    techStack: { type: [String], default: [] },
  },
  { _id: false },
);

const ExperienceSchema = new Schema(
  {
    company: { type: String, required: true, trim: true, maxlength: 200 },
    role: { type: String, required: true, trim: true, maxlength: 120 },
    startDate: { type: Date, required: true },
    endDate: { type: Date, default: null },
    description: { type: String, default: null, trim: true, maxlength: 2000 },
  },
  { _id: false },
);

const CertificationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    issuer: { type: String, required: true, trim: true, maxlength: 200 },
    issuedAt: { type: Date, required: true },
    link: { type: String, default: null, trim: true },
  },
  { _id: false },
);

const PreferencesSchema = new Schema(
  {
    opportunityTypes: { type: [String], default: [] },
    preferredLocations: { type: [String], default: [] },
    workModes: { type: [String], enum: ['remote', 'hybrid', 'onsite'], default: [] },
  },
  { _id: false },
);

const StudentProfileSchema = new Schema<StudentProfileDocument>(
  {
    userId: { type: ObjectId, required: true, ref: 'User' },
    institutionId: { type: ObjectId, required: true, ref: 'Institution' },
    membershipId: { type: ObjectId, required: true, ref: 'Membership' },
    studentNumber: { type: String, default: null, trim: true, maxlength: 40 },
    personal: { type: PersonalSchema, required: true },
    academic: { type: AcademicSchema, required: true },
    skills: { type: [SkillSchema], default: [] },
    projects: { type: [ProjectSchema], default: [] },
    experiences: { type: [ExperienceSchema], default: [] },
    certifications: { type: [CertificationSchema], default: [] },
    preferences: { type: PreferencesSchema, default: () => ({}) },
    profileVersion: { type: Number, required: true, default: 1 },
    recruiterVisibleFieldsVersion: { type: Number, required: true, default: 1 },
    status: { type: String, required: true, enum: ['active', 'inactive'], default: 'active' },
  },
  { timestamps: true, collection: 'studentProfiles', versionKey: false },
);

StudentProfileSchema.index({ userId: 1, institutionId: 1 }, { unique: true });
StudentProfileSchema.index(
  { institutionId: 1, studentNumber: 1 },
  { unique: true, partialFilterExpression: { studentNumber: { $type: 'string' } } },
);
StudentProfileSchema.index({ institutionId: 1, 'academic.cohortId': 1 });

export const StudentProfileModel: Model<StudentProfileDocument> =
  (mongoose.models.StudentProfile as Model<StudentProfileDocument>) ??
  mongoose.model<StudentProfileDocument>('StudentProfile', StudentProfileSchema);