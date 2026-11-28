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
  },
  { timestamps: true },
);

export type UserDoc = InferSchemaType<typeof userSchema>;
export const User = model('User', userSchema);
