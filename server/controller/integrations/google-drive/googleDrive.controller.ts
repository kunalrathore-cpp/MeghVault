import { safeLogError } from "../../../utils/safeLogError.util.js";
import { writeImportEvent } from "../../../utils/importEvents.util.js";
import Directory from "../../../models/directory.model.js";
import User from "../../../models/user.model.js";
import {
  generateDriveAuthUrl,
  exchangeDriveCode,
  saveUserDriveCredentials,
  getAuthenticatedDriveClient,
} from "../../../services/integrations/google-drive/googleDriveAuth.service.js";
import { importGoogleDriveBatch } from "../../../services/integrations/google-drive/googleDriveImport.service.js";
import { generateOAuthState, validateOAuthState } from "../../../utils/oauthState.util.js";
import { renderPopupResponse } from "../../../utils/oauthPopup.util.js";

/**
 * Generate Google Drive authorization URL for popup window
 */
export async function getAuthUrlHandler(req, res) {
  try {
    const user = req.foundUser;
    const state = generateOAuthState(res, {
      action: "google-drive-import",
      userId: user._id.toString(),
    });
    const authUrl = generateDriveAuthUrl(state);
    return res.status(200).json({ url: authUrl });
  } catch (error) {
    console.error("Error generating Google Drive auth URL:", safeLogError(error));
    return res.status(500).json({ error: "Could not start Google Drive authorization." });
  }
}

/**
 * Validate the signed OAuth state before attaching Drive credentials to a user.
 * All popup responses use the configured client origin and the shared callback channel.
 */
export async function callbackHandler(req, res) {
  const { code, error: oauthError } = req.query;
  const oauthState = validateOAuthState(req, res);
  const userId = oauthState?.payload?.userId;

  if (
    !oauthState?.valid ||
    oauthState.payload?.action !== "google-drive-import" ||
    typeof userId !== "string" ||
    !/^[a-f\d]{24}$/i.test(userId)
  ) {
    return renderPopupResponse(res, {
      success: false,
      error: "Security validation failed. Start the Google Drive connection again.",
      errorType: "GOOGLE_DRIVE_ERROR",
    });
  }

  if (oauthError) {
    return renderPopupResponse(res, {
      success: false,
      error: oauthError === "access_denied"
        ? "Google Drive connection was cancelled."
        : "Google Drive authorization was not completed.",
      errorType: "GOOGLE_DRIVE_ERROR",
    });
  }

  if (typeof code !== "string" || !code) {
    return renderPopupResponse(res, {
      success: false,
      error: "Google did not return an authorization code. Try connecting again.",
      errorType: "GOOGLE_DRIVE_ERROR",
    });
  }

  try {
    const { tokens, email } = await exchangeDriveCode(code);
    await saveUserDriveCredentials(userId, { tokens, email });
    return renderPopupResponse(res, {
      success: true,
      successType: "GOOGLE_DRIVE_CONNECTED",
      errorType: "GOOGLE_DRIVE_ERROR",
    });
  } catch (error) {
    console.error("Google Drive callback handling failed:", safeLogError(error));
    return renderPopupResponse(res, {
      success: false,
      error: "Google Drive could not be connected. Please try again.",
      errorType: "GOOGLE_DRIVE_ERROR",
    });
  }
}
export async function getStatusHandler(req, res) {
  try {
    const user = req.foundUser;
    const integration = user.integrations?.googleDrive;

    if (!integration?.connected) {
      return res.status(200).json({ connected: false });
    }

    try {
      const { accessToken, email } = await getAuthenticatedDriveClient(user._id);
      return res.status(200).json({
        connected: true,
        email: email || integration.email,
        accessToken,
      });
    } catch (err) {
      console.warn("Google Drive token verification failed:", safeLogError(err));
      return res.status(200).json({
        connected: false,
        message: "Google Drive session expired, please reconnect.",
      });
    }
  } catch (error) {
    console.error("Error retrieving Google Drive status:", safeLogError(error));
    return res.status(500).json({ error: "Failed to retrieve status" });
  }
}

/**
 * List files and folders from user's Google Drive securely server-to-server
 */
