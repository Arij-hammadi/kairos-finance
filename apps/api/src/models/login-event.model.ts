import { Schema, model, type InferSchemaType } from 'mongoose';

/** Retention period (GDPR storage limitation): older events are deleted automatically. */
const RETENTION_DAYS = 90;

/**
 * One login attempt with its context and risk evaluation (auditable decisions).
 * Deliberately no IP field: only rounded geolocation is kept (data minimization).
 */
const loginEventSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  at: { type: Date, required: true },
  outcome: {
    type: String,
    required: true,
    enum: ['failed_password', 'mfa_challenged', 'mfa_failed', 'blocked', 'succeeded'],
  },
  geo: {
    type: new Schema(
      { country: String, city: String, timezone: String, latitude: Number, longitude: Number },
      { _id: false },
    ),
    default: null,
  },
  deviceIdHash: { type: String, default: null },
  browser: { type: String, required: true },
  os: { type: String, required: true },
  localHour: { type: Number, required: true },
  timezoneMismatch: { type: Boolean, required: true },
  demoOverride: { type: Boolean, required: true },
  // Full feature snapshot: explains the decision even after the rules change.
  features: { type: Schema.Types.Mixed, required: true },
  riskScore: { type: Number, required: true },
  riskLevel: { type: String, required: true, enum: ['LOW', 'MEDIUM', 'HIGH'] },
  reasons: { type: [String], required: true },
  // Hybrid audit trail (ADR 0006): rule score, AI score and the model version that gave it.
  ruleScore: { type: Number, default: null },
  aiScore: { type: Number, default: null },
  aiModelVersion: { type: String, default: null },
});

loginEventSchema.index({ userId: 1, at: -1 });
loginEventSchema.index({ at: 1 }, { expireAfterSeconds: RETENTION_DAYS * 24 * 60 * 60 });

export type LoginEventDoc = InferSchemaType<typeof loginEventSchema>;
export const LoginEvent = model('LoginEvent', loginEventSchema);
