import { z } from "zod";
import { objectIdSchema, resourceTypeSchema, accessQuerySchema } from "./common.validator.js";

/**
 * Validates resource details inspect query
 * GET /api/details/:resourceType/:id
 */
export const resourceDetailsParamValidator = {
  query: accessQuerySchema,
  params: z.object({
    resourceType: resourceTypeSchema,
    id: objectIdSchema,
  }),
};
