import { safeLogError } from "../utils/safeLogError.util.js";
import { backfillDirectoryAncestors } from "../maintenance/database/backfillDirectoryAncestors.js";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import { folderColorKeys } from "../utils/folderColor.util.js";
import { getPhysicalFileSize } from "../utils/storagePath.util.js";
import { refreshDirectorySizes } from "../utils/directorySize.util.js";
import { DEFAULT_PREFERENCES, preferenceShape } from "../validators/preferences.validator.js";
import { initializeImportSettings } from "../services/importSettings.service.js";
import { SESSION_MAX_AGE } from "../utils/cookie.util.js";

const usersCollectionValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["_id", "email", "rootDirId", "authProvider", "role", "plan", "maxUploadSize", "maxStorageInBytes"],
    properties: {
      _id: { bsonType: "objectId" },
      plan: { bsonType: "string", enum: ["free"], description: "Server-owned subscription plan, independent of authorization role" },
      role: {
        bsonType: "string",
        enum: ["User", "Admin"],
        description: "user authorization role: User or Admin",
      },
      email: {
        bsonType: "string",
        description: "please enter a valid email",
        pattern: "^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$",
      },
      name: {
        bsonType: "string",
        description: "optional display name string",
      },
      profile: {
        bsonType: ["string", "null"],
        description: "user profile avatar URL or SVG string (defaults to null or random SVG)",
      },
      profileImageLastChangedAt: {
        bsonType: "date",
        description: "server timestamp used to enforce profile image change cooldown",
      },
      authProvider: {
        bsonType: "object",
        description: "authentication provider client info",
        required: ["emailAuth"],
        properties: {
          emailAuth: {
            bsonType: "bool",
            description: "true if user authenticated via email OTP",
          },
          googleAuth: {
            bsonType: ["string", "null"],
            description: "Google user subject ID",
          },
          githubAuth: {
            bsonType: ["string", "null"],
            description: "GitHub user ID",
          },
        },
        additionalProperties: false,
      },
      integrations: {
        bsonType: "object",
        description: "connected third-party platform integrations",
        properties: {
          googleDrive: {
            bsonType: "object",
            properties: {
              connected: { bsonType: "bool" },
              refreshToken: { bsonType: ["string", "null"] },
              accessToken: { bsonType: ["string", "null"] },
              expiryDate: { bsonType: ["number", "null"] },
              email: { bsonType: ["string", "null"] },
            },
            additionalProperties: false,
          },
          googlePhotos: {
            bsonType: "object",
            properties: {
              connected: { bsonType: "bool" },
              refreshToken: { bsonType: ["string", "null"] },
              accessToken: { bsonType: ["string", "null"] },
              expiryDate: { bsonType: ["number", "null"] },
              email: { bsonType: ["string", "null"] },
            },
            additionalProperties: false,
          },
        },
        additionalProperties: true,
      },
      rootDirId: { bsonType: "objectId" },
      maxUploadSize: {
        bsonType: "long",
        minimum: 0,
        maximum: Number.MAX_SAFE_INTEGER,
        description: "maximum bytes allowed per uploaded file for this user",
      },
      maxImportBandwidthInBytes: { bsonType: "long", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      maxStorageInBytes: {
        bsonType: "long", minimum: 0,
        description: "maximum total storage bytes allowed for this account",
      },
      preferences: {
        bsonType: "object",
        properties: {
          ...Object.fromEntries(Object.entries(DEFAULT_PREFERENCES).map(([key, value]) => [key,
            typeof value === "boolean" ? { bsonType: "bool" }
              : typeof value === "number" ? { bsonType: "number", minimum: 0, maximum: 100, multipleOf: 1 }
                : { bsonType: "string", enum: (preferenceShape[key] as { options: string[] }).options },
          ])),
          // Retain the existing legacy flag without exposing it through the API.
          showAllActionsDirectly: { bsonType: "bool" },
        },
        additionalProperties: false,
      },
      // Mongoose timestamps are written on every profile update.
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
      __v: { bsonType: ["int", "number"] },
    },
    additionalProperties: false,
  },
};

