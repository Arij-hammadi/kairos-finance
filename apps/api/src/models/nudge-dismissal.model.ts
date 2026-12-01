import { Schema, model, type InferSchemaType } from 'mongoose';

/** Dismissals older than this are deleted automatically (storage limitation). */
const RETENTION_DAYS = 30;

/** A coach message the user dismissed: it is not shown again for a while. */
const nudgeDismissalSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  key: { type: String, required: true, maxlength: 100 },
  at: { type: Date, required: true },
});

nudgeDismissalSchema.index({ userId: 1, at: -1 });
nudgeDismissalSchema.index({ at: 1 }, { expireAfterSeconds: RETENTION_DAYS * 24 * 60 * 60 });

export type NudgeDismissalDoc = InferSchemaType<typeof nudgeDismissalSchema>;
export const NudgeDismissal = model('NudgeDismissal', nudgeDismissalSchema);
