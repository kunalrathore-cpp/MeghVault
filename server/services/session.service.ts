import { safeLogError } from "../utils/safeLogError.util.js";
import mongoose from "mongoose";
import User from "../models/user.model.js";
import Session from "../models/session.model.js";
import { isIP } from "node:net";
import type { Request, Response } from "express";
import type { Types } from "mongoose";
import type { SessionRecord } from "../types/records.js";
import {
  COOKIE_NAME,
  SESSION_MAX_AGE,
  getSessionCookieOptions,
  getClearCookieOptions,
} from "../utils/cookie.util.js";

export const MAX_SESSIONS_PER_USER = 2;
const ACTIVITY_WRITE_INTERVAL_MS = 5 * 60 * 1000;
const MAX_ACTIVITY_CACHE_ENTRIES = 20_000;
const activityWrites = new Map<string, number>();

type AuthMethod = "email" | "google" | "github";

function maskIpAddress(rawIp: string | undefined): string {
  const ip = (rawIp || "").trim().replace(/^\[|\]$/g, "").split("%")[0];
  if (isIP(ip) === 4) return `${ip.split(".").slice(0, 3).join(".")}.*`;

  const mappedIpv4 = ip.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i)?.[1];
  if (mappedIpv4 && isIP(mappedIpv4) === 4) return `${mappedIpv4.split(".").slice(0, 3).join(".")}.*`;
  if (isIP(ip) !== 6) return "Unavailable";

  const [left = "", right = ""] = ip.toLowerCase().split("::");
  const leftGroups = left ? left.split(":") : [];
  const rightGroups = right ? right.split(":") : [];
  const groups = [...leftGroups, ...Array(Math.max(0, 8 - leftGroups.length - rightGroups.length)).fill("0"), ...rightGroups];
  return `${groups.slice(0, 4).join(":")}:…`;
}

function parseClientDetails(req: Request) {
  const userAgent = (req.get("user-agent") || "").slice(0, 512);
  const version = (pattern: RegExp) => userAgent.match(pattern)?.[1]?.slice(0, 24) || "";
  let browserName = "Unknown browser";
  let browserVersion = "";

  const browserPatterns: Array<[string, RegExp]> = [
    ["Microsoft Edge", /Edg(?:A|iOS)?\/([\d.]+)/i],
    ["Opera", /(?:OPR|Opera)\/([\d.]+)/i],
    ["Samsung Internet", /SamsungBrowser\/([\d.]+)/i],
    ["Firefox", /(?:Firefox|FxiOS)\/([\d.]+)/i],
    ["Chrome", /(?:Chrome|CriOS)\/([\d.]+)/i],
    ["Safari", /Version\/([\d.]+).*Safari/i],
  ];
  for (const [name, pattern] of browserPatterns) {
    const match = version(pattern);
    if (match) {
      browserName = name;
      browserVersion = match;
      break;
    }
  }

  let osName = "Unknown operating system";
  if (/iPhone|iPad|iPod/i.test(userAgent)) osName = "iOS";
  else if (/Android/i.test(userAgent)) osName = "Android";
  else if (/Windows NT 10\.0/i.test(userAgent)) osName = "Windows 10/11";
  else if (/Windows NT/i.test(userAgent)) osName = "Windows";
  else if (/Mac OS X|Macintosh/i.test(userAgent)) osName = "macOS";
  else if (/CrOS/i.test(userAgent)) osName = "ChromeOS";
  else if (/Linux/i.test(userAgent)) osName = "Linux";

  const deviceType = /iPad|Tablet/i.test(userAgent)
    ? "tablet"
    : /Mobi|iPhone|iPod/i.test(userAgent)
      ? "mobile"
      : userAgent
        ? "desktop"
        : "unknown";

  return {
    browserName,
    browserVersion,
    osName,
    deviceType,
    maskedIpAddress: maskIpAddress(req.ip || req.socket.remoteAddress),
  } as const;
}

function rememberActivityWrite(sessionId: string, now: number) {
  if (activityWrites.size >= MAX_ACTIVITY_CACHE_ENTRIES) {
    for (const [key, lastWrite] of activityWrites) {
      if (now - lastWrite >= ACTIVITY_WRITE_INTERVAL_MS * 2) activityWrites.delete(key);
      if (activityWrites.size < MAX_ACTIVITY_CACHE_ENTRIES * 0.9) break;
    }
    while (activityWrites.size >= MAX_ACTIVITY_CACHE_ENTRIES) {
      const oldest = activityWrites.keys().next().value;
      if (oldest === undefined) break;
      activityWrites.delete(oldest);
    }
  }
  activityWrites.delete(sessionId);
  activityWrites.set(sessionId, now);
}

