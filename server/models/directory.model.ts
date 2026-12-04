import { attachHierarchyHooks, attachHierarchyCommitHooks } from "../utils/directoryHierarchy.util.js";
import { model, Schema } from "mongoose";
import type { DirectoryRecord } from "../types/records.js";
import { assignRandomFolderColor, folderColorKeys } from "../utils/folderColor.util.js";
import { attachDirectorySizeHooks } from "../utils/directorySize.util.js";

const directorySchema = new Schema<DirectoryRecord>(
  {
    name: {
      type: String,
      required: true,
    },
    ancestors: { type: [Schema.Types.ObjectId], default: [], required: true },
    size: { type: Schema.Types.BigInt, default: 0n },
    userId: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: "User",
    },
    parentDirId: {
      type: Schema.Types.ObjectId,
      default: null,
      ref: "Directory",
    },
    source: {
      type: String,
      enum: [
        "meghvault",
        "google-drive",
        "google-photos",
        "github",
        "instagram",
      ],
      default: "meghvault",
    },
    color: {
      type: String,
      enum: [...folderColorKeys],
      default: () => assignRandomFolderColor(),
    },
    isTrashed: {
      type: Boolean,
      default: false,
    },
    trashedAt: {
      type: Date,
      default: null,
    },
    trashedDirectly: {
      type: Boolean,
      default: false,
    },
    originalParentDirId: {
      type: Schema.Types.ObjectId,
      ref: "Directory",
      default: null,
    },
  },
  {
    strict: "throw",
    timestamps: true,
  }
);

// High performance compound indexes for fast active hierarchy and trash queries
directorySchema.index({ parentDirId: 1, isTrashed: 1 });
directorySchema.index({ userId: 1, isTrashed: 1, trashedDirectly: 1, trashedAt: -1 });
directorySchema.index({ userId: 1, ancestors: 1 });
directorySchema.index({ ancestors: 1 });
attachHierarchyHooks(directorySchema);
attachDirectorySizeHooks(directorySchema, "directory");
attachHierarchyCommitHooks(directorySchema);

const Directory = model<DirectoryRecord>("Directory", directorySchema);
export default Directory;
