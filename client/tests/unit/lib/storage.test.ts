import assert from "node:assert/strict";
import { test } from "node:test";
import { storagePercentage, validateStorageSize, type StorageSummary } from "../../../lib/storage";

const storage: StorageSummary = { ownerId: "test", maximumInBytes: "100", usedInBytes: "60", reservedInBytes: "10", availableInBytes: "40", availableForUploadInBytes: "30" };

test("client checks remaining capacity after active upload reservations", () => {
  assert.doesNotThrow(() => validateStorageSize({ name: "fits", size: 30 }, storage));
  assert.throws(() => validateStorageSize({ name: "oversized", size: 31 }, storage), /Not enough available storage/);
  assert.throws(() => validateStorageSize({ name: "full", size: 0 }, { ...storage, availableForUploadInBytes: "0" }));
  assert.throws(() => validateStorageSize({ name: "unknown", size: 1 }, undefined), /loading/);
});

test("storage percentages remain exact for Long values and clamp safely", () => {
  assert.equal(storagePercentage(storage), 60);
  assert.equal(storagePercentage({ ...storage, maximumInBytes: "90071992547409930", usedInBytes: "45035996273704965" }), 50);
  assert.equal(storagePercentage({ ...storage, maximumInBytes: "0" }), 100);
  assert.equal(storagePercentage({ ...storage, usedInBytes: "200" }), 100);
});
