import type { Request, Response, NextFunction } from "express";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createStorageWriteStream, objectStorageEnabled, deleteObject } from "../services/objectStorage.service.js";
import path from "node:path";
import { rm } from "node:fs/promises";
import { toByteBigInt } from "./byteSize.util.js";

export function getUserUploadLimit(user: { maxUploadSize?: unknown }): number {
  const value = toByteBigInt(user?.maxUploadSize);
  if (value === null || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new UploadError(503, "Your account upload limit is unavailable. Please try again later.");
  }
  return Number(value);
}

function limitMessage(limit: number) {
  return `File exceeds your account upload limit (${limit.toLocaleString("en-US")} bytes).`;
}

export class UploadError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

function declaredBytes(value: string | undefined, maxBytes: number): number | undefined {
  if (value === undefined) return undefined;
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new UploadError(400, "Invalid file size header.");
  }
  const size = Number(value);
  if (size > maxBytes) throw new UploadError(413, limitMessage(maxBytes));
  return size;
}

// Do not drain an unbounded rejected body. Flush the error, then close the connection.
export function sendUploadError(req: Request, res: Response, error: unknown) {
  if (res.headersSent || res.destroyed) return;
  req.pause();
  if (!req.complete) {
    res.setHeader("Connection", "close");
    const socket = req.socket;
    const timer = setTimeout(() => socket.destroy(), 2000);
    timer.unref();
    socket.once("close", () => clearTimeout(timer));
    res.once("finish", () => socket.end());
  }
  const status = error instanceof UploadError ? error.status : 500;
  const message = error instanceof UploadError ? error.message : "Could not upload the file. Please retry.";
  res.status(status).json({ error: message, message });
}

/** Metadata is an early rejection hint; the streaming counter remains authoritative. */
export function validateUploadHeaders(req: Request, res: Response, next: NextFunction) {
  try {
    if (objectStorageEnabled()) throw new UploadError(400, "Use the direct upload flow.");
    if (!req.is("application/octet-stream") || (req.header("content-encoding") || "identity") !== "identity") {
      throw new UploadError(415, "Use an uncompressed binary file upload.");
    }
    const maxBytes = getUserUploadLimit(req.foundUser);
    const declared = declaredBytes(req.header("x-file-size"), maxBytes);
    const length = declaredBytes(req.header("content-length"), maxBytes);
    if (declared !== undefined && length !== undefined && declared !== length) {
      throw new UploadError(400, "File size does not match the request length.");
    }
    next();
  } catch (error) { sendUploadError(req, res, error); }
}

export function createFileSizeGuard(maxBytes: number, expected?: number) {
  let bytes = 0;
  return new Transform({
    highWaterMark: 64 * 1024,
    transform(chunk: Buffer, _encoding, callback) {
      bytes += chunk.length;
      if (bytes > maxBytes) return callback(new UploadError(413, limitMessage(maxBytes)));
      if (expected !== undefined && bytes > expected) return callback(new UploadError(400, "Uploaded bytes do not match the declared file size."));
      callback(null, chunk);
    },
    flush(callback) {
      callback(expected !== undefined && bytes !== expected
        ? new UploadError(400, "Uploaded bytes do not match the declared file size.") : null);
    },
  });
}

/** Bound memory through pipe/pipeline backpressure, retaining the HTTP socket for error responses. */
export async function receiveUpload(req: Request, res: Response, destination: string, quotaGuard?: Transform): Promise<number> {
  if (req.aborted || res.destroyed) throw new UploadError(400, "Upload interrupted.");
  const maxBytes = getUserUploadLimit(req.foundUser);
  const expected = declaredBytes(req.header("x-file-size"), maxBytes) ?? declaredBytes(req.header("content-length"), maxBytes);
  const guard = createFileSizeGuard(maxBytes, expected);
  const writer = createStorageWriteStream(destination, { flags: "wx", highWaterMark: 64 * 1024 });
  let opened = false;
  writer.once("open", () => { opened = true; });
  const abort = () => guard.destroy(new UploadError(400, "Upload interrupted."));
  const close = () => { if (!req.complete) abort(); };
  const responseClose = () => { if (!res.writableFinished) abort(); };
  req.once("error", abort);
  req.once("close", close);
  res.once("close", responseClose);
  // IncomingMessage is deliberately outside pipeline: its destruction prevents a JSON 413 response.
  const writing = quotaGuard ? pipeline(guard, quotaGuard, writer) : pipeline(guard, writer);
  req.pipe(guard);
  try {
    await writing;
    return writer.bytesWritten;
  } catch (error) {
    req.unpipe(guard);
    req.pause();
    if (objectStorageEnabled()) await deleteObject(`storage/${path.basename(destination)}`);
    else if (opened) await rm(destination, { force: true });
    throw error;
  } finally {
    req.removeListener("error", abort);
    req.removeListener("close", close);
    res.removeListener("close", responseClose);
  }
}
