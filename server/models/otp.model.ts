import { model, Schema } from "mongoose";
import type { OtpRecord } from "../types/records.js";

const otpSchema = new Schema<OtpRecord>(
  {
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true
    },
    otp: {
      type: String,
      required: [true, "OTP is required"],
      trim: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      expires: 60 * 3, // 3 minutes TTL
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
  },
  {
    strict: "throw",
  }
);

const OTP = model<OtpRecord>("OTP", otpSchema);
export default OTP;
