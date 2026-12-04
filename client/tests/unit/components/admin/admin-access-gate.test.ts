import assert from "node:assert/strict";
import test from "node:test";
import * as nodeModule from "node:module";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { currentUserQueryKeys } from "../../../../lib/query-keys";

// Node has no CSS module loader; component logic still runs against real React/Query.
// The workspace runs Node 26; the frontend retains Node 20 declaration files.
const registerHooks = Reflect.get(nodeModule, "registerHooks") as (hooks: {
  load: (url: string, context: unknown, nextLoad: (url: string, context: unknown) => unknown) => unknown;
}) => { deregister: () => void };
const cssHooks = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".module.css")) return { format: "module", shortCircuit: true, source: 'export default {page: "page", pageState: "page-state", pageError: "page-error"};' };
    return nextLoad(url, context);
  },
});

test("admin gate produces identical initial markup with empty, admin, non-admin and error caches", async () => {
  const { AdminAccessGate } = await import("../../../../components/admin/AdminAccessGate");
  const outputs: string[] = [];
  for (const state of ["empty", "admin", "user", "error"]) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    if (state === "admin" || state === "user") client.setQueryData(currentUserQueryKeys.profile, { role: state === "admin" ? "Admin" : "User" });
    if (state === "error") client.getQueryCache().build(client, { queryKey: currentUserQueryKeys.profile }).setState({ status: "error", error: new Error("Unavailable"), fetchStatus: "idle" });
    const markup = renderToString(createElement(QueryClientProvider, { client }, createElement(AdminAccessGate, null, createElement("section", null, "Protected dashboard"))));
    assert.match(markup, /^<div class="page">/);
    assert.ok(markup.includes("Verifying administrator access"));
    assert.ok(!markup.includes("Protected dashboard"));
    assert.ok(!markup.includes("<main"), "The layout already provides the main landmark");
    outputs.push(markup);
    client.clear();
  }
  assert.equal(new Set(outputs).size, 1);
  cssHooks.deregister();
});
