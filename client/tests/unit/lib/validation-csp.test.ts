import "../../../src/validation-bootstrap";
import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import * as mini from "zod/mini";
import { globalConfig, util } from "zod/v4/core";

test("client validation never probes eval and still rejects invalid classic/mini inputs", () => {
  assert.equal(globalConfig.jitless, true);
  const originalFunction = globalThis.Function;
  let evalAttempts = 0;
  const rejectEval = () => {
    evalAttempts++;
    throw new EvalError("String compilation blocked by CSP");
  };
  globalThis.Function = new Proxy(originalFunction, {
    apply: rejectEval,
    construct: rejectEval,
  });
  try {
    assert.equal(util.allowsEval.value, false);
    const classic = z.object({ email: z.string().email(), count: z.number().int().nonnegative() });
    const small = mini.object({ email: mini.email(), count: mini.number().check(mini.int(), mini.nonnegative()) });
    for (const schema of [classic, small]) {
      assert.equal(schema.safeParse({ email: "user@example.test", count: 2 }).success, true);
      assert.equal(schema.safeParse({ email: "invalid", count: -1 }).success, false);
      assert.equal(schema.safeParse({ count: 2 }).success, false);
    }
    assert.equal(evalAttempts, 0);
  } finally {
    globalThis.Function = originalFunction;
  }
});
