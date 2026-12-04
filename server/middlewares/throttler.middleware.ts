import { getClientIdentifier } from "./rateLimit.middleware.js";
import { acquireThrottleLease } from "../services/throttleLease.service.js";
import type { RequestHandler } from "express";
import { positiveIntegerSetting } from "../config/abuseProtection.js";

const workStates = new WeakMap<object, { tracked: boolean; done: boolean; responseDone: boolean; releases: (() => void)[] }>();
/** Keep slots until both the async controller and response stream finish, including disconnects. */
export function trackThrottledWork(handler: RequestHandler): RequestHandler {
  return async (req, res, next) => {
    const state = workStates.get(req);
    if (state) state.tracked = true;
    try { await handler(req, res, next); }
    finally {
      if (state) { state.done = true; if (state.responseDone) state.releases.forEach((release) => release()); }
    }
  };
}

const processActive = new Map<string, number>();

/**
 * In-Memory Store for API Throttling state.
 * Tracks active in-flight requests, token bucket balances, and timestamps.
 * Implements low-overhead automatic sweeping to prevent memory leaks.
 */
class ThrottleStore {
  records: Map<string, {
    active: number;
    tokens: number;
    lastRefillAt: number;
    lastRequestAt: number;
    lastReleasedAt: number;
    idleTtlMs: number;
  }>;
  defaultTtlMs: number;
  timer: NodeJS.Timeout;

  constructor(cleanupIntervalMs = 60000, defaultTtlMs = 120000) {
    this.records = new Map();
    this.defaultTtlMs = defaultTtlMs;

    // Periodic sweep of idle records to preserve memory
    this.timer = setInterval(() => this.pruneIdle(), cleanupIntervalMs);
    if (this.timer.unref) {
      this.timer.unref(); // Don't prevent Node process termination
    }
  }

  /**
   * Retrieve or initialize client record for a given throttler scope and client key
   * @param {string} key
   * @param {number} maxTokens
   * @returns {Object} client record
   */
  get(key, maxTokens = 10, idleTtlMs = this.defaultTtlMs) {
    let record = this.records.get(key);
    if (!record) {
      // Do not grow an unbounded per-IP map under a distributed flood.
      if (this.records.size >= 50_000) return null;
      record = {
        active: 0,
        tokens: maxTokens,
        lastRefillAt: Date.now(),
        lastRequestAt: 0,
        lastReleasedAt: 0,
        idleTtlMs: Math.max(this.defaultTtlMs, idleTtlMs),
      };
      this.records.set(key, record);
    }
    return record;
  }

  /**
   * Refill token bucket based on elapsed time and refill rate
   * @param {Object} record
   * @param {number} maxTokens
   * @param {number} refillRatePerSec
   */
  refillTokens(record, maxTokens, refillRatePerSec) {
    const now = Date.now();
    const elapsedSec = (now - record.lastRefillAt) / 1000;
    if (elapsedSec > 0) {
      const added = elapsedSec * refillRatePerSec;
      record.tokens = Math.min(maxTokens, record.tokens + added);
      record.lastRefillAt = now;
    }
  }

  /**
   * Prunes entries with 0 active requests that have been idle longer than TTL
   */
  pruneIdle() {
    const now = Date.now();
    for (const [key, record] of this.records.entries()) {
      if (record.active === 0 && now - record.lastRequestAt > record.idleTtlMs) {
        this.records.delete(key);
      }
    }
  }

  /**
   * Clear all records (useful for testing or shutdown)
   */
  reset() {
    this.records.clear();
  }
}

// Global shared store singleton
export const sharedThrottleStore = new ThrottleStore();

