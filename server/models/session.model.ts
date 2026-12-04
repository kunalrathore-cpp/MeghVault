import { model, Schema } from "mongoose";
import type { SessionRecord } from "../types/records.js";
import { SESSION_MAX_AGE } from "../utils/cookie.util.js";

const sessionSchema = new Schema<SessionRecord>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      required: [true, "UserId is required"],
      ref: "User",
    },
    authMethod: {
      type: String,
      enum: ["email", "google", "github", "unknown"],
      default: "unknown",
    },
    deviceType: {
      type: String,
      enum: ["desktop", "mobile", "tablet", "unknown"],
      default: "unknown",
    },
    browserName: { type: String, maxlength: 48, default: "Unknown browser" },
    browserVersion: { type: String, maxlength: 24, default: "" },
    osName: { type: String, maxlength: 48, default: "Unknown operating system" },
    maskedIpAddress: { type: String, maxlength: 64, default: "Unavailable" },
    lastActiveAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
    createdAt: {
      type: Date,
      default: Date.now,
      expires: SESSION_MAX_AGE / 1000,
    },
  },
  {
    strict: "throw",
  },
);

const Session = model<SessionRecord>("Session", sessionSchema);
export default Session;
