import { describe, it } from "node:test";
import assert from 'node:assert';
import { isNone, isSome, none, some, unwrap } from "$lib/business/funct/option.ts";

describe("option", () => {
  describe("some", () => {
    const x = 3;
    const s = some(x);

    it("wraps", () => {
      assert.strictEqual(s._id, "some");
      assert.strictEqual(s.val, x);

      assert.strictEqual(isSome(s), true);
    });

    it("unwraps", () => {
      assert.strictEqual(unwrap(s), x)
    });
  });

  describe("none", () => {
    const n = none();

    it("wraps", () => {
      assert.strictEqual(n._id, "none");

      assert.strictEqual(isNone(n), true);
    });

    it("fails to unwrap", () => {
      assert.throws(() => unwrap(n));
    });
  });
});