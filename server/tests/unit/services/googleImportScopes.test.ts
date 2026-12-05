import assert from "node:assert/strict";
import { test } from "node:test";

test("import authorization preserves full Drive read access and uses supported Photos Picker access", async () => {
  const keys = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_DRIVE_REDIRECT_URI", "GOOGLE_PHOTOS_REDIRECT_URI"] as const;
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "test-only-not-a-real-secret",
    GOOGLE_DRIVE_REDIRECT_URI: "https://api.example.test/api/google-drive/callback",
    GOOGLE_PHOTOS_REDIRECT_URI: "https://api.example.test/api/google-photos/callback",
  });
  try {
    const { generateDriveAuthUrl } = await import("../../../services/integrations/google-drive/googleDriveAuth.service.js");
    const { generatePhotosAuthUrl } = await import("../../../services/integrations/google-photos/googlePhotosAuth.service.js");
    const drive = new URL(generateDriveAuthUrl("drive-state"));
    const photos = new URL(generatePhotosAuthUrl("photos-state"));
    assert.deepEqual(drive.searchParams.get("scope")?.split(" "), [
      "https://www.googleapis.com/auth/drive.readonly",
      "https://www.googleapis.com/auth/userinfo.email",
    ]);
    assert.deepEqual(photos.searchParams.get("scope")?.split(" "), [
      "https://www.googleapis.com/auth/photospicker.mediaitems.readonly",
      "https://www.googleapis.com/auth/userinfo.email",
      "https://www.googleapis.com/auth/userinfo.profile",
    ]);
    for (const url of [drive, photos]) {
      assert.equal(url.searchParams.get("access_type"), "offline");
      assert.equal(url.searchParams.get("prompt"), "consent");
      assert.equal(url.hostname, "accounts.google.com");
    }
    assert.equal(photos.searchParams.get("state"), "photos-state");
    assert.equal(drive.searchParams.get("state"), "drive-state");
  } finally {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
});
