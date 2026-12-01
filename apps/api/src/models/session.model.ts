import { Schema, model, type InferSchemaType } from 'mongoose';

const sessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // SHA-256 of the token; the raw token only ever exists in the user's cookie.
    tokenHash: { type: String, required: true, unique: true },
    // Pending sessions only allow the second-factor verification, nothing else.
    mfaPending: { type: Boolean, required: true, default: false },
    // Wrong codes on this pending session; deleted after the maximum.
    failedMfaAttempts: { type: Number, required: true, default: 0 },
    // Last second factor confirmed during the session (step-up for sensitive actions, Step 9b).
    stepUpAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true, default: () => new Date() },
    // Security context at login: the baseline used to detect drift during the session.
    security: {
      type: new Schema(
        {
          riskScore: { type: Number, required: true },
          riskLevel: { type: String, required: true, enum: ['LOW', 'MEDIUM', 'HIGH'] },
          reasons: { type: [String], required: true },
          country: { type: String, default: null },
          deviceIdHash: { type: String, default: null },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// TTL index: MongoDB deletes expired sessions automatically.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type SessionDoc = InferSchemaType<typeof sessionSchema>;
export const Session = model('Session', sessionSchema);