/**
 * Universal Surgical Throttler Factory
 *
 * Combines:
 * 1. Concurrency Limiting (In-Flight Guard): Caps simultaneous CPU/IO tasks per client.
 * 2. Minimum Spacing / Cooldown: Prevents rapid-fire bursts on expensive operations.
 * 3. Token Bucket Cost Accounting: Allocates burst tokens with gradual replenishment.
 * 4. Verified account identity, or a normalized IP for public requests.
 *
 * @param {Object} config
 * @param {string} config.name - Unique namespace for the throttler (e.g., "zip-compress", "bcrypt-verify")
 * @param {number} [config.maxConcurrent=1] - Maximum simultaneous active executions per client
 * @param {number} [config.minSpacingMs=0] - Minimum milliseconds between consecutive requests
 * @param {number} [config.bucketCapacity=10] - Token bucket maximum capacity
 * @param {number} [config.refillRatePerSec=1] - Token refill rate per second
 * @param {number} [config.costPerRequest=1] - Token cost per invocation
 * @param {string} [config.message] - Custom user-facing error message on 429
 * @param {Function} [config.keyResolver] - Optional custom key resolver (defaults to getClientIdentifier)
 * @returns {import("express").RequestHandler}
 */
export function createThrottler({
  name,
  maxConcurrent = 1,
  minSpacingMs = 0,
  bucketCapacity = 10,
  refillRatePerSec = 1,
  costPerRequest = 1,
  message = "This operation is temporarily throttled. Please wait before retrying.",
  keyResolver = getClientIdentifier,
  maxProcessConcurrent = 8,
  acquireLease = acquireThrottleLease,
}) {
  maxProcessConcurrent = positiveIntegerSetting(`THROTTLE_PROCESS_${name.replaceAll("-", "_").toUpperCase()}`, maxProcessConcurrent);
  if (![maxConcurrent, bucketCapacity, refillRatePerSec, costPerRequest, minSpacingMs, maxProcessConcurrent].every(Number.isFinite) ||
      !Number.isInteger(maxConcurrent) || !Number.isInteger(maxProcessConcurrent) ||
      maxConcurrent < 1 || costPerRequest <= 0 || bucketCapacity < costPerRequest || refillRatePerSec <= 0 || minSpacingMs < 0 || maxProcessConcurrent < 1) {
    throw new Error(`Invalid throttle configuration: ${name}`);
  }
  return async (req, res, next) => {
    // Never throttle CORS preflight OPTIONS requests
    if (req.method === "OPTIONS") {
      return next();
    }

    const clientIdentifier = keyResolver(req);
    const scopeKey = `${name}:${clientIdentifier}`;
    const record = sharedThrottleStore.get(scopeKey, bucketCapacity, Math.ceil(bucketCapacity / refillRatePerSec * 1000) + minSpacingMs);
    if (!record || (processActive.get(name) || 0) >= maxProcessConcurrent) {
      return res.set("Retry-After", "2").status(503).json({ error: "Server capacity is busy. Please retry shortly.", retryAfter: 2 });
    }
    const now = Date.now();

    // Refill tokens
    sharedThrottleStore.refillTokens(record, bucketCapacity, refillRatePerSec);

    // ------------------------------------------------------------------------
    // Check 1: Concurrency Limiting (In-Flight Active Tasks)
    // ------------------------------------------------------------------------
    if (record.active >= maxConcurrent) {
      const retryAfter = 2; // conservative estimate in seconds
      res.set("Retry-After", String(retryAfter));
      res.set("X-Throttle-Scope", name);
      res.set("X-Throttle-Active", String(record.active));
      res.set("X-Throttle-Max-Concurrent", String(maxConcurrent));

      return res.status(429).json({
        error:
          message ||
          `Task concurrency limit exceeded: ${record.active} active operation(s) in progress. Please wait for one to complete.`,
        throttled: true,
        reason: "CONCURRENCY_LIMIT_EXCEEDED",
        active: record.active,
        maxConcurrent,
        retryAfter,
      });
    }

    // ------------------------------------------------------------------------
    // Check 2: Minimum Spacing / Burst Smoothing
    // ------------------------------------------------------------------------
    if (minSpacingMs > 0 && record.lastRequestAt > 0) {
      const elapsed = now - record.lastRequestAt;
      if (elapsed < minSpacingMs) {
        const waitMs = minSpacingMs - elapsed;
        const retryAfter = Math.max(1, Math.ceil(waitMs / 1000));

        res.set("Retry-After", String(retryAfter));
        res.set("X-Throttle-Scope", name);
        res.set("X-Throttle-Cooldown-Remaining-Ms", String(waitMs));

        return res.status(429).json({
          error:
            message ||
            `Task pacing limit: Please wait ${Math.ceil(waitMs / 1000)}s before initiating another request.`,
          throttled: true,
          reason: "PACING_LIMIT_EXCEEDED",
          waitMs,
          retryAfter,
        });
      }
    }

    // ------------------------------------------------------------------------
    // Check 3: Token Bucket Budget
    // ------------------------------------------------------------------------
    if (record.tokens < costPerRequest) {
      const neededTokens = costPerRequest - record.tokens;
      const retryAfter = Math.max(1, Math.ceil(neededTokens / refillRatePerSec));

      res.set("Retry-After", String(retryAfter));
      res.set("X-Throttle-Scope", name);
      res.set("X-Throttle-Remaining-Tokens", String(Math.floor(record.tokens)));

      return res.status(429).json({
        error:
          message ||
          "Operational capacity limit reached. Please wait a moment before trying again.",
        throttled: true,
        reason: "TOKEN_BUCKET_EXHAUSTED",
        remainingTokens: Math.floor(record.tokens),
        retryAfter,
      });
    }

    // ------------------------------------------------------------------------
    // Acquire Execution Slot
    // ------------------------------------------------------------------------
    record.active++;
    record.tokens = Math.max(0, record.tokens - costPerRequest);
    record.lastRequestAt = now;
    processActive.set(name, (processActive.get(name) || 0) + 1);

    let lease: Awaited<ReturnType<typeof acquireThrottleLease>>;
    try { lease = await acquireLease(name, clientIdentifier, maxConcurrent); }
    catch {
      record.active--;
      processActive.set(name, Math.max(0, (processActive.get(name) || 0) - 1));
      return res.set("Retry-After", "2").status(503).json({ error: "Operation protection is temporarily unavailable. Please retry.", retryAfter: 2 });
    }
    if (!lease) {
      record.active--;
      processActive.set(name, Math.max(0, (processActive.get(name) || 0) - 1));
      return res.set("Retry-After", "2").status(429).json({ error: message, reason: "CONCURRENCY_LIMIT_EXCEEDED", retryAfter: 2 });
    }

    // Attach tracking headers to successful response
    res.set("X-Throttle-Scope", name);
    res.set("X-Throttle-Active", String(record.active));
    res.set("X-Throttle-Max-Concurrent", String(maxConcurrent));

    // ------------------------------------------------------------------------
    // Release Execution Slot (Guaranteed Single-Fire on finish/close/error)
    // ------------------------------------------------------------------------
    let isReleased = false;
    let renewing = false;
    const heartbeat = setInterval(async () => {
      if (renewing || isReleased) return;
      renewing = true;
      try { await lease!.renew(); }
      catch { if (!isReleased) { req.destroy(); res.destroy(); } }
      finally { renewing = false; }
    }, 30_000);
    heartbeat.unref();
    const releaseSlot = () => {
      if (isReleased) return;
      isReleased = true;
      clearInterval(heartbeat);
      processActive.set(name, Math.max(0, (processActive.get(name) || 0) - 1));
      void lease!.release().catch(() => { /* Expiry recovers leases during DB outages. */ });

      record.active = Math.max(0, record.active - 1);
      record.lastReleasedAt = Date.now();
    };

    const state = workStates.get(req) || { tracked: false, done: false, responseDone: false, releases: [] };
    workStates.set(req, state);
    state.releases.push(releaseSlot);
    const onResponseDone = () => {
      state.responseDone = true;
      if (!state.tracked || state.done) releaseSlot();
    };
    res.once("finish", onResponseDone);
    res.once("close", onResponseDone);
    res.once("error", onResponseDone);
    if (res.destroyed || res.writableEnded) { onResponseDone(); return; }

    next();
  };
}

