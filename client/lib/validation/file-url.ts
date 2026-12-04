import { z } from "zod";

/** Private reads must stay on the authenticated API origin, including in new tabs. */
export function resolveFileUrl(value: unknown, apiBase: string): string {
  return z.string().min(1).max(16384).transform((url, ctx) => {
    try {
      const target = new URL(url, apiBase);
      const api = new URL(apiBase);
      if (target.username || target.password || target.origin !== api.origin ||
          (target.protocol !== "https:" && !(target.protocol === "http:" && target.origin === api.origin))) {
        throw new Error("Unsafe file URL");
      }
      return target.href;
    } catch {
      ctx.addIssue({ code: "custom", message: "The file service returned an unsafe URL." });
      return z.NEVER;
    }
  }).parse(value);
}
