import { recordProvider } from "../services/storageProvider.service.js";
import { model, Schema } from "mongoose";
import type { FileRecord } from "../types/records.js";
import { attachDirectorySizeHooks } from "../utils/directorySize.util.js";
import { deleteObject } from "../services/objectStorage.service.js";

const fileSchema = new Schema<FileRecord>(
  {
    storageKey: { type: String },
    storageProvider: { type: String, enum: ["r2"] },
    name: {
      type: String,
      required: true,
    },
    extension: {
      type: String,
      default: "",
    },
    size: { type: Schema.Types.BigInt, default: 0n },
    userId: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: "User",
    },
    parentDirId: {
      type: Schema.Types.ObjectId,
      required: true,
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

// High performance compound indexes for fast active drive queries and trash retrieval
fileSchema.index({ parentDirId: 1, isTrashed: 1 });
fileSchema.index({ userId: 1, isTrashed: 1, trashedDirectly: 1, trashedAt: -1 });
attachDirectorySizeHooks(fileSchema, "file");

// Covers rollback/cascade paths too: a failed storage delete must retain metadata and charged bytes.
for (const operation of ["deleteOne", "deleteMany", "findOneAndDelete"] as const) {
  fileSchema.pre(operation, { query: true, document: false }, async function () {
    const query = this.model.find(this.getFilter()).select("storageKey storageProvider");
    const session = this.getOptions().session;
    if (session) query.session(session);
    for await (const file of query.cursor()) {
      if (file.storageKey) await deleteObject(file.storageKey, { provider: recordProvider(file.storageProvider) });
      await this.model.db.db!.collection("file_thumbnails").updateOne({ _id: file._id }, { $set: { checkAt: new Date(0) } }, { ...(session ? { session } : {}) });
    }
  });
}

const File = model<FileRecord>("File", fileSchema);
export default File;
