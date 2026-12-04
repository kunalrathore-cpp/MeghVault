import assert from "node:assert/strict";
import { test } from "node:test";
import { PreferenceAutosave } from "../../../lib/preference-autosave";
import { PreferenceRequestError } from "../../../lib/api/preferences";
import { DEFAULT_PREFERENCES, type PreferencePatch, type PreferenceStatus, type UserPreferences } from "../../../lib/preferences";

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

test("slider bursts coalesce into one changed-field patch and unchanged values do not save", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const patches: PreferencePatch[] = [];
  const saver = new PreferenceAutosave(DEFAULT_PREFERENCES, {
    save: async (patch) => { patches.push(patch); return { ...DEFAULT_PREFERENCES, ...patch }; }, apply: () => {}, status: () => {},
  });
  try {
    saver.change(DEFAULT_PREFERENCES);
    t.mock.timers.tick(2000); await flush(); assert.equal(patches.length, 0);
    for (const glassIntensity of [61, 62, 75]) { saver.change({ ...DEFAULT_PREFERENCES, glassIntensity }); t.mock.timers.tick(200); }
    assert.equal(patches.length, 0);
    t.mock.timers.tick(600); await flush();
    assert.deepEqual(patches, [{ glassIntensity: 75 }]);
    saver.change({ ...DEFAULT_PREFERENCES, glassIntensity: 75 });
    t.mock.timers.tick(10_000); await flush(); assert.equal(patches.length, 1);
  } finally { saver.dispose(); }
});

test("edits during a slow save are preserved and unrelated remote fields are rebased", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let finish!: (value: UserPreferences) => void;
  let applied: UserPreferences | undefined;
  const patches: PreferencePatch[] = [];
  const saver = new PreferenceAutosave(DEFAULT_PREFERENCES, {
    save: (patch) => {
      patches.push(patch);
      if (patches.length === 1) return new Promise((resolve) => { finish = resolve; });
      return Promise.resolve({ ...DEFAULT_PREFERENCES, cardRadiusStyle: "more-rounded", ...patch });
    },
    apply: (preferences) => { applied = preferences; }, status: () => {},
  });
  try {
    saver.change({ ...DEFAULT_PREFERENCES, displayMode: "dark" });
    t.mock.timers.tick(800); await flush();
    saver.change({ ...DEFAULT_PREFERENCES, glassIntensity: 80 });
    t.mock.timers.tick(5000); await flush(); assert.equal(patches.length, 1);
    finish({ ...DEFAULT_PREFERENCES, displayMode: "dark", cardRadiusStyle: "more-rounded" }); await flush();
    assert.equal(applied?.displayMode, "light");
    assert.equal(applied?.glassIntensity, 80);
    assert.equal(applied?.cardRadiusStyle, "more-rounded");
    t.mock.timers.tick(800); await flush();
    assert.deepEqual(patches[1], { displayMode: "light", glassIntensity: 80 });
  } finally { saver.dispose(); }
});

test("429 retries respect Retry-After and retain unsaved changes", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let calls = 0;
  let status: PreferenceStatus | undefined;
  let pending: PreferencePatch = {};
  const saver = new PreferenceAutosave(DEFAULT_PREFERENCES, {
    save: async (patch) => { if (++calls === 1) throw new PreferenceRequestError("Slow down", 429, 60_000); return { ...DEFAULT_PREFERENCES, ...patch }; },
    apply: () => {}, status: (next, patch) => { status = next; pending = patch; },
  });
  try {
    saver.change({ ...DEFAULT_PREFERENCES, displayMode: "dark" });
    t.mock.timers.tick(800); await flush();
    assert.equal(status, "retrying"); assert.deepEqual(pending, { displayMode: "dark" });
    t.mock.timers.tick(59_999); await flush(); assert.equal(calls, 1);
    t.mock.timers.tick(1); await flush(); assert.equal(calls, 2); assert.equal(status, "saved");
  } finally { saver.dispose(); }
});

test("lost responses resend reverted fields because the original write may have committed", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let fail!: (error: Error) => void;
  const patches: PreferencePatch[] = [];
  const saver = new PreferenceAutosave(DEFAULT_PREFERENCES, {
    save: (patch) => { patches.push(patch); return patches.length === 1 ? new Promise((_resolve, reject) => { fail = reject; }) : Promise.resolve({ ...DEFAULT_PREFERENCES, ...patch }); },
    apply: () => {}, status: () => {},
  });
  try {
    saver.change({ ...DEFAULT_PREFERENCES, displayMode: "dark" });
    t.mock.timers.tick(800); await flush();
    saver.change(DEFAULT_PREFERENCES);
    fail(new TypeError("Response lost")); await flush();
    t.mock.timers.tick(2500); await flush();
    assert.deepEqual(patches, [{ displayMode: "dark" }, { displayMode: "light" }]);
  } finally { saver.dispose(); }
});

test("disposal cancels scheduled writes and aborts in-flight writes", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let signal: AbortSignal | undefined;
  let calls = 0;
  const saver = new PreferenceAutosave(DEFAULT_PREFERENCES, {
    save: async (_patch, currentSignal) => { calls++; signal = currentSignal; return new Promise(() => {}); }, apply: () => {}, status: () => {},
  });
  saver.change({ ...DEFAULT_PREFERENCES, glassIntensity: 90 });
  t.mock.timers.tick(800); await flush();
  saver.dispose();
  assert.equal(signal?.aborted, true);
  t.mock.timers.tick(100_000); await flush(); assert.equal(calls, 1);
});
