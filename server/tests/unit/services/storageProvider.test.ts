import assert from "node:assert/strict";
import { test } from "node:test";
import { activeStorageProvider, parseStoredProfile, recordProvider } from "../../../services/storageProvider.service.js";

test("storage defaults to R2 and rejects a retired or misconfigured provider", () => {
  const previous = process.env.STORAGE_PROVIDER;
  try {
    delete process.env.STORAGE_PROVIDER;
    assert.equal(activeStorageProvider(), "r2");
    process.env.STORAGE_PROVIDER = "retired-provider";
    assert.throws(() => activeStorageProvider(), /must be r2/);
    assert.equal(recordProvider("r2"), "r2");
    for (const value of [undefined, null, "retired-provider"]) {
      assert.throws(() => recordProvider(value), /not assigned/);
    }
  } finally {
    if (previous === undefined) delete process.env.STORAGE_PROVIDER;
    else process.env.STORAGE_PROVIDER = previous;
  }
});

test("profile references accept only canonical R2 profile keys", () => {
  const key = "profile/64b000000000000000000001.webp";
  assert.deepEqual(parseStoredProfile(`r2:${key}`), { provider: "r2", key });
  for (const value of [`retired:${key}`, "r2:profile/../secret.webp", "r2:storage/file.webp", null]) {
    assert.equal(parseStoredProfile(value), null);
  }
});
