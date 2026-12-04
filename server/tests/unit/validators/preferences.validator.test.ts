import assert from "node:assert/strict";
import { test } from "node:test";
import User from "../../../models/user.model.js";
import { DEFAULT_PREFERENCES, normalizePreferences, preferencesPatchSchema } from "../../../validators/preferences.validator.js";

test("new accounts persist the specified appearance defaults and legacy users receive them on reads", () => {
  const user = new User({ email: "preferences@example.com" });
  assert.deepEqual(user.toObject().preferences, DEFAULT_PREFERENCES);
  assert.equal(user.preferences?.displayMode, "light");
  assert.equal(user.preferences?.accentEnabled, false);
  assert.equal(user.preferences?.glassIntensity, 60);
  assert.deepEqual(normalizePreferences(undefined), DEFAULT_PREFERENCES);
  assert.deepEqual(normalizePreferences({ displayMode: "dark", glassIntensity: -1, secret: "hidden" }), { ...DEFAULT_PREFERENCES, displayMode: "dark" });
});

test("preference patches reject foreign account IDs, unknown fields, coercion, and invalid settings", () => {
  for (const patch of [{}, { userId: "other", displayMode: "dark" }, { role: "Admin" }, { glassIntensity: 100.5 }, { glassIntensity: -1 }, { glassIntensity: 101 }, { glassIntensity: "60" }, { accentEnabled: "false" }, { accentColor: "#fff" }, { displayMode: "invalid" }, { "preferences.displayMode": "dark" }]) {
    assert.equal(preferencesPatchSchema.safeParse(patch).success, false, JSON.stringify(patch));
  }
  assert.deepEqual(preferencesPatchSchema.parse({ displayMode: "dark", accentEnabled: false, glassIntensity: 0 }), { displayMode: "dark", accentEnabled: false, glassIntensity: 0 });
});
