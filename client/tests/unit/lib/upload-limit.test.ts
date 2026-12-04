import assert from "node:assert/strict";
import { test } from "node:test";
import { snapshotFiles, validateUploadSize } from "../../../lib/upload-limit";

test("selected files are snapshotted before the picker clears its live FileList", () => {
  const first = new File(["data"], "report.txt");
  const liveList = { 0: first, length: 1 } as unknown as FileList;
  const snapshot = snapshotFiles(liveList);

  // Browsers make input.files empty when input.value is reset by the change handler.
  Object.assign(liveList as unknown as { length: number }, { length: 0 });
  assert.deepEqual(snapshot, [first]);
});

test("client accepts empty and exact-limit files and rejects oversized files before upload", () => {
  const MAX_FILE_BYTES = 314_572_800;
  for (const size of [0, MAX_FILE_BYTES]) {
    assert.doesNotThrow(() => validateUploadSize({ name: "test.bin", size }, String(MAX_FILE_BYTES)));
  }
  for (const size of [MAX_FILE_BYTES + 1, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => validateUploadSize({ name: "test.bin", size }, String(MAX_FILE_BYTES)), /300 MB/);
  }
});

test("client uses a changed account policy and has no hardcoded fallback", () => {
  assert.doesNotThrow(() => validateUploadSize({ name: "test.bin", size: 400 * 1024 * 1024 }, String(500 * 1024 * 1024)));
  assert.throws(() => validateUploadSize({ name: "test.bin", size: 11 }, "10"));
  assert.throws(() => validateUploadSize({ name: "test.bin", size: 1 }, undefined), /loading/);
});
