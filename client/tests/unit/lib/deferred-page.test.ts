import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { deferredPage } from "../../../src/deferred-page";
import { requireSession } from "../../../lib/auth/session";

test("guest redirects never import private route bundles, authorized renders do", async (t) => {
  const previousBase = process.env.VITE_API_BASE_URL;
  process.env.VITE_API_BASE_URL = "https://api.example/api";
  t.after(() => {
    if (previousBase === undefined) delete process.env.VITE_API_BASE_URL;
    else process.env.VITE_API_BASE_URL = previousBase;
  });
  let authorized = false;
  t.mock.method(globalThis, "fetch", async () => Response.json({ role: "User" }, { status: authorized ? 200 : 401 }));
  let imports = 0;
  const page = deferredPage(async () => {
    imports++;
    return { default: () => createElement("h1", null, "Private workspace") };
  });
  const router = createMemoryRouter([
    { path: "/", loader: requireSession, element: page },
    { path: "/auth", element: createElement("h1", null, "Sign in") },
  ], { initialEntries: ["/"] });
  t.after(() => router.dispose());
  if (!router.state.initialized) await new Promise<void>((resolve) => {
    const unsubscribe = router.subscribe((state) => {
      if (state.initialized && state.navigation.state === "idle") { unsubscribe(); resolve(); }
    });
  });
  assert.equal(router.state.location.pathname, "/auth");
  assert.match(renderToString(createElement(RouterProvider, { router })), /Sign in/);
  assert.equal(imports, 0);

  authorized = true;
  await router.navigate("/");
  assert.equal(imports, 0, "loading must wait for rendering, even after authorization");
  renderToString(createElement(RouterProvider, { router }));
  assert.equal(imports, 1);
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(renderToString(createElement(RouterProvider, { router })), /Private workspace/);
  assert.equal(imports, 1, "resolved route modules must be reused");
});