export async function listFilesHandler(req, res) {
  try {
    const user = req.foundUser;
    const { folderId = "root", search = "", pageToken } = req.query;

    const { drive } = await getAuthenticatedDriveClient(user._id);

    let q = "trashed = false";
    if (search && search.trim()) {
      const safeSearch = search.trim().replace(/'/g, "\\'");
      q += ` and name contains '${safeSearch}'`;
    } else {
      q += ` and '${folderId || "root"}' in parents`;
    }

    const response = await drive.files.list({
      q,
      fields:
        "nextPageToken, files(id, name, mimeType, iconLink, thumbnailLink, size, modifiedTime)",
      orderBy: "folder,name",
      pageSize: 100,
      pageToken: pageToken || undefined,
    });

    return res.status(200).json({
      files: response.data.files || [],
      nextPageToken: response.data.nextPageToken || null,
      folderId: folderId || "root",
    });
  } catch (error) {
    console.error("Error listing Google Drive files:", safeLogError(error));
    return res.status(500).json({
      error: error.message || "Failed to list files from Google Drive",
    });
  }
}

/**
 * Import chosen files/folders into a target directory in MeghVault.
 * Streams real-time progress events using NDJSON so the browser progress bar never freezes,
 * and handles client cancellation immediately.
 */
export async function importItemsHandler(req, res) {
  const abortController = new AbortController();
  let isAborted = false;

  res.on("close", () => {
    if (!res.writableEnded) {
      isAborted = true;
      abortController.abort();
    }
  });

  req.on("aborted", () => {
    isAborted = true;
    abortController.abort();
  });

  try {
    const user = req.foundUser;
    const { items, targetDirId } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "No items provided for import" });
    }

    const effectiveTargetDirId = targetDirId || user.rootDirId;

    const directory = await Directory.findOne({
      _id: effectiveTargetDirId,
      userId: user._id,
    }).lean();

    if (!directory) {
      return res.status(404).json({ error: "Target directory not found" });
    }

    const { drive } = await getAuthenticatedDriveClient(user._id);

    // Set NDJSON streaming headers to deliver real-time progress
    res.setHeader("Content-Type", "application/x-ndjson");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no"); // Disable proxy buffering if behind Nginx

    const sendEvent = (data) => writeImportEvent(res, data);

    const importResults = await importGoogleDriveBatch({
      drive,
      items,
      userId: user._id,
      targetDirId: effectiveTargetDirId,
      signal: abortController.signal,
      checkAborted: () => isAborted || abortController.signal.aborted,
      onProgress: (progressData) => {
        sendEvent(progressData);
      },
    });

    const wasCancelled = importResults && "cancelled" in importResults ? importResults.cancelled : false;
    if (isAborted || abortController.signal.aborted || wasCancelled) {
      sendEvent({ type: "cancelled", error: "Import cancelled" });
      if (!res.writableEnded) res.end();
      return;
    }

    sendEvent({
      type: "complete",
      message: "Import finished successfully",
      ...importResults,
    });
    if (!res.writableEnded) res.end();
  } catch (error) {
    if (isAborted || abortController.signal.aborted) {
      if (!res.headersSent) {
        return res.status(499).json({ error: "Import cancelled" });
      }
      if (!res.writableEnded) {
        res.write(JSON.stringify({ type: "cancelled", error: "Import cancelled" }) + "\n");
        res.end();
      }
      return;
    }

    console.error("Error during Google Drive batch import:", safeLogError(error));
    if (!res.headersSent) {
      return res.status(500).json({ error: error.message || "Import failed" });
    }
    if (!res.writableEnded) {
      res.write(JSON.stringify({ type: "error", error: error.message || "Import failed" }) + "\n");
      res.end();
    }
  }
}

/**
 * Disconnect Google Drive integration
 */
export async function disconnectHandler(req, res) {
  try {
    const user = req.foundUser;
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          "integrations.googleDrive.connected": false,
          "integrations.googleDrive.refreshToken": null,
          "integrations.googleDrive.accessToken": null,
          "integrations.googleDrive.expiryDate": null,
        },
      }
    );
    return res.status(200).json({ message: "Google Drive disconnected successfully" });
  } catch (error) {
    console.error("Error disconnecting Google Drive:", safeLogError(error));
    return res.status(500).json({ error: "Failed to disconnect Google Drive" });
  }
}
