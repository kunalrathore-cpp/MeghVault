import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveFileUrl } from "../../../lib/validation/file-url";

test("private file URLs stay on the authenticated API and reject storage bearer links", () => {
  const api = "http://localhost:4000/api/";
  assert.equal(resolveFileUrl("/api/file/123", api), "http://localhost:4000/api/file/123");
  assert.throws(() => resolveFileUrl("https://storage.example/file?signature=abc", api));
  for (const value of ["javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "file:///etc/passwd", "http://other.example/file", "https://user:pass@example.com/file", {}]) {
    assert.throws(() => resolveFileUrl(value, api));
  }
});
