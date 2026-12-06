import { Schema, model, type InferSchemaType } from 'mongoose';

/** Maximum contributions kept per goal (older ones are dropped): bounded document size. */
export const MAX_CONTRIBUTIONS_KEPT = 100;

/** A savings goal. Money in millimes (1 TND = 1000). */
const goalSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    targetMinor: { type: Number, required: true, min: 1 },
    savedMinor: { type: Number, required: true, min: 0 },
    // Saved amount at creation: the start of the "on track" straight line.
    initialSavedMinor: { type: Number, required: true, min: 0 },
    // Stored as UTC midnight of the chosen calendar day.
    targetDate: { type: Date, required: true },
    // Spending limits the user accepted with the plan (Step 11e), at most 7 categories.
    commitments: {
      type: [
        {
          _id: false,
          category: { type: String, required: true },
          monthlyLimitMinor: { type: Number, required: true, min: 0 },
        },
      ],
      default: [],
    },
    // Latest contributions (positive) and withdrawals (negative), newest last.
    contributions: {
      type: [
        {
          _id: false,
          at: { type: Date, required: true },
          amountMinor: { type: Number, required: true },
          // Real transfer to/from the savings account, or envelope in the current account.
          mode: { type: String, enum: ['bank_transfer', 'envelope'], default: 'envelope' },
          transferId: { type: String, default: null },
        },
      ],
      default: [],
    },
  },
  { timestamps: true },
);

// A user's goals are always read together, earliest deadline first.
goalSchema.index({ userId: 1, targetDate: 1 });

export type GoalDoc = InferSchemaType<typeof goalSchema>;
export const Goal = model('Goal', goalSchema);
