import { safeLogError } from "../../../utils/safeLogError.util.js";
import { writeImportEvent } from "../../../utils/importEvents.util.js";
import Directory from "../../../models/directory.model.js";
import User from "../../../models/user.model.js";
import { generateOAuthState, validateOAuthState } from "../../../utils/oauthState.util.js";
import { renderPopupResponse } from "../../../utils/oauthPopup.util.js";
import {
  generatePhotosAuthUrl,
  exchangePhotosCode,
  saveUserPhotosCredentials,
  getAuthenticatedPhotosClient,
} from "../../../services/integrations/google-photos/googlePhotosAuth.service.js";
import {
  listPhotosAlbums,
  listPhotosMediaItems,
  importGooglePhotosBatch,
  createPickerSession,
  getPickerSession,
  listPickerSessionMediaItems,
} from "../../../services/integrations/google-photos/googlePhotosImport.service.js";

/**
 * Generate Google Photos authorization URL for popup window
 */
export async function getAuthUrlHandler(req, res) {
  try {
    const user = req.foundUser;
    const state = generateOAuthState(res, {
      action: "google-photos-import",
      userId: user._id.toString(),
    });
    const authUrl = generatePhotosAuthUrl(state);
    return res.status(200).json({ url: authUrl });
  } catch (error) {
    console.error("Error generating Google Photos auth URL:", safeLogError(error));
    return res.status(500).json({ error: "Could not start Google Photos authorization." });
  }
}

/**
 * Validate the signed OAuth state before attaching Photos credentials to a user.
 * All popup responses use the configured client origin and the shared callback channel.
 */
export async function callbackHandler(req, res) {
  const { code, error: oauthError } = req.query;
  const oauthState = validateOAuthState(req, res);
  const userId = oauthState?.payload?.userId;

  if (
    !oauthState?.valid ||
    oauthState.payload?.action !== "google-photos-import" ||
    typeof userId !== "string" ||
    !/^[a-f\d]{24}$/i.test(userId)
  ) {
    return renderPopupResponse(res, {
      success: false,
      error: "Security validation failed. Start the Google Photos connection again.",
      errorType: "GOOGLE_PHOTOS_ERROR",
    });
  }

  if (oauthError) {
    return renderPopupResponse(res, {
      success: false,
      error: oauthError === "access_denied"
        ? "Google Photos connection was cancelled."
        : "Google Photos authorization was not completed.",
      errorType: "GOOGLE_PHOTOS_ERROR",
    });
  }

  if (typeof code !== "string" || !code) {
    return renderPopupResponse(res, {
      success: false,
      error: "Google did not return an authorization code. Try connecting again.",
      errorType: "GOOGLE_PHOTOS_ERROR",
    });
  }

  try {
    const { tokens, email } = await exchangePhotosCode(code);
    await saveUserPhotosCredentials(userId, { tokens, email });
    return renderPopupResponse(res, {
      success: true,
      successType: "GOOGLE_PHOTOS_CONNECTED",
      errorType: "GOOGLE_PHOTOS_ERROR",
    });
  } catch (error) {
    console.error("Google Photos callback handling failed:", safeLogError(error));
    return renderPopupResponse(res, {
      success: false,
      error: "Google Photos could not be connected. Please try again.",
      errorType: "GOOGLE_PHOTOS_ERROR",
    });
  }
}
export async function getStatusHandler(req, res) {
  try {
    const user = req.foundUser;
    const integration = user.integrations?.googlePhotos;

    if (!integration?.connected) {
      return res.status(200).json({ connected: false });
    }

    try {
      const { email } = await getAuthenticatedPhotosClient(user._id);
      return res.status(200).json({
        connected: true,
        email: email || integration.email,
      });
    } catch (err) {
      console.warn("Google Photos token verification failed:", safeLogError(err));
      return res.status(200).json({
        connected: false,
        message: "Google Photos session expired, please reconnect.",
      });
    }
  } catch (error) {
    console.error("Error retrieving Google Photos status:", safeLogError(error));
    return res.status(500).json({ error: "Failed to retrieve status" });
  }
}

/**
 * List albums from user's Google Photos Library
 */
export async function listAlbumsHandler(req, res) {
  try {
    const user = req.foundUser;
    const { pageToken } = req.query;

    const { accessToken } = await getAuthenticatedPhotosClient(user._id);
    const result = await listPhotosAlbums(accessToken, pageToken);

    return res.status(200).json(result);
  } catch (error) {
    const isLegacyRestricted =
      error.message?.includes("insufficient authentication scopes") ||
      error.message?.includes("PERMISSION_DENIED");

    if (isLegacyRestricted) {
      return res.status(200).json({ albums: [], legacyRestricted: true });
    }

    console.error("Error listing Google Photos albums:", safeLogError(error));
    return res.status(500).json({
      error: error.message || "Failed to list Google Photos albums",
    });
  }
}

/**
 * List media items (photos & videos) from user's Google Photos Library or an Album
 */
