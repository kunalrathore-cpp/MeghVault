import assert from "node:assert/strict";
import { test } from "node:test";
import { hasUnchangedExtension } from "../../../utils/fileRename.util.js";

test("backend locks the canonical file extension, including imported extensions without a dot", () => {
  assert.equal(hasUnchangedExtension("photo.jpg", "Family.jpg", ".jpg"), true);
  assert.equal(hasUnchangedExtension("photo.jpg", "Family.jpg", "jpg"), true);
  for (const name of ["Family.png", "Family", "Family.JPG", "Family.jpg.exe", ".jpg"]) {
    assert.equal(hasUnchangedExtension("photo.jpg", name, ".jpg"), false, name);
  }
  assert.equal(hasUnchangedExtension("archive.tar.gz", "backup.gz", ".gz"), true);
  assert.equal(hasUnchangedExtension("README", "NOTES", ""), true);
  assert.equal(hasUnchangedExtension("README", "NOTES.txt", ""), false);
  assert.equal(hasUnchangedExtension(".env", ".env-production", ""), true);
  assert.equal(hasUnchangedExtension("old.png", "new.png"), true);
  // A legacy display name must not override the actual storage extension.
  assert.equal(hasUnchangedExtension("misnamed.png", "new.png", ".jpg"), false);
});
