import { safeLogError } from "../utils/safeLogError.util.js";
import User from "../models/user.model.js";
import Session from "../models/session.model.js";
import { requireTrustedOrigin } from "./requireTrustedOrigin.middleware.js";
import { touchUserSession } from "../services/session.service.js";
import { COOKIE_NAME, SESSION_MAX_AGE, getClearCookieOptions } from "../utils/cookie.util.js";
const sessionExpiredResponse = (res) => {
  res.clearCookie(COOKIE_NAME, getClearCookieOptions());
  return res.status(401).json({
    code: "AUTHENTICATION_REQUIRED",
    error: "Your session has expired. Sign in again.",
  });
};
export default async function checkAuth(req, res, next) {
  const { sid } = req.signedCookies;
  if (!sid) {
    return res.status(401).json({
      code: "AUTHENTICATION_REQUIRED",
      error: "Your session has expired. Sign in again.",
    });
  }
  const finalSid = Buffer.from(sid, "base64url").toString();
  if (!/^[a-f\d]{24}$/i.test(finalSid)) return sessionExpiredResponse(res);
  try {
    const foundSession = await Session.findById(finalSid).lean();
    if (!foundSession) return sessionExpiredResponse(res);
    const sessionExpiresAt = foundSession.expiresAt
      ? new Date(foundSession.expiresAt).getTime()
      : new Date(foundSession.createdAt).getTime() + SESSION_MAX_AGE;
    if (!Number.isFinite(sessionExpiresAt) || sessionExpiresAt <= Date.now()) {
      await Session.deleteOne({ _id: foundSession._id });
      return sessionExpiredResponse(res);
    }
    const foundUser = await User.findById({ _id: foundSession.userId }).lean();
    if (!foundUser) return sessionExpiredResponse(res);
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