export async function listMediaItemsHandler(req, res) {
  try {
    const user = req.foundUser;
    const { albumId, pageToken, pageSize = 100 } = req.query;

    const { accessToken } = await getAuthenticatedPhotosClient(user._id);
    const result = await listPhotosMediaItems(accessToken, {
      albumId: albumId || null,
      pageToken: pageToken || null,
      pageSize: Number(pageSize) || 100,
    });

    return res.status(200).json(result);
  } catch (error) {
    const isLegacyRestricted =
      error.message?.includes("insufficient authentication scopes") ||
      error.message?.includes("PERMISSION_DENIED");

    if (isLegacyRestricted) {
      return res.status(200).json({ mediaItems: [], legacyRestricted: true });
    }

    console.error("Error listing Google Photos media items:", safeLogError(error));
    return res.status(500).json({
      error: error.message || "Failed to list Google Photos media items",
    });
  }
}

/**
 * Import chosen Google Photos and Albums into a target directory in MeghVault.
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

    const { accessToken } = await getAuthenticatedPhotosClient(user._id);

    // Set NDJSON streaming headers to deliver real-time progress
    res.setHeader("Content-Type", "application/x-ndjson");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");

    const sendEvent = (data) => writeImportEvent(res, data);

    const importResults = await importGooglePhotosBatch({
      accessToken,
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

    console.error("Error during Google Photos batch import:", safeLogError(error));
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
 * Disconnect Google Photos integration
 */
export async function disconnectHandler(req, res) {
  try {
    const user = req.foundUser;
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          "integrations.googlePhotos.connected": false,
          "integrations.googlePhotos.refreshToken": null,
          "integrations.googlePhotos.accessToken": null,
          "integrations.googlePhotos.expiryDate": null,
          "integrations.googlePhotos.email": null,
        },
      }
    );
    return res.status(200).json({ message: "Google Photos disconnected successfully" });
  } catch (error) {
    console.error("Error disconnecting Google Photos:", safeLogError(error));
    return res.status(500).json({ error: "Failed to disconnect Google Photos" });
  }
}

/**
 * Create Google Photos native picker session (Picker API)
 */
export async function createPickerSessionHandler(req, res) {
  try {
    const user = req.foundUser;
    const { accessToken } = await getAuthenticatedPhotosClient(user._id);
    const session = await createPickerSession(accessToken);
    return res.status(200).json(session);
  } catch (error) {
    console.error("Error creating Google Photos picker session:", safeLogError(error));
    return res.status(500).json({ error: error.message || "Failed to create picker session" });
  }
}

/**
 * Check Google Photos native picker session status (Picker API)
 */
export async function getPickerSessionStatusHandler(req, res) {
  try {
    const user = req.foundUser;
    const { sessionId } = req.params;
    const { accessToken } = await getAuthenticatedPhotosClient(user._id);
    const session = await getPickerSession(accessToken, sessionId);
    return res.status(200).json({
      sessionId: session.id,
      mediaItemsSet: Boolean(session.mediaItemsSet),
    });
  } catch (error) {
    console.error("Error checking Google Photos picker session status:", safeLogError(error));
    return res.status(500).json({ error: error.message || "Failed to check session status" });
  }
}

/**
 * Get items selected in Google Photos native picker session (Picker API)
 */
export async function getPickerSessionItemsHandler(req, res) {
  try {
    const user = req.foundUser;
    const { sessionId } = req.params;
    const { pageToken } = req.query;
    const { accessToken } = await getAuthenticatedPhotosClient(user._id);

    const { mediaItems, nextPageToken } = await listPickerSessionMediaItems(
      accessToken,
      sessionId,
      pageToken
    );

    console.log(
      `[GooglePhotosController] Retrieved ${mediaItems.length} picked items for session ${sessionId}`
    );

    // Transform into MeghVault standardized item structures
    const items = mediaItems.map((item) => {
      const mf = item.mediaFile || {};
      const isVideo = Boolean(
        item.type === "VIDEO" ||
        mf.mediaFileMetadata?.video ||
        (mf.mimeType || "").startsWith("video/")
      );

      const resolvedName = mf.filename || item.filename || (isVideo ? "Video.mp4" : "Photo.jpg");
      const resolvedBaseUrl = mf.baseUrl || item.baseUrl;

      return {
        id: item.id,
        name: resolvedName,
        filename: resolvedName,
        mimeType: mf.mimeType || item.mimeType || (isVideo ? "video/mp4" : "image/jpeg"),
        baseUrl: resolvedBaseUrl,
        type: isVideo ? "video" : "file",
        mediaFile: mf,
        isPickerApi: true,
      };
    });

    return res.status(200).json({
      items,
      nextPageToken,
    });
  } catch (error) {
    console.error("Error fetching Google Photos picker session items:", safeLogError(error));
    return res.status(500).json({ error: error.message || "Failed to fetch session items" });
  }
}
