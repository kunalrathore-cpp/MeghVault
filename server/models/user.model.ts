import { parseStoredProfile } from "../services/storageProvider.service.js";
import { DEFAULT_PREFERENCES, preferenceShape } from "../validators/preferences.validator.js";
import { model, Schema } from "mongoose";
import { generateRandomAvatarSync } from "../services/avatar.service.js";
import type { UserRecord } from "../types/records.js";
import { FREE_PLAN } from "../config/plans.js";
import { assertAllowedEmail } from "../services/emailPolicy.service.js";

const authProviderSchema = new Schema(
  {
    emailAuth: {
      type: Boolean,
      default: false,
    },
    googleAuth: {
      type: String,
      default: null,
    },
    githubAuth: {
      type: String,
      default: null,
    },
  },
  { _id: false }
);

const googleDriveIntegrationSchema = new Schema(
  {
    connected: {
      type: Boolean,
      default: false,
    },
    refreshToken: {
      type: String,
      default: null,
    },
    accessToken: {
      type: String,
      default: null,
    },
    expiryDate: {
      type: Number,
      default: null,
    },
    email: {
      type: String,
      default: null,
    },
  },
  { _id: false }
);

const googlePhotosIntegrationSchema = new Schema(
  {
    connected: {
      type: Boolean,
      default: false,
    },
    refreshToken: {
      type: String,
      default: null,
    },
    accessToken: {
      type: String,
      default: null,
    },
    expiryDate: {
      type: Number,
      default: null,
    },
    email: {
      type: String,
      default: null,
    },
  },
  { _id: false }
);

const githubIntegrationSchema = new Schema(
  {
    connected: {
      type: Boolean,
      default: false,
    },
    accessToken: {
      type: String,
      default: null,
    },
    username: {
      type: String,
      default: null,
    },
    email: {
      type: String,
      default: null,
    },
    avatar: {
      type: String,
      default: null,
    },
    connectedAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
);

const integrationsSchema = new Schema(
  {
    googleDrive: {
      type: googleDriveIntegrationSchema,
      default: () => ({
        connected: false,
        refreshToken: null,
        accessToken: null,
        expiryDate: null,
        email: null,
      }),
    },
    googlePhotos: {
      type: googlePhotosIntegrationSchema,
      default: () => ({
        connected: false,
        refreshToken: null,
        accessToken: null,
        expiryDate: null,
        email: null,
      }),
    },
    github: {
      type: githubIntegrationSchema,
      default: () => ({
        connected: false,
        accessToken: null,
        username: null,
        email: null,
        avatar: null,
        connectedAt: null,
      }),
    },
  },
  { _id: false }
);

const userSchema = new Schema<UserRecord>(
  {
    preferences: {
      type: new Schema(Object.fromEntries(Object.entries(preferenceShape).map(([key, validator]) => [key, {
        type: typeof DEFAULT_PREFERENCES[key] === "boolean" ? Boolean : typeof DEFAULT_PREFERENCES[key] === "number" ? Number : String,
        default: DEFAULT_PREFERENCES[key],
        validate: (value: unknown) => validator.safeParse(value).success,
      }])), { _id: false }),
      default: () => ({ ...DEFAULT_PREFERENCES }),
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/,
        "Please enter a valid email address",
      ],
    },
    name: {
      type: String,
      trim: true,
      default: function () {
        return this.email ? this.email.split("@")[0] : "User";
      },
    },
    profile: {
      type: String,
      trim: true,
      default: null,
    },
    profileImageLastChangedAt: {
      type: Date,
      default: undefined,
    },
    role: {
      type: String,
      enum: {
        values: ["User", "Admin"],
        message: "{VALUE} is not a valid role. Allowed roles are: User, Admin",
      },
      default: "User",
      trim: true,
    },
    authProvider: {
      type: authProviderSchema,
      default: () => ({
        emailAuth: false,
        googleAuth: null,
        githubAuth: null,
      }),
    },
    integrations: {
      type: integrationsSchema,
      default: () => ({
        googleDrive: {
          connected: false,
          refreshToken: null,
          accessToken: null,
          expiryDate: null,
          email: null,
        },
        googlePhotos: {
          connected: false,
          refreshToken: null,
          accessToken: null,
          expiryDate: null,
          email: null,
        },
      }),
    },
    rootDirId: {
      type: Schema.Types.ObjectId,
      required: [true, "Root directory ID is required"],
      ref: "Directory",
    },
    plan: { type: String, enum: [FREE_PLAN.id], default: FREE_PLAN.id, required: true },
    maxUploadSize: {
      type: Schema.Types.BigInt,
      required: true,
      default: FREE_PLAN.uploadInBytes,
      validate: {
        validator: (value: bigint) => value >= 0n && value <= BigInt(Number.MAX_SAFE_INTEGER),
        message: "Upload limit must be a nonnegative safe integer byte count.",
      },
    },
    maxImportBandwidthInBytes: {
      type: Schema.Types.BigInt, required: true, default: FREE_PLAN.importInBytes,
      validate: { validator: (value: bigint) => value >= 0n && value <= BigInt(Number.MAX_SAFE_INTEGER), message: "Import allowance must be a nonnegative safe byte count." },
    },
    maxStorageInBytes: {
      type: Schema.Types.BigInt,
      required: true,
      default: FREE_PLAN.storageInBytes,
      validate: {
        validator: (value: bigint) => value >= 0n && value <= 9223372036854775807n,
        message: "Storage limit must be a nonnegative MongoDB Long byte count.",
      },
    },
  },
  {
    strict: "throw",
    timestamps: true,
  }
);

// Virtual for backward-compatible avatar access (points to profile)
userSchema.virtual("avatar").get(function () {
  return this.profile;
});

// Virtual for backward-compatible googleId access (points to authProvider.googleAuth)
userSchema.virtual("googleId").get(function () {
  return this.authProvider?.googleAuth || null;
});

// Pre-save hook: If profile field is null/empty, set random avatar SVG from Dicebear
userSchema.pre("save", function () {
  if (!this.profile) {
    this.profile = generateRandomAvatarSync(this.email || this._id?.toString());
  }
});

// Queue replaced R2 avatars before updates/deletion. The worker checks references before removal.
for (const operation of ["updateOne", "findOneAndUpdate", "deleteOne", "findOneAndDelete"] as const) {
  userSchema.pre(operation, { query: true, document: false }, async function () {
    const session = this.getOptions().session;
    const query = this.model.findOne(this.getFilter()).select("profile");
    if (session) query.session(session);
    const previous = await query.lean();
    const stored = parseStoredProfile(previous?.profile);
    if (stored) {
      const { key, provider } = stored;
      await this.model.db.db!.collection<{ _id: string }>("profile_cleanup").updateOne({ _id: `${provider}:${key}` }, { $setOnInsert: { key, provider, createdAt: new Date() } }, { upsert: true, session });
    }
  });
}
userSchema.pre("validate", function () {
  if (this.isNew || this.isModified("email")) assertAllowedEmail(this.email);
});
const User = model<UserRecord>("User", userSchema);
export default User;