/** Update activity at most once per session per five minutes per API process. */
export function touchUserSession(sessionId: string, session: SessionRecord, request: Request) {
  const now = Date.now();
  const lastWrite = activityWrites.get(sessionId);
  if (lastWrite !== undefined && now - lastWrite < ACTIVITY_WRITE_INTERVAL_MS) return;

  rememberActivityWrite(sessionId, now);
  const set: Record<string, unknown> = { lastActiveAt: new Date(now) };
  if (!session.browserName || !session.deviceType || !session.osName || !session.maskedIpAddress) {
    const details = parseClientDetails(request);
    if (!session.browserName) set.browserName = details.browserName;
    if (!session.browserVersion) set.browserVersion = details.browserVersion;
    if (!session.deviceType) set.deviceType = details.deviceType;
    if (!session.osName) set.osName = details.osName;
    if (!session.maskedIpAddress) set.maskedIpAddress = details.maskedIpAddress;
  }
  void Session.updateOne({ _id: sessionId }, { $set: set })
    .catch((error) => {
      activityWrites.delete(sessionId);
      console.error("Session activity update failed:", safeLogError(error));
    });
}

/**
 * Create a new user session enforcing maximum concurrent sessions (2 max)
 * Sets signed httpOnly, secure, sameSite: "lax" session cookie
 * @param {import("mongoose").Types.ObjectId} userId
 * @param {import("express").Response} res
 * @returns {Promise<import("mongoose").Document>}
 */
export async function createUserSession(userId: Types.ObjectId, res: Response, req: Request, authMethod: AuthMethod) {
  const now = new Date();
  const sessionFilter = {
    userId,
    $or: [
      { expiresAt: { $gt: now } },
      { expiresAt: { $exists: false }, createdAt: { $gt: new Date(now.getTime() - SESSION_MAX_AGE) } },
    ],
  };
  const dbSession = await mongoose.startSession();
  let session;
  try { await dbSession.withTransaction(async () => {
  const locked = await User.updateOne({ _id: userId }, { $inc: { __v: 1 }, $set: { updatedAt: now } }, { session: dbSession });
  if (!locked.matchedCount) throw new Error("Account no longer exists");
  const sessionCount = await Session.countDocuments(sessionFilter).session(dbSession);
  if (sessionCount >= MAX_SESSIONS_PER_USER) {
    await Session.findOneAndDelete(sessionFilter, { sort: { lastActiveAt: 1, createdAt: 1 }, session: dbSession });
  }

  [session] = await Session.create([{
    userId,
    authMethod,
    ...parseClientDetails(req),
    lastActiveAt: now,
    expiresAt: new Date(now.getTime() + SESSION_MAX_AGE),
  }], { session: dbSession });
  }); } finally { await dbSession.endSession(); }
  const finalCookie = Buffer.from(session.id.toString()).toString("base64url");

  res.cookie(COOKIE_NAME, finalCookie, getSessionCookieOptions());

  return session;
}

/**
 * Destroy current session from database and clear cookie with matching security options
 * @param {string} signedSid - base64url encoded session ID from signed cookie
 * @param {import("express").Response} res
 */
export async function destroySession(signedSid, res) {
  if (signedSid) {
    const finalSid = Buffer.from(signedSid, "base64url").toString();
    await Session.findByIdAndDelete(finalSid);
  }
  res.clearCookie(COOKIE_NAME, getClearCookieOptions());
}

/**
 * Destroy all sessions for a user and clear current cookie with matching security options
 * @param {string} signedSid - base64url encoded session ID from signed cookie
 * @param {import("express").Response} res
 */
export async function destroyAllUserSessions(signedSid, res) {
  if (signedSid) {
    const finalSid = Buffer.from(signedSid, "base64url").toString();
    const session = await Session.findById(finalSid).select("userId").lean();
    if (session) {
      await Session.deleteMany({ userId: session.userId });
    }
  }
  res.clearCookie(COOKIE_NAME, getClearCookieOptions());
}
