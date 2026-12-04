import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { validate } from "../../../middlewares/validate.middleware.js";
import { safeFilenameSchema, accessQuerySchema } from "../../../validators/common.validator.js";
import { createDirValidator } from "../../../validators/directory.validator.js";
import { googleDriveListValidator, githubRepositoryListValidator, googlePhotosImportValidator } from "../../../validators/integrations/integration.validator.js";
import { publicShareTokenParamValidator } from "../../../validators/share.validator.js";
import { renderPopupResponse } from "../../../utils/oauthPopup.util.js";
import { generateRandomAvatarSync } from "../../../services/avatar.service.js";

test("validation preserves opaque tokens and exact schema transforms", async () => {
  const raw = "<opaque>&token=1";
  const req: any = { body: { securityKey: raw, name: " Alice & Bob " } };
  let passed = false;
  await validate({ body: z.object({ securityKey: z.string(), name: z.string().trim() }) })(req, {} as any, () => { passed = true; });
  assert.equal(passed, true);
  assert.deepEqual(req.body, { securityKey: raw, name: "Alice & Bob" });
});

test("header normalization is applied and invalid names are rejected instead of rewritten", async () => {
  const req: any = { headers: { dirname: "  Reports & Notes  ", authorization: "opaque" } };
  await validate(createDirValidator)(req, {} as any, () => {});
  assert.equal(req.headers.dirname, "Reports & Notes");
  assert.equal(req.headers.authorization, "opaque");
  for (const name of [".", "..", "../bad", "<img src=x>", "bad\u0000name"]) {
    assert.equal(safeFilenameSchema.safeParse(name).success, false, name);
  }
});

test("query schemas reject objects, repeated scalar values and excessive provider pagination", () => {
  assert.equal(googleDriveListValidator.query.safeParse({ folderId: { $ne: null } }).success, false);
  assert.equal(accessQuerySchema.safeParse({ ticket: ["a", "b"] }).success, false);
  assert.equal(githubRepositoryListValidator.query.safeParse({ perPage: 101 }).success, false);
  assert.equal(githubRepositoryListValidator.query.safeParse({ page: "NaN" }).success, false);
  assert.equal(githubRepositoryListValidator.query.parse({ page: "2" }).page, 2);
  assert.equal(publicShareTokenParamValidator.query.safeParse({ fileId: "invalid" }).success, false);
  assert.equal(googlePhotosImportValidator.body.safeParse({ items: Array(201).fill({ id: "x" }) }).success, false);
});

test("malformed queries stop before the handler and report the correct input location", async () => {
  let status = 0;
  let payload: any;
  let continued = false;
  const req: any = { query: { search: { $ne: null } } };
  const res: any = { status(value: number) { status = value; return this; }, json(value: unknown) { payload = value; return this; } };
  await validate(googleDriveListValidator)(req, res, () => { continued = true; });
  assert.equal(continued, false);
  assert.equal(status, 400);
  assert.equal(payload.details[0].location, "query");
});

test("popup HTML escapes provider text and generated avatars contain no active markup", () => {
  let html = "";
  const res: any = { setHeader() {}, status() { return this; }, send(value: string) { html = value; } };
  renderPopupResponse(res, { success: false, error: '</script><img src=x onerror="alert(1)">' });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes("\\u003c/script\\u003e"));
  const svg = decodeURIComponent(generateRandomAvatarSync('<script>alert(1)</script>').split(",").slice(1).join(","));
  assert.doesNotMatch(svg, /<script|onload=|onerror=/i);
});
