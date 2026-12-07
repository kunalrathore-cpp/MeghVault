import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { act, createElement, useRef } from "react";
import { createRoot } from "react-dom/client";
import { PREVIEW_ESCAPE_EVENT, usePreviewFullscreen } from "../../../components/files/previews/usePreviewFullscreen";

const { JSDOM } = createRequire(new URL("../../../../server/package.json", import.meta.url))("jsdom");
async function harness() {
  const dom = new JSDOM('<div id="root"></div>', { url: "https://app.example" });
  const keys = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  const originals = new Map(Object.keys(keys).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(keys)) Object.defineProperty(globalThis, key, { value, configurable: true });
  function Preview() {
    const panel = useRef<HTMLElement>(null);
    const { expanded, toggle } = usePreviewFullscreen(panel);
    return createElement("section", { ref: panel, role: "dialog" }, createElement("button", { onClick: () => void toggle() }, expanded ? "Exit" : "Expand"));
  }
  const root = createRoot(dom.window.document.getElementById("root")!);
  await act(async () => root.render(createElement(Preview)));
  const panel = dom.window.document.querySelector("section") as HTMLElement;
  const button = dom.window.document.querySelector("button") as HTMLButtonElement;
  return { dom, panel, button, async unmount() { await act(async () => root.unmount()); }, close() {
    dom.window.close();
    for (const [key, descriptor] of originals) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); }
  } };
}

test("shared preview fallback exits on Escape and frame Escape, and cleans up on close", async () => {
  const h = await harness();
  try {
    await act(async () => h.button.click());
    assert.equal(h.panel.dataset.previewExpanded, "true");
    assert.equal(h.button.textContent, "Exit");
    const escape = new h.dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    await act(async () => h.panel.dispatchEvent(escape));
    assert.ok(escape.defaultPrevented, "first Escape exits expansion instead of closing the preview");
    assert.equal(h.panel.dataset.previewExpanded, undefined);
    assert.equal(h.button.textContent, "Expand");
    await act(async () => h.button.click());
    await act(async () => h.panel.dispatchEvent(new h.dom.window.Event(PREVIEW_ESCAPE_EVENT, { bubbles: true })));
    assert.equal(h.panel.dataset.previewExpanded, undefined, "opaque DOCX frame can exit fallback expansion");
    await act(async () => h.button.click());
    await h.unmount();
    assert.equal(h.panel.dataset.previewExpanded, undefined);
    const afterClose = new h.dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    h.dom.window.document.dispatchEvent(afterClose);
    assert.equal(afterClose.defaultPrevented, false, "closed previews must not consume keyboard events");
  } finally { h.close(); }
});

test("closing while native fullscreen is pending exits the late fullscreen session", async () => {
  const h = await harness();
  try {
    let resolve: () => void = () => {};
    let active: HTMLElement | null = null, exits = 0;
    Object.defineProperty(h.dom.window.document, "fullscreenElement", { get: () => active });
    h.dom.window.document.exitFullscreen = async () => { active = null; exits++; };
    h.panel.requestFullscreen = () => new Promise<void>(done => { resolve = () => { active = h.panel; done(); }; });
    await act(async () => h.button.click());
    await h.unmount();
    await act(async () => { resolve(); });
    assert.equal(exits, 1);
    assert.equal(active, null);
  } finally { h.close(); }
});
