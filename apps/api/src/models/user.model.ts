import { Schema, model, type InferSchemaType } from 'mongoose';

const userSchema = new Schema(
  {
    // Unique index: the database rejects duplicates even under concurrent requests.
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    // Never loaded unless explicitly requested with .select('+passwordHash').
    passwordHash: { type: String, required: true, select: false },

    // --- Two-factor authentication (TOTP) ---
    mfaEnabled: { type: Boolean, required: true, default: false },
    // AES-256-GCM encrypted secrets (see lib/encryption.ts); never loaded by default.
    mfaSecretEnc: { type: String, select: false },
    // Secret during enrollment, activated only after a first valid code.
    mfaPendingSecretEnc: { type: String, select: false },
    // Last accepted time-step counter: a code can never be used twice (replay protection).
    mfaLastUsedCounter: { type: Number, default: null },

    // --- Bank link (open-banking consent, simulated) ---
    // Random customer reference at the bank; null when no bank is linked.
    bankCustomerId: { type: String, default: null },

    // --- Income corrections (Step 12b): null = use what Kairos detects from the bank ---
    manualIncomeMinor: { type: Number, default: null, min: 0 },
    manualPayday: { type: Number, default: null, min: 1, max: 31 },
  },
  { timestamps: true },
);

export type UserDoc = InferSchemaType<typeof userSchema>;
export const User = model('User', userSchema);
