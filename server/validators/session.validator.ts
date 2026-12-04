import { z } from "zod";

export const sessionIdValidator = {
  params: z.object({
    sessionId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid session identifier."),
  }).strict(),
};
