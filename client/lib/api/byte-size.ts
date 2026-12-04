import { z } from "zod";

/** Byte counts arrive as decimal strings for exact BSON Long serialization; legacy APIs may send numbers. */
export const byteSizeSchema = z.union([
  z.number().finite().nonnegative(),
  z.string().regex(/^\d+$/),
]);
