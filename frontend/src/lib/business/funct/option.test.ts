import { describe, it } from "node:test";
import assert from 'node:assert';
import { optBind, isNone, isSome, none, type Option, some, unwrap, optChain } from "$lib/business/funct/option.ts";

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

  describe("bind", () => {
    const isName = (x: string): Option<string> => x === "Will" ? some(x) : none();
    const addName = (x: string): Option<string> => x === "Will" ? some(x + " Hodges") : none();

    it("passes through None", () => {
      const o = optBind(isName)(optBind(isName)(some("something else")));

      assert.strictEqual(isNone(o), true);
    });

    it("passes through Some", () => {
      const o = optBind(addName)(optBind(isName)(some("Will")));

      assert.strictEqual(isSome(o), true);
      assert.strictEqual(unwrap(o), "Will Hodges");
    });

    it("chains properly", () => {
      const o1 = optChain<string>().bind(isName).bind(addName).execute(some("Will"));
      const o2 = optChain<string>().bind(isName).bind(addName).execute(some("not Will"));

      assert.strictEqual(isSome(o1), true);
      assert.strictEqual(unwrap(o1), "Will Hodges");

      assert.strictEqual(isNone(o2), true);

    });
  });
});