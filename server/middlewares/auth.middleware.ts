import { safeLogError } from "../utils/safeLogError.util.js";
import User from "../models/user.model.js";
import Session from "../models/session.model.js";
import { requireTrustedOrigin } from "./requireTrustedOrigin.middleware.js";
import { touchUserSession } from "../services/session.service.js";
import { COOKIE_NAME, SESSION_MAX_AGE, getClearCookieOptions } from "../utils/cookie.util.js";
const sessionExpiredResponse = (res, allowGuest = false) => {
  res.clearCookie(COOKIE_NAME, getClearCookieOptions());
  if (allowGuest) return res.status(200).json({ role: null });
  return res.status(401).json({
    code: "AUTHENTICATION_REQUIRED",
    error: "Your session has expired. Sign in again.",
  });
};
export default async function checkAuth(req, res, next) {
  return verifySession(req, res, next, false);
}

// Public landing-page probe. Protected routes continue to use checkAuth/401.
export async function checkOptionalAuth(req, res, next) {
  res.set("Cache-Control", "private, no-store");
  return verifySession(req, res, next, true);
}

async function verifySession(req, res, next, allowGuest) {
  const { sid } = req.signedCookies;
  if (!sid) {
    if (allowGuest) return res.status(200).json({ role: null });
    return res.status(401).json({
      code: "AUTHENTICATION_REQUIRED",
      error: "Your session has expired. Sign in again.",
    });
  }
  const finalSid = Buffer.from(sid, "base64url").toString();
  if (!/^[a-f\d]{24}$/i.test(finalSid)) return sessionExpiredResponse(res, allowGuest);
  try {
    const foundSession = await Session.findById(finalSid).lean();
    if (!foundSession) return sessionExpiredResponse(res, allowGuest);
    const sessionExpiresAt = foundSession.expiresAt
      ? new Date(foundSession.expiresAt).getTime()
      : new Date(foundSession.createdAt).getTime() + SESSION_MAX_AGE;
    if (!Number.isFinite(sessionExpiresAt) || sessionExpiresAt <= Date.now()) {
      await Session.deleteOne({ _id: foundSession._id });
      return sessionExpiredResponse(res, allowGuest);
    }
    const foundUser = await User.findById({ _id: foundSession.userId }).lean();
    if (!foundUser) return sessionExpiredResponse(res, allowGuest);
    req.foundUser = foundUser;
    res.set("Cache-Control", "private, no-store");
    req.sessionId = finalSid;
    touchUserSession(finalSid, foundSession, req);
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) return requireTrustedOrigin(req, res, next);
    return next();
  } catch (error) {
    console.error("Authentication check failed:", safeLogError(error));
    return res.status(500).json({
      code: "AUTH_CHECK_FAILED",
      error: "Could not verify your session. Please try again.",
    });
  }
}