// ============================================================================
// SURGICAL PRE-CONFIGURED THROTTLERS FOR EXPENSIVE CPU / IO TASKS
// ============================================================================

/**
 * 1. Directory Zip Compression Throttler
 * Heavy CPU task: zlib streaming compression.
 * Enforces: Max 1 active zip creation at a time per user/IP, with 1.5s spacing.
 */
export const zipCompressionThrottler = createThrottler({
  name: "zip-compression",
  maxConcurrent: 1,
  maxProcessConcurrent: 2,
  minSpacingMs: 1500,
  bucketCapacity: 5,
  refillRatePerSec: 0.5,
  costPerRequest: 1,
  message:
    "A folder compression task is already active for your session. Please wait for it to finish before downloading another archive.",
});

/**
 * 2. Cryptographic Password Verification Throttler
 * Heavy CPU task: bcrypt.compare (runs on UV threadpool).
 * Enforces: Max 1 concurrent password check per client, with 600ms spacing to prevent threadpool starvation.
 */
export const cryptoPasswordThrottler = createThrottler({
  name: "crypto-password",
  maxConcurrent: 1,
  maxProcessConcurrent: 4,
  minSpacingMs: 600,
  bucketCapacity: 6,
  refillRatePerSec: 1,
  costPerRequest: 1,
  message:
    "Security key verification is currently processing. Please wait a moment before trying again.",
});

