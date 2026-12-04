import { getApiBaseUrl } from "@/lib/auth/config";
import { apiErrorMessageFromPayload } from "@/lib/api/api-error";
import { z } from "zod";

const partSchema = z.object({ number: z.number().int().positive(), size: z.number().int().positive(), url: z.url({ protocol: /^https$/ }) });
const permissionSchema = z.object({ sessionId: z.string(), protocol: z.literal("multipart"), partSize: z.number().int().positive(), parts: z.array(partSchema) });
type Options = { signal?: AbortSignal; targetUserId?: string; onProgress?: (progress: { loaded: number; total: number; percent: number }) => void };
class UploadControlError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
async function control(path: string, body: unknown, signal?: AbortSignal) {
  const response = await fetch(`${getApiBaseUrl()}/file/uploads/${path}`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal, cache: "no-store" });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new UploadControlError(response.status, apiErrorMessageFromPayload(response.status, data, "The upload could not be completed."));
  return data;
}
export async function directUpload(file: Blob, name: string, parentId: string | null, purpose: "file" | "profile", options: Options = {}) {
  const permission = permissionSchema.parse(await control("initiate", { name, size: file.size, parentId, purpose, contentType: file.type || "application/octet-stream", targetUserId: options.targetUserId }, options.signal));
  let transferred = false;
  try {
    const partSize = permission.partSize;
    const parts = [...permission.parts];
    if (parts.reduce((sum, part) => sum + part.size, 0) !== file.size || parts.some((part, index) => part.number !== index + 1 || part.size !== Math.min(permission.partSize, file.size - index * permission.partSize))) {
      throw new Error("The upload permission does not match this file.");
    }
    const loaded = new Map<number, number>();
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    options.signal?.addEventListener("abort", onAbort, { once: true });
    if (options.signal?.aborted) controller.abort();
    let cursor = 0;
    async function worker() {
      while (cursor < parts.length) {
        controller.signal.throwIfAborted();
        const index = cursor++;
        let part = parts[index];
        for (let attempt = 0; ; attempt++) {
          try {
            await putPart(part.url, file.slice(index * partSize, index * partSize + part.size), controller.signal, (bytes) => {
              loaded.set(index, bytes);
              const totalLoaded = [...loaded.values()].reduce((sum, amount) => sum + amount, 0);
              options.onProgress?.({ loaded: totalLoaded, total: file.size, percent: Math.min(99, Math.floor(totalLoaded / file.size * 100)) });
            });
            loaded.set(index, part.size);
            break;
          } catch (error) {
            if (controller.signal.aborted || attempt >= 1 || !(error instanceof TypeError || error instanceof UploadControlError && error.status === 403)) throw error;
            const fresh = z.array(partSchema).parse(await control(`${permission.sessionId}/parts`, {}, controller.signal));
            part = fresh[index];
            if (!part || part.number !== index + 1) throw new Error("The upload permission expired.");
          }
        }
      }
    }
    try {
      await Promise.all(Array.from({ length: Math.min(2, parts.length) }, () => worker().catch((error) => { controller.abort(); throw error; })));
    } finally { options.signal?.removeEventListener("abort", onAbort); }
    transferred = true;
    // Complete is idempotent: retry a lost response using this session ID.
    let result: unknown;
    try { result = await control(`${permission.sessionId}/complete`, {}, options.signal); }
    catch (error) {
      if (!(error instanceof TypeError) || options.signal?.aborted) throw error;
      result = await control(`${permission.sessionId}/complete`, {}, options.signal);
    }
    options.onProgress?.({ loaded: file.size, total: file.size, percent: 100 });
    return result;
  } catch (error) {
    // Keep transferred objects recoverable if completion failed or its response was lost.
    if (!transferred || (error instanceof UploadControlError && error.status >= 400 && error.status < 500 && error.status !== 409 && error.status !== 429) || (error instanceof DOMException && error.name === "AbortError")) {
      await control(`${permission.sessionId}/abort`, {}).catch(() => {});
    }
    throw error;
  }
}

function putPart(url: string, body: Blob, signal: AbortSignal, progress: (loaded: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const cleanup = () => signal.removeEventListener("abort", abort);
    xhr.open("PUT", url);
    // The browser supplies Content-Length from the Blob; it is bound into the signature.
    // Application cookies and authorization headers are never sent to object storage.
    xhr.timeout = 300_000;
    xhr.upload.onprogress = (event) => progress(Math.min(body.size, event.loaded));
    xhr.onload = () => { cleanup(); if (xhr.status >= 200 && xhr.status < 300) resolve(); else reject(new UploadControlError(xhr.status, `Storage rejected an upload part (${xhr.status}).`)); };
    xhr.onerror = () => { cleanup(); reject(new TypeError("Could not reach file storage.")); };
    xhr.ontimeout = () => { cleanup(); reject(new TypeError("The upload part timed out.")); };
    xhr.onabort = () => { cleanup(); reject(new DOMException("Upload cancelled", "AbortError")); };
    if (signal.aborted) { reject(new DOMException("Upload cancelled", "AbortError")); return; }
    signal.addEventListener("abort", abort, { once: true });
    xhr.send(body);
  });
}
