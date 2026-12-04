import { safeLogError } from "../utils/safeLogError.util.js";
import { encryptToken } from "../services/encryption.service.js";
import { randomBytes } from "node:crypto";
import { signupNetworkKey, SignupLimitError } from "../services/signupAbuse.service.js";
import { EmailPolicyError } from "../services/emailPolicy.service.js";
import User from "../models/user.model.js";
import { findOrCreateUser } from "../services/auth.service.js";
import { createUserSession } from "../services/session.service.js";
import { verifyAndConsumeOtpCode } from "../services/otp.service.js";
import {
  generateGoogleAuthUrl,
  verifyGoogleAuthCode,
} from "../services/integrations/google/googleAuth.service.js";
import {
  generateGithubAuthUrl,
  verifyGithubAuthCode,
} from "../services/integrations/github/githubAuth.service.js";
import {
  generateOAuthState,
  validateOAuthState,
} from "../utils/oauthState.util.js";
import { renderPopupResponse } from "../utils/oauthPopup.util.js";

function createGoogleAuthorization(res) {
  const nonce = randomBytes(32).toString("base64url");
  const state = generateOAuthState(res, { nonce });
  return { state, url: generateGoogleAuthUrl(state, nonce) };
}

/**
 * Unified Passwordless Authentication (Email + OTP)
 */
export const userAuth = async (req, res) => {
  const { email, otp } = req.body;

  try {
    // 1. Verify OTP
    const otpResult = await verifyAndConsumeOtpCode(email, otp);
    if (otpResult.status !== "consumed") {
      const isExpired = otpResult.status === "expired";
      return res.status(400).json({
        error: isExpired
          ? "This verification code has expired or can no longer be used. Request a new one."
          : "That verification code is incorrect. Check the digits and try again.",
        code: isExpired ? "OTP_EXPIRED" : "INVALID_OTP",
      });
    }

    // Find or auto-provision the user only after the OTP has been atomically consumed.
    const user = await findOrCreateUser({
      signupNetwork: signupNetworkKey(req.ip || req.socket.remoteAddress),
      email,
      name: email.split("@")[0],
      authProvider: {
        emailAuth: true,
      },
    });

    // 4. Create Session and set signed cookie
    await createUserSession(user._id, res, req, "email");

    return res.status(200).json({
      message: "Authenticated successfully",
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        profile: user.profile,
        role: user.role || "User",
        authProvider: user.authProvider,
      },
    });
  } catch (error) {
    if (error instanceof EmailPolicyError || error instanceof SignupLimitError) return res.status(error.status).json({ code: error.code, error: error.message });
    console.error("Authentication error:", safeLogError(error));
    return res.status(500).json({
      error: "Authentication failed. Please try again.",
    });
  }
};

/**
 * Direct Google OAuth 2.0 redirection (fallback for non-popup redirects)
 */
export const googleAuthDirectHandler = (req, res) => {
  try {
    const { url } = createGoogleAuthorization(res);
    return res.redirect(url);
  } catch (error) {
    console.error("Google Auth Direct Redirect Error:", safeLogError(error));
    return renderPopupResponse(res, {
      success: false,
      error: "Google sign-in is unavailable. Please check the server configuration and try again.",
      errorType: "GOOGLE_OAUTH_ERROR",
    });
  }
};

/**
 * Google OAuth 2.0 Callback Handler
 * Handles Google redirection, validates CSRF state, exchanges code for tokens,
 * cryptographically verifies id_token, provisions user and establishes session.
 */
export const googleAuthCallbackHandler = async (req, res) => {
  const { code, error } = req.query;
  const oauthState = validateOAuthState(req, res);

  if (!oauthState || typeof oauthState.payload?.nonce !== "string") {
    console.error("CSRF state or OIDC nonce validation failed in Google OAuth callback");
    return renderPopupResponse(res, {
      success: false,
      error: "Security validation failed. Please start Google sign-in again.",
      errorType: "GOOGLE_OAUTH_ERROR",
    });
  }

  // Handle Google user consent cancellation or authorization errors
  if (error) {
    console.warn("Google OAuth callback returned error:", safeLogError(error));
    return renderPopupResponse(res, {
      success: false,
      error:
        error === "access_denied"
          ? "Google sign-in was cancelled."
          : `Google error: ${error}`,
    });
  }

  try {
    // 1. Exchange code and cryptographically verify id_token with Google
    const { email, name, profile, googleId } = await verifyGoogleAuthCode(
      code,
      oauthState.payload.nonce,
    );

    // 2. Find or auto-provision user with googleAuth provider info
    const user = await findOrCreateUser({
      signupNetwork: signupNetworkKey(req.ip || req.socket.remoteAddress),
      email,
      name,
      profile,
      authProvider: {
        googleAuth: googleId,
      },
    });

    // 3. Establish active session
    await createUserSession(user._id, res, req, "google");

    // 4. Render popup closing response communicating success to client
    return renderPopupResponse(res, { success: true });
  } catch (err) {
    const isInvalidGrant =
      err.message?.includes("invalid_grant") ||
      err.response?.data?.error === "invalid_grant" ||
      err.cause?.message === "invalid_grant";

    if (isInvalidGrant) {
      console.warn("[Google OAuth] Authorization code expired or already redeemed (invalid_grant).");
    } else {
      console.error("Google OAuth token verification failed:", safeLogError(err));
    }

    return renderPopupResponse(res, {
      success: false,
      error: isInvalidGrant
        ? "Google authorization code expired or already used. Please click 'Sign in with Google' again."
        : err instanceof EmailPolicyError || err instanceof SignupLimitError ? err.message : "Google sign-in could not be completed. Please try again.",
      errorType: "GOOGLE_OAUTH_ERROR",
    });
  }
};

