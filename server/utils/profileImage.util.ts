export const PROFILE_IMAGE_MAX_BYTES = 1024 * 1024;
export const PROFILE_IMAGE_MAX_BASE64_LENGTH = 4 * Math.ceil(PROFILE_IMAGE_MAX_BYTES / 3);
export const PROFILE_IMAGE_MAX_DATA_URL_LENGTH =
  PROFILE_IMAGE_MAX_BASE64_LENGTH + "data:image/jpeg;base64,".length;
export const PROFILE_IMAGE_COOLDOWN_MS = 30 * 1000;

type ProfileImageValidation =
  | { valid: true }
  | { valid: false; status: 400 | 413; error: string };

export function validateProfileImageDataUrl(value: string): ProfileImageValidation {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]*={0,2})$/i.exec(value);
  if (!match) {
    return {
      valid: false,
      status: 400,
      error: "Profile images must be valid PNG, JPEG, or WebP image data.",
    };
  }

  const mimeType = match[1].toLowerCase();
  const base64 = match[2];
  if (base64.length > PROFILE_IMAGE_MAX_BASE64_LENGTH) {
    return { valid: false, status: 413, error: "Profile images must be 1 MB or smaller." };
  }

  const imageBytes = Buffer.from(base64, "base64");
  if (imageBytes.length > PROFILE_IMAGE_MAX_BYTES) {
    return { valid: false, status: 413, error: "Profile images must be 1 MB or smaller." };
  }
  if (!imageBytes.length || imageBytes.toString("base64") !== base64) {
    return {
      valid: false,
      status: 400,
      error: "Profile image data is invalid. Choose another image and try again.",
    };
  }

  const isPng = imageBytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = imageBytes[0] === 0xff && imageBytes[1] === 0xd8 && imageBytes[2] === 0xff;
  const isWebp =
    imageBytes.length >= 12 &&
    imageBytes.toString("ascii", 0, 4) === "RIFF" &&
    imageBytes.toString("ascii", 8, 12) === "WEBP";
  const signatureMatchesMime =
    (mimeType === "image/png" && isPng) ||
    (mimeType === "image/jpeg" && isJpeg) ||
    (mimeType === "image/webp" && isWebp);

  if (!signatureMatchesMime) {
    return {
      valid: false,
      status: 400,
      error: "The selected file does not match its image type.",
    };
  }

  return { valid: true };
}
