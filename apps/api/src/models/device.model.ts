import { Schema, model, type InferSchemaType } from 'mongoose';

/** A device trusted by one user, registered only after a fully successful authentication. */
const deviceSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  // SHA-256 of the browser's random device identifier (never the identifier itself).
  deviceIdHash: { type: String, required: true },
  browser: { type: String, required: true },
  os: { type: String, required: true },
  firstSeenAt: { type: Date, required: true },
  lastSeenAt: { type: Date, required: true },
  // No default: created and incremented by $inc during upserts (a default would conflict).
  seenCount: { type: Number, required: true },
});

// Trust is per user: the same physical device used by two accounts gives two entries.
deviceSchema.index({ userId: 1, deviceIdHash: 1 }, { unique: true });

export type DeviceDoc = InferSchemaType<typeof deviceSchema>;
export const Device = model('Device', deviceSchema);
