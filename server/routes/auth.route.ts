import { requireTrustedOrigin } from "../middlewares/requireTrustedOrigin.middleware.js";
import { authTargetRateLimiter, authVerifyRateLimiter, oauthRateLimiter } from "../middlewares/rateLimit.middleware.js";
import express from "express";
import {
  userAuth,
  googleAuthDirectHandler,
  googleAuthCallbackHandler,
  githubAuthDirectHandler,
  githubAuthCallbackHandler,
} from "../controller/auth.controller.js";
import { validate } from "../middlewares/validate.middleware.js";
import { userAuthValidator, oauthCallbackValidator } from "../validators/auth.validator.js";

const router = express.Router();


// Unified Email + OTP Authentication (Rate-limited to stop credential & OTP brute-force)
router.post(
  "/",
  requireTrustedOrigin,
  authVerifyRateLimiter,
  validate(userAuthValidator),
  authTargetRateLimiter,
  userAuth
);

// Google OAuth 2.0 (OpenID Connect)
router.get("/google", oauthRateLimiter, googleAuthDirectHandler);
router.get(
  "/google/callback", oauthRateLimiter,
  validate(oauthCallbackValidator),
  googleAuthCallbackHandler
);

// GitHub OAuth 2.0 (User Authentication)
router.get("/github", oauthRateLimiter, githubAuthDirectHandler);
router.get(
  "/github/callback", oauthRateLimiter,
  validate(oauthCallbackValidator),
  githubAuthCallbackHandler
);

export default router;
