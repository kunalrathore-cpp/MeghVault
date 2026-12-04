import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import mongoose from "mongoose";
import { encodeThumbnail, getThumbnail, THUMBNAIL_MAX_SOURCE_BYTES } from "../../../services/thumbnail.service.js";

test("thumbnails are bounded WebP, retain aspect ratio and do not upscale", async () => {
  const source = await sharp({ create: { width: 1600, height: 800, channels: 3, background: "red" } }).png().toBuffer();
  const output = await encodeThumbnail(source);
  const meta = await sharp(output).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.width, 480); assert.equal(meta.height, 240);
  const tiny = await sharp({ create: { width: 20, height: 10, channels: 3, background: "blue" } }).png().toBuffer();
  assert.equal((await sharp(await encodeThumbnail(tiny)).metadata()).width, 20);
});

test("decoder rejects malformed, oversized, vector and excessive-pixel images", async () => {
  await assert.rejects(encodeThumbnail(Buffer.from("not an image")));
  await assert.rejects(encodeThumbnail(Buffer.alloc(THUMBNAIL_MAX_SOURCE_BYTES + 1)), /too large/);
  await assert.rejects(encodeThumbnail(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>')), /Unsupported/);
  const large = await sharp({ create: { width: 5000, height: 5000, channels: 3, background: "red" } }).png().toBuffer();
  await assert.rejects(encodeThumbnail(large), /pixel limit/);
});

test("browser revalidation uses persisted ETag without contacting R2; leases suppress duplicate generation", async () => {
  const previous = mongoose.connection.db;
  const file = { _id: new mongoose.Types.ObjectId(), name: "image.png", size: 100n, storageKey: "storage/image.png", storageProvider: "r2" };
  let saved: any = { state: "ready", etag: '"test"' };
  Reflect.set(mongoose.connection, "db", { collection: () => ({ findOne: async () => saved }) });
  try {
    const result = await getThumbnail(file, 'W/"test"');
    assert.deepEqual(result, { etag: '"test"', unchanged: true });
    saved = { state: "working", leaseUntil: new Date(Date.now() + 60_000) };
    assert.equal(await getThumbnail(file), null);
    assert.equal(await getThumbnail({ ...file, size: BigInt(THUMBNAIL_MAX_SOURCE_BYTES + 1) }), null);
  } finally { Reflect.set(mongoose.connection, "db", previous); }
});
