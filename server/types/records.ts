import type { Types } from "mongoose";
import type { FolderColor } from "../utils/folderColor.util.js";

export type CloudSource =
  | "meghvault"
  | "google-drive"
  | "google-photos"
  | "github"
  | "instagram";

export interface FileRecord {
  storageKey?: string;
  storageProvider?: "r2";
  _id: Types.ObjectId;
  name: string;
  extension: string;
  userId: Types.ObjectId;
  parentDirId: Types.ObjectId;
  source?: CloudSource;
  isTrashed?: boolean;
  trashedAt?: Date | null;
  trashedDirectly?: boolean;
  originalParentDirId?: Types.ObjectId | null;
  /** Optional values can exist in legacy records or be populated by API projections. */
  createdAt?: Date;
  updatedAt?: Date;
  size?: bigint | null;
  isPasswordProtected?: boolean;
}

export interface DirectoryRecord {
  /** Ordered root-to-parent IDs; excludes this directory. Account roots use []. */
  ancestors: Types.ObjectId[];
  _id: Types.ObjectId;
  name: string;
  size?: bigint;
  extension?: string;
  isPasswordProtected?: boolean;
  userId: Types.ObjectId;
  parentDirId?: Types.ObjectId | null;
  source?: CloudSource;
  color?: FolderColor;
  isTrashed?: boolean;
  trashedAt?: Date | null;
  trashedDirectly?: boolean;
  originalParentDirId?: Types.ObjectId | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface UserAuthProvider {
  emailAuth: boolean;
  googleAuth: string | null;
  githubAuth: string | null;
}

export interface UserIntegrations {
  googleDrive?: {
    connected: boolean;
    refreshToken: string | null;
    accessToken: string | null;
    expiryDate: number | null;
    email: string | null;
  };
  googlePhotos?: {
    connected: boolean;
    refreshToken: string | null;
    accessToken: string | null;
    expiryDate: number | null;
    email: string | null;
  };
  github?: {
    connected: boolean;
    accessToken: string | null;
    username: string | null;
    email: string | null;
    avatar: string | null;
    connectedAt: Date | null;
  };
}

export interface UserRecord {
  plan?: "free";
  preferences?: import("../validators/preferences.validator.js").UserPreferences;
  _id: Types.ObjectId;
  maxUploadSize: bigint;
  maxStorageInBytes: bigint;
  maxImportBandwidthInBytes?: bigint;
  email: string;
  name?: string;
  profile?: string | null;
  profileImageLastChangedAt?: Date;
  role: "User" | "Admin";
  authProvider: UserAuthProvider;
  integrations?: UserIntegrations;
  rootDirId: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ShareCollaborator {
  userId: Types.ObjectId;
  name: string;
  email: string;
  avatar?: string | null;
  role: "viewer" | "collaborator";
  addedAt: Date;
  status?: string;
}

export interface ShareLinkSettings {
  isEnabled: boolean;
  shareToken: string | null;
  visibility: "public" | "restricted";
  expiresAt: Date | null;
  allowDownload: boolean;
  isPasswordProtected: boolean;
  passwordHash: string | null;
}

export interface ShareRecord {
  _id: Types.ObjectId;
  resourceType: "file" | "directory";
  resourceId: Types.ObjectId;
  ownerId: Types.ObjectId;
  collaborators: ShareCollaborator[];
  linkSettings: ShareLinkSettings;
  /** Legacy API projection still reads this optional field. */
  publicLink?: { enabled?: boolean; role?: string; token?: string };
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ActivityRecord {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  resourceType: "file" | "directory";
  resourceId: Types.ObjectId;
  action:
    | "upload"
    | "view"
    | "download"
    | "rename"
    | "share"
    | "star"
    | "restore"
    | "trash"
    | "import"
    | "move"
    | "color";
  details?: {
    name?: string;
    previousName?: string | null;
    sharedWithEmail?: string | null;
    extension?: string;
    size?: number;
    source?: string;
    fromDirectoryName?: string | null;
    toDirectoryName?: string | null;
    folderColor?: FolderColor;
    previousFolderColor?: FolderColor;
  };
  createdAt?: Date;
}

export interface StarredRecord {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  resourceType: "file" | "directory";
  resourceId: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface SessionRecord {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  createdAt: Date;
  authMethod?: "email" | "google" | "github" | "unknown";
  deviceType?: "desktop" | "mobile" | "tablet" | "unknown";
  browserName?: string;
  browserVersion?: string;
  osName?: string;
  maskedIpAddress?: string;
  lastActiveAt?: Date;
  expiresAt?: Date;
}

export interface OtpRecord {
  _id: Types.ObjectId;
  email: string;
  otp: string;
  createdAt: Date;
  attempts: number;
}