async function ensureCollectionExists(collectionName: string) {
  const db = mongoose.connection.db;
  if (!db) throw new Error("The database connection is not ready.");

  const exists = await db.listCollections({ name: collectionName }, { nameOnly: true }).hasNext();
  if (exists) return;

  try {
    await db.createCollection(collectionName);
  } catch (error) {
    // Another setup process may have created the collection after the existence check.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 48
    ) {
      return;
    }
    throw error;
  }
}

await connectDB();
const client = mongoose.connection.getClient();

try {
  const db = mongoose.connection.db;
  if (!db) throw new Error("The database connection is not ready.");
  await db.collection("file_thumbnails").createIndex({ checkAt: 1, leaseUntil: 1 });

  await initializeImportSettings();

  // collMod only works after a collection exists. Bootstrap empty collections
  // so the first setup run also works against a brand-new database.
  for (const collectionName of ["users", "directories", "files", "sessions", "otps", "activities"]) {
    await ensureCollectionExists(collectionName);
  }

  const command = "collMod";

  const importProviderProperties = { "google-drive": { bsonType: "bool" }, "google-photos": { bsonType: "bool" }, github: { bsonType: "bool" } };
  await db.command({
    [command]: "application_settings",
    validator: { $jsonSchema: { bsonType: "object", required: ["_id", "enabled", "providers", "message", "revision", "updatedAt", "updatedBy"], properties: {
      _id: { enum: ["cloud-imports"] }, enabled: { bsonType: "bool" },
      providers: { bsonType: "object", required: Object.keys(importProviderProperties), properties: importProviderProperties, additionalProperties: false },
      message: { bsonType: "string", maxLength: 200 }, revision: { bsonType: ["int", "long", "double"], minimum: 0 },
      updatedAt: { bsonType: "date" }, updatedBy: { bsonType: ["objectId", "null"] },
    }, additionalProperties: false } }, validationAction: "error", validationLevel: "strict",
  });

  // User (Passwordless Authentication, OIDC Ready)
  await db.command({
    [command]: "users",
    validator: usersCollectionValidator,
    validationAction: "error",
    validationLevel: "strict",
  });
  // Directories
  // Backfill legacy accounts without replacing limits already configured by an administrator.
  const userLimitMigrations = db.collection<{ _id: string; completedAt: Date }>("schema_migrations");
  if (!(await userLimitMigrations.findOne({ _id: "user-free-plan-v1" }))) {
    await db.collection("users").updateMany({ plan: { $exists: false } }, { $set: { plan: "free" } });
    await userLimitMigrations.updateOne({ _id: "user-free-plan-v1" }, { $set: { completedAt: new Date() } }, { upsert: true });
  }
  if (!(await userLimitMigrations.findOne({ _id: "user-appearance-preferences-v1" }))) {
    await db.collection("users").updateMany({}, [{ $set: {
      preferences: { $mergeObjects: [DEFAULT_PREFERENCES, { $ifNull: ["$preferences", {}] }] },
    } }]);
    await userLimitMigrations.updateOne({ _id: "user-appearance-preferences-v1" }, { $set: { completedAt: new Date() } }, { upsert: true });
  }
  await db.collection("preference_rate_limits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("api_rate_limits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("api_throttle_leases").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("storage_deletion_jobs").createIndex({ createdAt: 1 });
  await db.collection("security_state").updateOne({ _id: "admin-membership" } as any, { $setOnInsert: { revision: 0 } }, { upsert: true });
  await db.collection("session_management_limits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("signup_rate_limits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("turnstile_redemptions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("import_bandwidth_counters").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  if (!(await userLimitMigrations.findOne({ _id: "user-import-bandwidth-v1" }))) {
    await db.collection("users").updateMany({ maxImportBandwidthInBytes: { $exists: false } }, [{ $set: { maxImportBandwidthInBytes: { $toLong: 1073741824 } } }]);
    await userLimitMigrations.updateOne({ _id: "user-import-bandwidth-v1" }, { $set: { completedAt: new Date() } }, { upsert: true });
  }
  if (!(await userLimitMigrations.findOne({ _id: "user-storage-limit-v1" }))) {
    await db.collection("users").updateMany(
      { maxStorageInBytes: { $exists: false } },
      [{ $set: {
        maxStorageInBytes: { $toLong: 1073741824 },
        maxUploadSize: { $ifNull: ["$maxUploadSize", { $toLong: 314572800 }] },
      } }],
    );
    await userLimitMigrations.updateOne(
      { _id: "user-storage-limit-v1" }, { $set: { completedAt: new Date() } }, { upsert: true },
    );
  }
  await ensureCollectionExists("storage_reservations");
  await db.collection("storage_reservations").createIndex({ userId: 1, expiresAt: 1 });
  await db.collection("storage_reservations").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("activities").createIndex({ resourceType: 1, resourceId: 1 });
  if (!(await userLimitMigrations.findOne({ _id: "user-upload-limit-v1" }))) {
    await db.collection("users").updateMany(
      { maxUploadSize: { $exists: false } },
      [{ $set: { maxUploadSize: { $toLong: 314572800 } } }],
    );
    await userLimitMigrations.updateOne(
      { _id: "user-upload-limit-v1" },
      { $set: { completedAt: new Date() } },
      { upsert: true },
    );
  }

  await db.command({
    [command]: "directories",
    validator: {
      $jsonSchema: {
        bsonType: "object",
        required: ["_id", "name", "userId", "parentDirId"],
        properties: {
          _id: {
            bsonType: "objectId",
          },
          name: {
            bsonType: "string",
          },
          userId: {
            bsonType: "objectId",
          },
          parentDirId: {
            bsonType: ["objectId", "null"],
          },
          ancestors: { bsonType: "array", items: { bsonType: "objectId" }, uniqueItems: true },
          size: {
            bsonType: "long",
            minimum: 0,
            description: "recursive directory size in bytes",
          },
          source: {
            bsonType: "string",
            enum: [
              "meghvault",
              "google-drive",
              "google-photos",
              "github",
              "instagram",
            ],
            description: "platform source owner",
          },
          color: {
            bsonType: "string",
            enum: [...folderColorKeys],
            description: "folder icon palette value",
          },
          isTrashed: {
            bsonType: "bool",
            description: "true if directory is in trash",
          },
          trashedAt: {
            bsonType: ["date", "null"],
            description: "timestamp when directory was moved to trash",
          },
          trashedDirectly: {
            bsonType: "bool",
            description: "true if user directly trashed this directory",
          },
          originalParentDirId: {
            bsonType: ["objectId", "null"],
            description: "original parent directory id before trashing",
          },
          createdAt: { bsonType: "date" },
          updatedAt: { bsonType: "date" },
          __v: { bsonType: ["int", "number"] },
        },
        additionalProperties: false,
      },
    },
    validationAction: "error",
    validationLevel: "strict",
  });

  const hierarchyMigrations = db.collection<{ _id: string; completedAt: Date }>("schema_migrations");
  if (!await hierarchyMigrations.findOne({ _id: "directory-ancestors-v1" })) {
    await backfillDirectoryAncestors();
    await hierarchyMigrations.insertOne({ _id: "directory-ancestors-v1", completedAt: new Date() });
  }
  const directoryInfo = await db.listCollections({ name: "directories" }).next();
  if (!directoryInfo || !("options" in directoryInfo)) throw new Error("Directory collection metadata is unavailable.");
  const directoryValidator = directoryInfo.options.validator;
  directoryValidator.$jsonSchema.required.push("ancestors");
  await db.command({ collMod: "directories", validator: directoryValidator });
  await db.collection("directories").createIndex({ userId: 1, ancestors: 1 });
  await db.collection("directories").createIndex({ ancestors: 1 });

  // Files
  await db.command({
    [command]: "files",
    validator: {
      $jsonSchema: {
        bsonType: "object",
        required: ["_id", "name", "extension", "userId", "parentDirId"],
        properties: {
          _id: {
            bsonType: "objectId",
          },
          name: {
            bsonType: "string",
          },
          extension: {
            bsonType: "string",
          },
          userId: {
            bsonType: "objectId",
          },
          parentDirId: {
            bsonType: "objectId",
          },
          source: {
            bsonType: "string",
            enum: [
              "meghvault",
              "google-drive",
              "google-photos",
              "github",
              "instagram",
            ],
            description: "platform source owner",
          },
          isTrashed: {
            bsonType: "bool",
            description: "true if file is in trash",
          },
          trashedAt: {
            bsonType: ["date", "null"],
            description: "timestamp when file was moved to trash",
          },
          trashedDirectly: {
            bsonType: "bool",
            description: "true if user directly trashed this file",
          },
          originalParentDirId: {
            bsonType: ["objectId", "null"],
            description: "original parent directory id before trashing",
          },
          storageKey: { bsonType: "string" },
          storageProvider: { enum: ["r2"] },
          size: {
            bsonType: ["long", "null"],
            minimum: 0,
            description: "optional physical file size in bytes",
          },
          createdAt: { bsonType: "date" },
          updatedAt: { bsonType: "date" },
          __v: { bsonType: ["int", "number"] },
        },
        additionalProperties: false,
      },
    },
    validationAction: "error",
    validationLevel: "strict",
  });

  // Sessions
  await db.command({
    collMod: "sessions",
    validator: {
      $jsonSchema: {
        bsonType: "object",
        required: ["_id", "userId", "createdAt"],
        properties: {
          _id: {
            bsonType: "objectId",
          },
          userId: {
            bsonType: "objectId",
            description: "userId must be an ObjectId and is required",
          },
          authMethod: { bsonType: "string", enum: ["email", "google", "github", "unknown"] },
          deviceType: { bsonType: "string", enum: ["desktop", "mobile", "tablet", "unknown"] },
          browserName: { bsonType: "string", maxLength: 48 },
          browserVersion: { bsonType: "string", maxLength: 24 },
          osName: { bsonType: "string", maxLength: 48 },
          maskedIpAddress: { bsonType: "string", maxLength: 64 },
          lastActiveAt: { bsonType: "date" },
          expiresAt: { bsonType: "date" },
          createdAt: {
            bsonType: "date",
            description: "createdAt must be a valid date and is required",
          },
          __v: {
            bsonType: ["int", "number"],
          },
        },
        additionalProperties: false,
      },
    },
    validationAction: "error",
    validationLevel: "strict",
  });
  await db.collection("sessions").createIndex({ userId: 1, lastActiveAt: -1, createdAt: -1 });
  // createIndex cannot change an existing TTL duration; update it in place.
  const sessionTtlIndex = (await db.collection("sessions").indexes()).find(
    (index) => Object.keys(index.key).length === 1 && index.key.createdAt === 1,
  );
  if (sessionTtlIndex) {
    await db.command({ collMod: "sessions", index: { name: sessionTtlIndex.name, expireAfterSeconds: SESSION_MAX_AGE / 1000 } });
  } else {
    await db.collection("sessions").createIndex({ createdAt: 1 }, { expireAfterSeconds: SESSION_MAX_AGE / 1000 });
  }

  // OTP
  await db.command({
    collMod: "otps",
    validator: {
      $jsonSchema: {
        bsonType: "object",
        required: ["_id", "email", "otp", "createdAt"],
        properties: {
          _id: {
            bsonType: "objectId",
          },
          email: {
            bsonType: "string",
            pattern: "^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$",
            description: "email must be a valid email string and is required",
          },
          otp: {
            bsonType: "string",
            description: "otp must be a string and is required",
          },
          createdAt: {
            bsonType: "date",
            description: "createdAt must be a valid date and is required",
          },
          attempts: {
            bsonType: ["int", "long", "double"],
            minimum: 0,
            maximum: 5,
            description: "number of failed verification attempts for this code",
          },
          __v: {
            bsonType: ["int", "number"],
          },
        },
        additionalProperties: false,
      },
    },
    validationAction: "error",
    validationLevel: "strict",
  });

  // Activities (Audit Trail & Recent Activity Feed)
  await db.command({
    collMod: "activities",
    validator: {
      $jsonSchema: {
        bsonType: "object",
        required: ["_id", "userId", "resourceType", "resourceId", "action", "createdAt"],
        properties: {
          _id: {
            bsonType: "objectId",
          },
          userId: {
            bsonType: "objectId",
          },
          resourceType: {
            bsonType: "string",
            enum: ["file", "directory"],
          },
          resourceId: {
            bsonType: "objectId",
          },
          action: {
            bsonType: "string",
            enum: [
              "upload",
              "view",
              "download",
              "rename",
              "share",
              "star",
              "restore",
              "trash",
              "import",
              "move",
              // Folder color changes are part of the standard activity schema setup.
              "color",
            ],
          },
          details: {
            bsonType: "object",
            properties: {
              name: { bsonType: ["string", "null"] },
              previousName: { bsonType: ["string", "null"] },
              sharedWithEmail: { bsonType: ["string", "null"] },
              extension: { bsonType: ["string", "null"] },
              size: { bsonType: ["int", "number", "null"] },
              source: { bsonType: ["string", "null"] },
              fromDirectoryName: { bsonType: ["string", "null"] },
              toDirectoryName: { bsonType: ["string", "null"] },
              folderColor: { bsonType: "string", enum: [...folderColorKeys] },
              previousFolderColor: { bsonType: "string", enum: [...folderColorKeys] },
            },
            additionalProperties: true,
          },
          createdAt: {
            bsonType: "date",
          },
          __v: {
            bsonType: ["int", "number"],
          },
        },
        additionalProperties: false,
      },
    },
    validationAction: "error",
    validationLevel: "strict",
  });

  // Create high-performance compound & 24h TTL indexes on activities
  const activitiesColl = db.collection("activities");
  await activitiesColl.createIndex(
    { createdAt: 1 },
    { expireAfterSeconds: 24 * 60 * 60 }
  );
  await activitiesColl.createIndex({ userId: 1, createdAt: -1 });
  await activitiesColl.createIndex({ userId: 1, resourceId: 1, action: 1, createdAt: -1 });

  // Upgrade existing records once. Cursors keep memory bounded for large drives.
  const migrations = db.collection<{ _id: string; completedAt: Date }>("schema_migrations");
  const migrationId = "directory-size-long-v2";
  if (!(await migrations.findOne({ _id: migrationId }))) {
    const files = db.collection("files");
    const directories = db.collection("directories");
    const hasCachedFolderSizes = Boolean(await migrations.findOne({ _id: "directory-size-v1" }));
    for await (const file of files.find(
      { $or: [{ size: { $exists: false } }, { size: null }] },
      { projection: { _id: 1, extension: 1 } },
    )) {
      const size = getPhysicalFileSize(file._id, file.extension ?? "");
      await files.updateOne(
        { _id: file._id },
        [{ $set: { size: { $toLong: size } } }],
      );
    }
    await files.updateMany(
      { size: { $type: "number" } },
      [{ $set: { size: { $toLong: "$size" } } }],
    );
    await directories.updateMany(
      { size: { $type: "number" } },
      [{ $set: { size: { $toLong: "$size" } } }],
    );
    // Existing installs already rebuilt folder totals in v1; only rebuild all
    // folders when upgrading from a database without that cached-size pass.
    if (!hasCachedFolderSizes) {
      for await (const directory of directories.find({}, { projection: { _id: 1 } })) {
        await refreshDirectorySizes(directory._id);
      }
    }
    await migrations.updateOne(
      { _id: migrationId },
      { $set: { completedAt: new Date() } },
      { upsert: true },
    );
  }
  await db.collection("upload_sessions").createIndex({ actorId: 1, status: 1, expiresAt: 1 });
  await db.collection("storage_write_intents").createIndex({ expiresAt: 1 });
  await db.collection("upload_sessions").createIndex({ expiresAt: 1, cleanedAt: 1 });
  await db.collection("upload_sessions").createIndex({ cleanedAt: 1 }, { expireAfterSeconds: 604800 });
  const trashMigration = "retained-trash-storage-v1";
  if (!(await migrations.findOne({ _id: trashMigration }))) {
    for await (const directory of db.collection("directories").find({}, { projection: { _id: 1 } })) {
      await refreshDirectorySizes(directory._id);
    }
    await migrations.updateOne({ _id: trashMigration }, { $set: { completedAt: new Date() } }, { upsert: true });
  }
  console.log("Database validators and indexes synchronized.");
} catch (err) {
  console.error("Error setting up the database", safeLogError(err));
  process.exitCode = 1;
} finally {
  await client.close();
}


