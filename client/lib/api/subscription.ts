import { z } from "zod";
import { getApiBaseUrl } from "@/lib/auth/config";
import { readApiErrorMessage } from "./api-error";

const bytes = z.string().regex(/^\d+$/);
const subscriptionSchema = z.object({ subscription: z.object({
  plan: z.literal("free"), name: z.literal("Free"), priceInRupees: z.literal(0),
  account: z.object({ id: z.string().min(1), email: z.string().email() }),
  limits: z.object({ storageInBytes: bytes, uploadInBytes: bytes, importInBytes: bytes, importCycleDays: z.number().int().positive(), profileImageInBytes: bytes, profileImageCooldownSeconds: z.number().positive(), maxSessions: z.number().int().positive() }),
  features: z.array(z.object({ id: z.string(), title: z.string(), description: z.string() })),
}) });
export async function getSubscription(signal?: AbortSignal) {
  const base = getApiBaseUrl();
  if (!base) throw new Error("The account service is not configured.");
  const response = await fetch(`${base}/user/subscription`, { credentials: "include", cache: "no-store", headers: { Accept: "application/json" }, signal });
  if (!response.ok) throw new Error(await readApiErrorMessage(response, "Could not load your subscription."));
  return subscriptionSchema.parse(await response.json()).subscription;
}