/**
 * Direct GitHub OAuth redirection (fallback for non-popup redirects)
 */
export const githubAuthDirectHandler = (req, res) => {
  try {
    const state = generateOAuthState(res);
    const url = generateGithubAuthUrl(state);
    return res.redirect(url);
  } catch (error) {
    console.error("GitHub Auth Direct Redirect Error:", safeLogError(error));
    return res.status(500).json({
      error: error.message || "Failed to redirect to GitHub",
    });
  }
};

/**
 * GitHub OAuth Callback Handler
 * Validates CSRF state, exchanges code for access token,
 * fetches user profile & verified email, provisions user, and establishes session.
 */
export const githubAuthCallbackHandler = async (req, res) => {
  const { code, error, error_description } = req.query;

  // Handle GitHub user consent cancellation or authorization errors
  if (error) {
    console.warn("GitHub OAuth callback returned error:", safeLogError(error), error_description);
    return renderPopupResponse(res, {
      success: false,
      error:
        error === "access_denied"
          ? "GitHub sign-in was cancelled."
          : `GitHub error: ${error_description || error}`,
      errorType: "GITHUB_OAUTH_ERROR",
    });
  }

  // Validate CSRF state token against signed cookie
  const isStateValid = validateOAuthState(req, res);
  if (!isStateValid) {
    console.error("CSRF state mismatch or missing in GitHub OAuth callback");
    return renderPopupResponse(res, {
      success: false,
      error: "Security validation failed (CSRF state mismatch). Please try again.",
      errorType: "GITHUB_OAUTH_ERROR",
    });
  }

  try {
    // Check if this was a repository integration linking flow
    if (isStateValid?.payload?.action === "repo-integration") {
      const userId = isStateValid.payload.userId;
      if (!userId) {
        throw new Error("Missing user identity in repository integration state.");
      }

      const { accessToken, username, email: githubEmail, profile } =
        await verifyGithubAuthCode(code);

      // Use GitHub verified email or fallback to existing MeghVault user's email if GitHub provided a noreply address
      const existingUser = await User.findById(userId).select("email").lean();
      const finalEmail =
        githubEmail && !githubEmail.includes("noreply")
          ? githubEmail
          : (existingUser?.email || githubEmail);

      await User.findByIdAndUpdate(userId, {
        $set: {
          "integrations.github": {
            connected: true,
            accessToken: encryptToken(accessToken),
            username,
            email: finalEmail,
            avatar: profile,
            connectedAt: new Date(),
          },
        },
      });

      return renderPopupResponse(res, {
        success: true,
        successType: "GITHUB_INTEGRATION_CONNECTED",
      });
    }

    // 1. Exchange code and verify identity with GitHub for user login / registration
    const { email, name, profile, githubId } = await verifyGithubAuthCode(code);

    // 2. Find or auto-provision user with githubAuth provider info
    const user = await findOrCreateUser({
      signupNetwork: signupNetworkKey(req.ip || req.socket.remoteAddress),
      email,
      name,
      profile,
      authProvider: {
        githubAuth: githubId,
      },
    });

    // 3. Establish active session
    await createUserSession(user._id, res, req, "github");

    // 4. Render popup closing response communicating success to client
    return renderPopupResponse(res, {
      success: true,
      successType: "GITHUB_OAUTH_SUCCESS",
    });
  } catch (err) {
    console.error("GitHub OAuth authentication failed:", safeLogError(err));
    const isIntegration = isStateValid?.payload?.action === "repo-integration";
    return renderPopupResponse(res, {
      success: false,
      error: err.message || "Failed to authenticate with GitHub",
      errorType: isIntegration ? "GITHUB_INTEGRATION_ERROR" : "GITHUB_OAUTH_ERROR",
    });
  }
};