/**
 * 3. File Upload Stream Throttler
 * Heavy I/O task: Multipart parsing, disk chunk streaming, hashing.
 * Enforces: Max 3 concurrent uploads per user/IP; normal parallel batches are allowed.
 */
export const fileUploadThrottler = createThrottler({
  name: "file-upload",
  maxConcurrent: 3,
  minSpacingMs: 0,
  bucketCapacity: 15,
  refillRatePerSec: 2,
  costPerRequest: 1,
  message:
    "Maximum concurrent uploads reached for your session. Please wait for active uploads to finish.",
});

/**
 * 4. Bulk Cloud Integration Import Throttler
 * Heavy CPU/Network task: Google Drive / Photos / GitHub repo bulk fetching & disk writes.
 * Enforces: Max 1 concurrent import job per client, with 3s pacing.
 */
export const bulkImportThrottler = createThrottler({
  name: "bulk-import",
  maxConcurrent: 1,
  maxProcessConcurrent: 3,
  minSpacingMs: 3000,
  bucketCapacity: 3,
  refillRatePerSec: 0.2,
  costPerRequest: 1,
  message:
    "A cloud repository or photo import task is already running for your account. Please wait for it to complete.",
});

/**
 * 5. Admin Storage Inspection Throttler
 * Bounds concurrent, metadata-only directory listings per admin.
 * Enforces: Max 1 concurrent storage inspection per admin.
 */
export const adminStorageThrottler = createThrottler({
  name: "admin-storage-inspection",
  maxConcurrent: 1,
  bucketCapacity: 5,
  refillRatePerSec: 1,
  costPerRequest: 1,
  message:
    "Another user storage listing is still in progress. Please try again shortly.",
});

/**
 * 6. High-Impact Account Operations Throttler
 * Heavy DB & Filesystem task: Cascade account deletion, ownership transfer, email migrations.
 * Enforces: Max 1 concurrent execution per user/session, with 2s spacing to prevent race conditions.
 */
export const accountOperationThrottler = createThrottler({
  name: "account-operation",
  maxConcurrent: 1,
  minSpacingMs: 2000,
  bucketCapacity: 5,
  refillRatePerSec: 0.5,
  costPerRequest: 1,
  message:
    "An account modification is already in progress. Please wait a moment before trying again.",
});

export const heavyMutationThrottler = createThrottler({
  name: "heavy-mutation", maxConcurrent: 1, maxProcessConcurrent: 3,
  bucketCapacity: 10, refillRatePerSec: 1,
  message: "Another file operation is in progress. Please retry shortly.",
});

export const uploadCompletionThrottler = createThrottler({
  name: "upload-complete", maxConcurrent: 3, maxProcessConcurrent: 4,
  bucketCapacity: 20, refillRatePerSec: 2,
  message: "File completion is busy. Please retry shortly.",
});

export const metadataReadThrottler = createThrottler({
  name: "metadata-read", maxConcurrent: 2, maxProcessConcurrent: 4,
  bucketCapacity: 30, refillRatePerSec: 5,
  message: "Folder listings are busy. Please retry shortly.",
});
