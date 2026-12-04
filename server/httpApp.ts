import { safeLogError } from "./utils/safeLogError.util.js";
import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { requireTrustedOrigin } from "./middlewares/requireTrustedOrigin.middleware.js";
import { signingSecret } from "./utils/signingSecret.util.js";
import directoryRoutes from "./routes/directory.route.js";
import fileRoutes from "./routes/file.route.js";
import userRoutes from "./routes/user.route.js";
import otpRoutes from "./routes/otp.route.js";
import authRoutes from "./routes/auth.route.js";
import googleDriveRoutes from "./routes/integrations/google-drive/googleDrive.route.js";
import googlePhotosRoutes from "./routes/integrations/google-photos/googlePhotos.route.js";
import githubIntegrationRoutes from "./routes/integrations/github/githubIntegration.route.js";
import adminRoutes from "./routes/admin.route.js";
import shareRoutes from "./routes/share.route.js";
import starredRoutes from "./routes/starred.route.js";
import trashRoutes from "./routes/trash.route.js";
import activityRoutes from "./routes/activity.route.js";
import dashboardRoutes from "./routes/dashboard.route.js";
import detailsRoutes from "./routes/details.route.js";
import moveRoutes from "./routes/move.route.js";
import deleteAccountRoutes from "./routes/deleteAccount.route.js";
import checkAuth from "./middlewares/auth.middleware.js";
import adminVerify from "./middlewares/adminVerify.middleware.js";
import { securityHeadersMiddleware } from "./middlewares/securityHeaders.middleware.js";
import { globalRateLimiter, mutationProtection } from "./middlewares/rateLimit.middleware.js";
import { getAllowedOrigins, normalizeOrigin } from "./utils/origin.util.js";
import { getImportAvailability } from "./controller/importSettings.controller.js";


export function createHttpApp() {
// Express Setup
const app = express();


const allowedOrigins = getAllowedOrigins();

// Only explicitly trusted proxies may supply forwarded client IPs.
// A public direct connection must not spoof signup limits via X-Forwarded-For.
app.set("trust proxy", process.env.TRUST_PROXY_CIDRS?.split(",").map((value) => value.trim()).filter(Boolean) || false);

// Browser security headers complement authentication and abuse protection.
app.use(securityHeadersMiddleware);

// enabling cors for all route request
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(normalizeOrigin(origin) || "")) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    exposedHeaders: ["Retry-After", "RateLimit", "RateLimit-Policy", "RateLimit-Limit", "RateLimit-Remaining", "RateLimit-Reset"],
  })
);

// Cheap application admission check; volumetric DDoS filtering belongs at the edge.
app.use(globalRateLimiter);
// Help to Parse the Cookie Values
const mySecretKey = signingSecret();
app.use(cookieParser(mySecretKey));
// Controllers may catch provider/driver errors themselves. Redact every JSON 5xx
// response centrally rather than trusting external error messages to be public.
app.use((_req, res, next) => {
  const json = res.json.bind(res);
  res.json = (body) => res.statusCode >= 500
    ? json({ error: "The service could not complete this request.", ...(Number.isFinite(body?.retryAfter) ? { retryAfter: body.retryAfter } : {}) })
    : json(body);
  next();
});

// parse the data which comes in chunk format and the attach it into req.body
// Accommodates the 1 MB profile-image data URL; file bytes use direct R2 uploads.
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ limit: "64kb", extended: true, parameterLimit: 100, depth: 5 }));


app.get("/api/imports/availability", checkAuth, getImportAvailability);

// Auth Routes
app.use("/api/auth", authRoutes);
app.use("/auth", authRoutes);

// Google Drive Integration Routes
app.use("/api/google-drive", googleDriveRoutes);
app.use("/auth/google-drive", googleDriveRoutes);

// Google Photos Integration Routes
app.use("/api/google-photos", googlePhotosRoutes);
app.use("/auth/google-photos", googlePhotosRoutes);

// GitHub Repository Integration Routes
app.use("/api/github", githubIntegrationRoutes);

// Directory Routes
app.use("/api/directory", checkAuth, mutationProtection, directoryRoutes);

// File Routes (direct view and streaming routes natively handled)
app.use("/api/file", checkAuth, fileRoutes);

// User Routes
app.use("/api/user", userRoutes);

// Dedicated Delete Account Routes
app.use("/api/delete-account", deleteAccountRoutes);

// Admin Routes (Strictly protected with checkAuth + adminVerify)
app.use("/api/admin", checkAuth, adminVerify, mutationProtection, adminRoutes);

// Share & ReBAC Fine-Grained Authorization Routes
app.use("/api/share", shareRoutes);

// Starred Items Routes
app.use("/api/starred", checkAuth, mutationProtection, starredRoutes);

// Trash (Recycle Bin / Soft Delete) Routes
app.use("/api/trash", checkAuth, mutationProtection, trashRoutes);

// Recent Activities (Audit Feed & Timeline) Routes
app.use("/api/recent", checkAuth, mutationProtection, activityRoutes);
app.use("/api/activity", checkAuth, mutationProtection, activityRoutes);

// Current-user dashboard summary (counts and bounded previews only)
app.use("/api/dashboard", checkAuth, dashboardRoutes);

// File & Folder Comprehensive Details / Inspector Routes
app.use("/api/details", checkAuth, detailsRoutes);

// File & Folder Move Routes
app.use("/api/items", checkAuth, mutationProtection, moveRoutes);

// OTP Router
app.use("/api/otp", requireTrustedOrigin, otpRoutes);

// Global Middleware Handler
app.use((err, req, res, next) => {
  // If response headers have already been sent, delegate to Express default handler
  if (res.headersSent) {
    return next(err);
  }
  // Ignore standard client-side stream disconnects
  const clientAbortCodes = ["ECONNABORTED", "ECANCELED", "ECONNRESET", "EPIPE"];
  if (clientAbortCodes.includes(err.code)) {
    return;
  }
  console.error("Unhandled Application Error:", safeLogError(err));
  res.status(err.status || 500).json({
    error: (err.status >= 400 && err.status < 500) ? "Invalid request" : "The service could not complete this request.",
  });
});


return app;
}
