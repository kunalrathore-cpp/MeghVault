import { Types } from "mongoose";
import Session from "../models/session.model.js";
import { COOKIE_NAME, getClearCookieOptions, SESSION_MAX_AGE } from "../utils/cookie.util.js";

export async function listUserSessions(req, res, next) {
  try {
    const now = new Date();
    const legacyCutoff = new Date(now.getTime() - SESSION_MAX_AGE);
    const sessions = await Session.find({
      userId: req.foundUser._id,
      $or: [
        { expiresAt: { $gt: now } },
        { expiresAt: { $exists: false }, createdAt: { $gt: legacyCutoff } },
      ],
    })
      .limit(20)
      .select("_id authMethod deviceType browserName browserVersion osName maskedIpAddress createdAt lastActiveAt expiresAt")
      .sort({ lastActiveAt: -1, createdAt: -1 })
      .lean();

    return res.set("Cache-Control", "private, no-store").json({
      sessions: sessions.map((session) => ({
        id: session._id.toString(),
        authMethod: session.authMethod || "unknown",
        deviceType: session.deviceType || "unknown",
        browserName: session.browserName || "Unknown browser",
        browserVersion: session.browserVersion || "",
        osName: session.osName || "Unknown operating system",
        maskedIpAddress: session.maskedIpAddress || "Unavailable",
        createdAt: session.createdAt.toISOString(),
        lastActiveAt: (session.lastActiveAt || session.createdAt).toISOString(),
        expiresAt: (session.expiresAt || new Date(session.createdAt.getTime() + SESSION_MAX_AGE)).toISOString(),
        isCurrent: session._id.toString() === req.sessionId,
      })),
    });
  } catch (error) {
    return next(error);
  }
}

export async function revokeUserSession(req, res, next) {
  try {
    const sessionId = new Types.ObjectId(req.params.sessionId);
    const revoked = await Session.findOneAndDelete({ _id: sessionId, userId: req.foundUser._id })
      .select("_id")
      .lean();
    if (!revoked) return res.status(404).json({ error: "That active session was not found." });

    const revokedCurrent = revoked._id.toString() === req.sessionId;
    if (revokedCurrent) res.clearCookie(COOKIE_NAME, getClearCookieOptions());
    return res.status(200).json({
      message: revokedCurrent ? "This session has been signed out." : "The selected session has been signed out.",
      revokedCurrent,
    });
  } catch (error) {
    return next(error);
  }
}

export async function revokeOtherUserSessions(req, res, next) {
  try {
    if (!req.sessionId || !/^[a-f\d]{24}$/i.test(req.sessionId)) {
      return res.status(401).json({ error: "Your session could not be verified. Sign in again." });
    }

    const result = await Session.deleteMany({
      userId: req.foundUser._id,
      _id: { $ne: new Types.ObjectId(req.sessionId) },
    });
    return res.status(200).json({
      message: result.deletedCount === 1 ? "One other session has been signed out." : `${result.deletedCount} other sessions have been signed out.`,
      revokedCount: result.deletedCount,
    });
  } catch (error) {
    return next(error);
  }
}
