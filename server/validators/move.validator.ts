import { z } from "zod";
import {
  objectIdSchema,
  targetDirIdSchema,
  resourceTypeSchema,
} from "./common.validator.js";

const idListSchema = z.string().max(5000).refine((value) => {
  const ids = value.split(",").map((id) => id.trim()).filter(Boolean);
  return ids.length <= 200 && ids.every((id) => objectIdSchema.safeParse(id).success);
}, "Expected at most 200 valid item IDs");
export const folderTreeValidator = { query: z.object({
  excludeDirId: idListSchema.optional(), excludeDirIds: idListSchema.optional(),
}) };

/**
 * Validates unified single item move
 * PATCH /api/items/move
 */
export const moveItemValidator = {
  body: z
    .object({
      itemType: resourceTypeSchema,
      itemId: objectIdSchema,
      targetDirId: targetDirIdSchema,
      conflictResolution: z
        .enum(["rename", "conflict"], {
          error: "conflictResolution must be 'rename' or 'conflict'",
        })
        .optional()
        .default("conflict"),
    })
    .strict(),
};

/**
 * Validates bulk item move
 * POST /api/items/bulk-move
 */
export const bulkMoveValidator = {
  body: z
    .object({
      items: z
        .array(
          z
            .object({
              itemType: resourceTypeSchema,
              itemId: objectIdSchema,
            })
            .strict()
        )
        .min(1, "Items array cannot be empty")
        .max(200, "Cannot move more than 200 items at once"),
      targetDirId: targetDirIdSchema,
      conflictResolution: z
        .enum(["rename", "conflict"])
        .optional()
        .default("rename"),
    })
    .strict(),
};

/**
 * Validates bulk download zip stream query parameters
 * GET /api/items/download-zip
 */
export const downloadBulkValidator = {
  query: z
    .object({
      files: idListSchema.optional(),
      dirs: idListSchema.optional(),
      directories: idListSchema.optional(),
      ticket: z.string().min(1).max(8192).optional(),
      name: z.string().max(150, "Archive name is too long").optional(),
    })
    .refine(
      (data) =>
        (data.files && data.files.trim().length > 0) ||
        (data.dirs && data.dirs.trim().length > 0) ||
        (data.directories && data.directories.trim().length > 0),
      {
        message: "At least one file or directory ID must be provided for download",
      }
    ),
};
