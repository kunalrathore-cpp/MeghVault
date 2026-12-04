import assert from "node:assert/strict";
import { test } from "node:test";
import mongoose from "mongoose";
import User from "../../../models/user.model.js";
import { FREE_PLAN } from "../../../config/plans.js";
import { subscriptionForUser } from "../../../services/subscription.service.js";
import { getSubscription } from "../../../controller/subscription.controller.js";
import { updateProfileValidator } from "../../../validators/user.validator.js";
import { preferencesPatchSchema } from "../../../validators/preferences.validator.js";

const account = () => ({ _id: new mongoose.Types.ObjectId(), email: "member@example.org", plan: "free", role: "User", maxStorageInBytes: 419430400n, maxUploadSize: 104857600n, maxImportBandwidthInBytes: 524288000n });
test("new users and administrators default to Free independently of their role", async () => {
  for (const role of ["User", "Admin"]) {
    const user = new User({ email: "member@gmail.com", role, rootDirId: new mongoose.Types.ObjectId(), authProvider: { emailAuth: true } });
    await user.validate();
    assert.equal(user.plan, "free"); assert.equal(user.role, role);
    assert.equal(user.maxStorageInBytes, 524288000n, "new accounts receive exactly 500 MiB");
    assert.equal(user.maxUploadSize, FREE_PLAN.uploadInBytes);
    assert.equal(user.maxImportBandwidthInBytes, FREE_PLAN.importInBytes);
  }
});
test("existing one-GiB and custom storage allocations survive the new signup default", () => {
  for (const allocation of [1073741824n, 419430400n]) {
    const user = User.hydrate({ ...account(), maxStorageInBytes: allocation });
    assert.equal(user.maxStorageInBytes, allocation);
    assert.equal(subscriptionForUser(user as any).limits.storageInBytes, String(allocation));
    assert.equal(user.isModified("maxStorageInBytes"), false);
  }
});
test("subscription shows exact account allocations, not catalog defaults or client-supplied limits", () => {
  const user = account();
  const result = subscriptionForUser(user as any);
  assert.equal(result.plan, "free"); assert.equal(result.priceInRupees, 0);
  assert.deepEqual(result.account, { id: String(user._id), email: user.email });
  assert.equal(result.limits.storageInBytes, "419430400");
  assert.equal(result.limits.uploadInBytes, "104857600");
  assert.equal(result.limits.importInBytes, "524288000");
  assert.equal(result.limits.importCycleDays, 31);
  assert.equal(result.limits.maxSessions, 2);
});
test("unknown plans and invalid limits fail rather than mislabeling an account", () => {
  assert.throws(() => subscriptionForUser({ ...account(), plan: "paid" } as any), /not supported/);
  assert.throws(() => subscriptionForUser({ ...account(), maxStorageInBytes: -1n } as any), /unavailable/);
  assert.equal(subscriptionForUser({ ...account(), plan: undefined } as any).plan, "free");
});
test("profile and preference APIs reject plan and quota mass assignment", () => {
  for (const patch of [{ plan: "paid" }, { plan: "free" }, { role: "Admin" }, { maxStorageInBytes: "999999999" }, { maxImportBandwidthInBytes: "999999999" }]) {
    assert.equal(updateProfileValidator.body.safeParse(patch).success, false);
    assert.equal(preferencesPatchSchema.safeParse(patch).success, false);
  }
});
test("subscription endpoint is private and reads only authenticated account data", () => {
  const user = account();
  const res = { headers: {} as Record<string, string>, body: null as any, set(name: string, value: string) { this.headers[name] = value; return this; }, json(value: unknown) { this.body = value; return this; } };
  getSubscription({ foundUser: user, body: { plan: "paid" }, query: { userId: "other-account" } } as any, res as any, () => assert.fail("Unexpected middleware delegation"));
  assert.equal(res.headers["Cache-Control"], "private, no-store");
  assert.equal(res.body.subscription.account.id, String(user._id));
  assert.equal(res.body.subscription.plan, "free");
});
