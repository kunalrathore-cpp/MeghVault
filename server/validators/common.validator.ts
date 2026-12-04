import { z } from "zod";

/**
 * 24-character hexadecimal MongoDB ObjectId validator.
 * Rejects any non-string, object-injection payload, or malformed hex sequence.
 */
export const objectIdSchema = z
  .string({
    error: (issue) => issue.input === undefined ? "ID is required" : "ID must be a string",
  })
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid ObjectId format (must be 24-character hexadecimal)");

/**
 * Target directory identifier which can be a valid ObjectId, the literal "root", or null.
 */
export const targetDirIdSchema = z
  .union([
    objectIdSchema,
    z.literal("root"),
    z.literal(""),
    z.null(),
  ])
  .optional();

/**
 * Resource type discriminator: strictly "file" or "directory".
 */
export const resourceTypeSchema = z.enum(["file", "directory"], {
  error: "resourceType must be either 'file' or 'directory'",
});

/**
 * Strict file or directory name schema.
 * Disallows path traversal characters, illegal file system characters, and blank spaces.
 */
export const safeFilenameSchema = z
  .string({
    error: (issue) => issue.input === undefined ? "Name is required" : "Name must be a string",
  })
  .trim()
  .min(1, "Name cannot be empty")
  .max(255, "Name cannot exceed 255 characters")
  .refine(
    (name) => !/[<>:"/\\|?*\x00-\x1F]/.test(name),
    "Name contains illegal characters (< > : \" / \\ | ? *)"
  )
  .refine((name) => name !== "." && name !== "..", "Name cannot be a dot path");

// Opaque access credentials must retain their exact bytes.
export const accessQuerySchema = z.object({
  ticket: z.string().min(1).max(8192).optional(),
  shareToken: z.string().min(1).max(2048).optional(),
  action: z.enum(["download", "view"]).optional(),
  accessUrl: z.enum(["true", "false"]).optional(),
  streamFilename: z.string().max(255).optional(),
});

/**
 * Clean email schema: trimmed, lowercased, and RFC-compliant.
 */
export const emailSchema = z
  .string({
    error: (issue) => issue.input === undefined ? "Email is required" : "Email must be a string",
  })
  .trim()
  .toLowerCase()
  .email("Please enter a valid email address")
  .max(254, "Email cannot exceed 254 characters");

/**
 * Numeric six-digit one-time code schema.
 */
export const otpSchema = z
  .string({
    error: (issue) => issue.input === undefined ? "Verification code is required" : "Verification code must be a string",
  })
  .trim()
  .regex(/^\d{6}$/, "Verification code must be a 6 digit number");

/**
 * Pagination & list query schema.
 */
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(20),
});
