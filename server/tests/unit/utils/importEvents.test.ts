import assert from "node:assert/strict";
import { test } from "node:test";
import { PassThrough } from "node:stream";
import File from "../../../models/file.model.js";
import Directory from "../../../models/directory.model.js";
import { encodeImportEvent, writeImportEvent } from "../../../utils/importEvents.util.js";

test("completion serializes Mongoose file/folder byte counts without losing precision", () => {
  const size = 9_007_199_254_740_993n;
  const file = new File({ name: "certificate.pdf", extension: ".pdf", size });
  const directory = new Directory({ name: "Certificates", size });
  const complete = { type: "complete", importedFiles: [{ file }], importedFolders: [{ directory }], failedItems: [] };
  assert.throws(() => JSON.stringify(complete), /BigInt/i);
  const result = JSON.parse(encodeImportEvent(complete));
  assert.equal(result.type, "complete");
  assert.equal(result.importedFiles[0].file.size, size.toString());
  assert.equal(result.importedFolders[0].directory.size, size.toString());
});

test("99 percent progress is followed by a completion line with bigint metadata", () => {
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  stream.on("data", (chunk) => chunks.push(chunk));
  writeImportEvent(stream, { type: "progress", completed: 12, total: 12, percent: 99 });
  writeImportEvent(stream, { type: "complete", importedFolders: [{ directory: new Directory({ name: "Certificates", size: 17_700_000n }) }] });
  stream.end();
  const events = Buffer.concat(chunks).toString().trim().split("\n").map((line) => JSON.parse(line));
  assert.deepEqual(events.map((event) => event.type), ["progress", "complete"]);
  assert.equal(events[1].importedFolders[0].directory.size, "17700000");
});

test("unexpected serialization errors propagate instead of dropping completion", () => {
  const stream = new PassThrough();
  const cyclic: { self?: unknown } = {};
  cyclic.self = cyclic;
  assert.throws(() => writeImportEvent(stream, cyclic), /circular/i);
  stream.destroy();
});

test("events are not written after the client disconnects", () => {
  const stream = new PassThrough();
  stream.destroy();
  assert.doesNotThrow(() => writeImportEvent(stream, { type: "complete" }));
});
