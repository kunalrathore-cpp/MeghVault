import { z } from "zod";
import { objectIdSchema, safeFilenameSchema } from "./common.validator.js";

/**
 * Validates admin user ID param (:userId)
 */
export const adminUserIdParamValidator = {
  params: z.object({
    userId: objectIdSchema,
  }),
};

/**
 * Validates admin user listing query
 * GET /api/admin/users
 */
export const adminUserListQueryValidator = {
  query: z.object({
    filter: z.enum(["all", "admins", "active"]).optional(),
    search: z.string().max(100).optional(),
  }),
};

/** Paginated Admin client listing. The legacy /users query remains available. */
export const adminUserPageQueryValidator = {
  query: z.object({
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(8),
    role: z.enum(["all", "Admin", "User"]).default("all"),
    status: z.enum(["all", "active", "inactive"]).default("all"),
    search: z.string().trim().max(100).default(""),
  }),
};

/**
 * Validates admin user storage inspect
 * GET /api/admin/users/:userId/storage
 */
export const adminUserStorageValidator = {
  params: z.object({
    userId: objectIdSchema,
  }),
  query: z.object({
    dirId: objectIdSchema.optional(),
  }),
};

export const adminCreateFolderValidator = {
  params: z.object({ userId: objectIdSchema }),
  body: z.object({ name: safeFilenameSchema, parentId: objectIdSchema.nullable().optional() }).strict(),
};

/**
 * Validates user role update by admin
 * PATCH /api/admin/users/:userId/role
 */
export const adminUpdateUserRoleValidator = {
  params: z.object({
    userId: objectIdSchema,
  }),
  body: z
    .object({
      role: z.enum(["Admin", "User"], {
        error: "Role must be 'Admin' or 'User'",
      }),
    })
    .strict(),
};
