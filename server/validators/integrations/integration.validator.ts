import { z } from "zod";
import { targetDirIdSchema } from "../common.validator.js";

const providerId = z.string().min(1).max(1024);
const pageToken = z.string().min(1).max(8192).optional();
export const googleDriveListValidator = { query: z.object({
  folderId: providerId.optional().default("root"),
  search: z.string().max(256).optional().default(""),
  pageToken,
}) };
export const googlePhotosAlbumsValidator = { query: z.object({ pageToken }) };
export const googlePhotosMediaValidator = { query: z.object({
  albumId: providerId.optional(), pageToken,
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(100),
}) };
export const githubRepositoryListValidator = { query: z.object({
  page: z.coerce.number().int().min(1).max(10000).optional().default(1),
  perPage: z.coerce.number().int().min(1).max(100).optional().default(100),
  type: z.enum(["all", "public", "private", "forks", "sources"]).optional().default("all"),
  search: z.string().trim().max(120).optional().default(""),
}) };

/**
 * Validates Google Drive items import payload
 * POST /api/google-drive/import
 */
export const googleDriveImportValidator = {
  body: z
    .object({
      items: z
        .array(
          z
            .object({
              id: providerId,
              name: z.string().min(1).max(255),
              mimeType: z.string().max(255).optional(),
            })
            .passthrough()
        )
        .min(1, "No items provided for import").max(200),
      targetDirId: targetDirIdSchema,
    })
    .passthrough(),
};

/**
 * Validates Google Photos items import payload
 * POST /api/google-photos/import
 */
export const googlePhotosImportValidator = {
  body: z
    .object({
      items: z
        .array(
          z
            .object({
              id: providerId,
              filename: z.string().max(255).optional(),
              baseUrl: z.string().max(8192).url().optional(),
              mimeType: z.string().max(255).optional(),
            })
            .passthrough()
        )
        .min(1, "No items provided for import").max(200),
      targetDirId: targetDirIdSchema,
    })
    .passthrough(),
};

/**
 * Validates Google Photos picker session ID param
 * GET /api/google-photos/picker-session/:sessionId/status
 */
export const googlePhotosPickerSessionValidator = {
  query: z.object({ pageToken }),
  params: z.object({
    sessionId: z.string().trim().min(1, "Session ID is required").max(1024).regex(/^(?:sessions\/)?[\w-][\w.-]*$/),
  }),
};

/**
 * Validates GitHub repository import payload
 * POST /api/github/import
 */
export const githubImportValidator = {
  body: z
    .object({
      repos: z
        .array(
          z
            .object({
              name: z.string().trim().max(256).optional(),
              repo: z.string().trim().max(256).optional(),
              owner: z
                .union([
                  z.string().trim().min(1).max(256),
                  z.object({ login: z.string().trim().min(1).max(256) }),
                ])
                .optional(),
              branch: z.string().trim().max(256).optional(),
              defaultBranch: z.string().trim().max(256).optional(),
              fullName: z.string().trim().max(256).optional(),
              format: z.enum(["folder", "zip"]).optional(),
            })
            .passthrough()
            .refine(
              (r) => Boolean(r.repo || r.name),
              "Repository name (repo or name) is required"
            )
        )
        .min(1, "No repositories provided for import").max(200),
      targetDirId: targetDirIdSchema,
      format: z.enum(["folder", "zip"]).optional().default("folder"),
    })
    .passthrough(),
};

/**
 * Validates GitHub repository branch lookup
 * GET /api/github/repos/:owner/:repo/branches
 */
export const githubBranchParamValidator = {
  params: z.object({
    owner: z.string().trim().min(1, "Owner is required").max(256),
    repo: z.string().trim().min(1, "Repo is required").max(256),
  }),
};
