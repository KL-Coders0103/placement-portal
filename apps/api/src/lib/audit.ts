import type { Request } from 'express';
import mongoose, { Schema, type Model } from 'mongoose';
import { pino } from 'pino';

const logger = pino({ name: 'api:audit' });

/**
 * Audit events — append-only.
 *
 * Every consequential action should call `recordAudit`. For Phase 02D
 * we record membership activation and permission denials.
 *
 * Phase 03+ extends this with a full audit schema per DATABASE_SCHEMA.md.
 */
export interface AuditEventDocument {
  _id: mongoose.Types.ObjectId;
  institutionId: mongoose.Types.ObjectId | null;
  companyId: mongoose.Types.ObjectId | null;
  actorUserId: mongoose.Types.ObjectId | null;
  actorMembershipId: mongoose.Types.ObjectId | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: 'success' | 'failure';
  reason: string | null;
  requestId: string;
  createdAt: Date;
}

const AuditEventSchema = new Schema<AuditEventDocument>(
  {
    institutionId: { type: Schema.Types.ObjectId, default: null, index: true },
    companyId: { type: Schema.Types.ObjectId, default: null, index: true },
    actorUserId: { type: Schema.Types.ObjectId, default: null, index: true },
    actorMembershipId: { type: Schema.Types.ObjectId, default: null },
    action: { type: String, required: true, index: true },
    resourceType: { type: String, required: true },
    resourceId: { type: String, default: null },
    outcome: { type: String, required: true, enum: ['success', 'failure'] },
    reason: { type: String, default: null },
    requestId: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'auditEvents', versionKey: false },
);

AuditEventSchema.index({ createdAt: -1 });
AuditEventSchema.index({ actorUserId: 1, createdAt: -1 });

export const AuditEventModel: Model<AuditEventDocument> =
  (mongoose.models.AuditEvent as Model<AuditEventDocument>) ??
  mongoose.model<AuditEventDocument>('AuditEvent', AuditEventSchema);

export interface AuditInput {
  action: string;
  resourceType: string;
  resourceId?: string | null;
  outcome: 'success' | 'failure';
  reason?: string | null;
}

export async function recordAudit(req: Request, input: AuditInput): Promise<void> {
  try {
    const userId = req.auth?.sub;
    await AuditEventModel.create({
      institutionId: req.membership?.institutionId ?? null,
      companyId: req.membership?.companyId ?? null,
      actorUserId: userId ? new mongoose.Types.ObjectId(userId) : null,
      actorMembershipId: req.membership?._id ?? null,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      outcome: input.outcome,
      reason: input.reason ?? null,
      requestId: req.requestId ?? 'unknown',
    });
  } catch (err) {
    // Audit failures must never crash the request — log and move on.
    logger.error({ err, action: input.action }, 'audit write failed');
  }
}