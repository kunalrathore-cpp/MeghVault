import { z } from "zod";
import {
  objectIdSchema,
  targetDirIdSchema,
  safeFilenameSchema,
  accessQuerySchema,
} from "./common.validator.js";
import { folderColorKeys } from "../utils/folderColor.util.js";

/**
 * Validates directory ID parameter (:id)
 */
export const dirIdParamValidator = {
  query: accessQuerySchema,
  params: z.object({
    id: objectIdSchema,
  }),
};

/**
 * Validates parent directory ID parameter (:parentDirId)
 */
export const parentDirIdParamValidator = {
  params: z.object({
    parentDirId: objectIdSchema,
  }),
};

/**
 * Validates directory renaming
 * PATCH /api/directory/:id
 */
export const renameDirValidator = {
  params: z.object({
    id: objectIdSchema,
  }),
  body: z
    .object({
      newDirName: safeFilenameSchema,
    })
    .strict(),
};

/**
 * Validates a folder palette update
 * PATCH /api/directory/:id/color
 */
export const updateDirectoryColorValidator = {
  params: z.object({ id: objectIdSchema }),
  body: z.object({ color: z.enum(folderColorKeys) }).strict(),
};

/**
 * Validates moving a specific directory via direct route
 * PATCH /api/directory/:id/move
 */
export const moveDirValidator = {
  params: z.object({
    id: objectIdSchema,
  }),
  body: z
    .object({
      targetDirId: targetDirIdSchema,
      conflictResolution: z.enum(["rename", "conflict"]).optional().default("conflict"),
    })
    .passthrough(),
};

/**
 * Optional header/body validator for folder creation
 */
export const createDirValidator = {
  params: z
    .object({
      parentDirId: objectIdSchema.optional(),
    })
    .optional(),
  headers: z
    .object({
      dirname: safeFilenameSchema.optional(),
      foldercolor: z.enum(folderColorKeys).optional(),
    })
    .passthrough(),
};
