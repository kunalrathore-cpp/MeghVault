import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { splitFileName, validateRename } from "../../../../lib/files/rename";

test("rename splits only the final extension and preserves dotfiles", () => {
  for (const name of ["photo.jpg", "archive.tar.gz", "README", ".env", "..env", "...", "report.", "résumé.PDF"]) {
    const parts = splitFileName(name);
    assert.equal(parts.extension, path.extname(name), name);
    assert.equal(parts.base + parts.extension, name);
  }
});

test("file rename cannot change, remove, or add an extension", () => {
  const file = { kind: "file" as const, name: "photo.jpg" };
  assert.equal(validateRename(file, "  Family photo.jpg  "), "Family photo.jpg");
  for (const name of ["photo.png", "photo", "photo.JPG", "photo.jpg.exe", ".jpg"]) {
    assert.throws(() => validateRename(file, name), /extension cannot be changed/);
  }
  assert.throws(() => validateRename({ ...file, name: "README" }, "README.txt"));
  assert.equal(validateRename({ kind: "folder", name: "photos.jpg" }, "Photos 2026"), "Photos 2026");
});
