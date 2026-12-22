import { describe, it } from "node:test";
import assert from 'node:assert';
import { activate } from "./activator.ts";
import { TestMap, TestMapNoReq, TestBool, TestBoolNoReq, TestString, TestNumber, TestStringNoReq, TestNumberNoReq, TestComplex, TestComplexNoReq, TestMapList, TestMapListNoReq, TestSelf } from "./types.test.ts";
import { isOk, unwrap} from "$lib/business/funct/result.ts";

describe("activation", () => {
  describe("of a valid", () => {
    it("self", () => {
      const t = true;
      const f = false;

      const ta = activate(TestSelf, t);
      const fa = activate(TestSelf, f);

      assert.strictEqual(isOk(ta), true);
      assert.strictEqual(isOk(fa), true);

      assert.strictEqual(unwrap(ta).self, t);
      assert.strictEqual(unwrap(fa).self, f);

    });

    it("boolean", () => {
      const x = { someBool: true };
      const r = activate(TestBool, x);

      assert.strictEqual(isOk(r), true);
      assert.strictEqual(unwrap(r).someBool, x.someBool);
    });

    it("missing boolean", () => {
      const x = {};
      const r = activate(TestBoolNoReq, x);

      assert.strictEqual(isOk(r), true);
      assert.strictEqual(unwrap(r).someBool, undefined);
    });

    it("string", () => {
      const x = { someString: "asdf" };
      const r = activate(TestString, x);

      assert.strictEqual(isOk(r), true);
      assert.strictEqual(unwrap(r).someString, x.someString);
    });

    it("missing string", () => {
      const x = {};
      const r = activate(TestStringNoReq, x);

      assert.strictEqual(isOk(r), true);
      assert.strictEqual(unwrap(r).someString, undefined);
    });

    it("number", () => {
      const x = { someNumber: 1235 };
      const r = activate(TestNumber, x);

      assert.strictEqual(isOk(r), true);
      assert.strictEqual(unwrap(r).someNumber, x.someNumber);
    });

    it("missing number", () => {
      const x = {};
      const r = activate(TestNumberNoReq, x);

      assert.strictEqual(isOk(r), true);
      assert.strictEqual(unwrap(r).someNumber, undefined);
    });

    it("complex type", () => {
      const x = { some: { someNumber: 1234 } };
      const r = activate(TestComplex, x);

      assert.strictEqual(isOk(r), true);
      assert.strictEqual(unwrap(r).some.someNumber, x.some.someNumber);
    });

    it("missing complex type", () => {
      const x = {};
      const r = activate(TestComplexNoReq, x);

      assert.strictEqual(isOk(r), true);
      assert.strictEqual(unwrap(r).some?.someNumber, undefined);
    });

    it("list", () => {
      const x = { someBoolList: [true, false] };
      const r = activate(TestBoolNoReq, x);

      assert.strictEqual(isOk(r), true);
      assert.strictEqual(unwrap(r).someBoolList, x.someBoolList);
    });

    it("complex list", () => {
      const x = { someList: [{ someNumber: 999 }] };
      const r = activate(TestComplexNoReq, x);

      assert.strictEqual(isOk(r), true);
      assert.strictEqual(unwrap(r).someList, x.someList);
    });

    it("map", () => {
      const x = {
        some: {
          'item1': { someNumber: 9 },
          'item2': { someNumber: 9 }
        }
      };

      const y = {
        somePrimitive: {
          'item1': 9,
          'item2': 10,
        }
      }

      const r1 = activate(TestMap, x);
      const r2 = activate(TestMapNoReq, y);

      assert.strictEqual(isOk(r1), true);
      assert.strictEqual(isOk(r2), true);

      for (const [key, value] of Object.entries(x.some)) {
        assert.strictEqual(unwrap(r1).some[key], value);
      }

      for (const [key, value] of Object.entries(y.somePrimitive)) {
        assert.strictEqual(unwrap(r2).somePrimitive![key], value);
      }
    });

    it("map list", () => {
      const x = {
        some: {
          'item1': [{ someNumber: 9 }],
          'item2': [{ someNumber: 9 }]
        }
      };

      const y = {
        somePrimitive: {
          'item1': [9],
          'item2': [10],
        }
      }

      const z = {
        someList: [
          {
            'item1': [{ someNumber: 9 }],
            'item2': [{ someNumber: 10 }],
          },
          {
            'item1': [{ someNumber: 9 }],
            'item2': [{ someNumber: 10 }]
          }
        ]
      }

      const r1 = activate(TestMapList, x);
      const r2 = activate(TestMapListNoReq, y);
      const r3 = activate(TestMapListNoReq, z);

      assert.strictEqual(isOk(r1), true);
      assert.strictEqual(isOk(r2), true);
      assert.strictEqual(isOk(r3), true);

      for (const [key, value] of Object.entries(x.some)) {
        assert.strictEqual(unwrap(r1).some[key], value);
      }

      for (const [key, value] of Object.entries(y.somePrimitive)) {
        assert.strictEqual(unwrap(r2).somePrimitive![key], value);
      }

      assert.strictEqual(unwrap(r3).someList!.length, z.someList.length);
      z.someList.forEach((item, i) => {
        for (const [key, value] of Object.entries(item)) {
          assert.deepStrictEqual(unwrap(r3).someList![i][key], value);
        }
      });
    });
  });

  describe("of an invalid", () => {
    it("boolean", () => {
      const x = { someBool: "asdf" };
      const r = activate(TestBool, x);

      assert.strictEqual(isOk(r), false)
    });

    it("missing boolean", () => {
      const x = {};
      const r = activate(TestBool, x);

      assert.strictEqual(isOk(r), false);
    });

    it("string", () => {
      const x = { someString: 1234 };
      const r = activate(TestString, x);

      assert.strictEqual(isOk(r), false)
    });

    it("missing string", () => {
      const x = {};
      const r = activate(TestString, x);

      assert.strictEqual(isOk(r), false);
    });

    it("number", () => {
      const x = { someNumber: "asdf" };
      const r = activate(TestNumber, x);

      assert.strictEqual(isOk(r), false);
    });

    it("missing number", () => {
      const x = {};
      const r = activate(TestNumber, x);

      assert.strictEqual(isOk(r), false);
    });

    it("complex type", () => {
      const x = { some: { someNumber: "asdf" } };
      const r = activate(TestComplex, x);

      assert.strictEqual(isOk(r), false);
    });

    it("missing complex type", () => {
      const x = {};
      const r = activate(TestComplex, x);

      assert.strictEqual(isOk(r), false);
    });

    it("list", () => {
      const x = { someBoolList: [true, "999"] };
      const r = activate(TestBoolNoReq, x);

      assert.strictEqual(isOk(r), false);
    });

    it("complex list", () => {
      const x = { someList: [{ someNumber: true }] };
      const r = activate(TestComplexNoReq, x);

      assert.strictEqual(isOk(r), false);
    });

    it("map", () => {
      const x = { some: { 'item1': { someNumber: true } } };
      const y = { somePrimitive: { 'item1': 9, 'item2': "ten" } };

      const r1 = activate(TestMap, x);
      const r2 = activate(TestMapNoReq, y);

      assert.strictEqual(isOk(r1), false);
      assert.strictEqual(isOk(r2), false);
    });

    it("map list", () => {
      const x = { some: { 'item1': [{ someNumber: true }] } };
      const y = { somePrimitive: { 'item1': [9], 'item2': [true] } };
      const z = { someList: [{ 'item1': [{ someNumber: 9 }] }, { 'item1': [{ someNumber: "ten" }] }] };

      const r1 = activate(TestMapList, x);
      const r2 = activate(TestMapListNoReq, y);
      const r3 = activate(TestMapListNoReq, z);

      assert.strictEqual(isOk(r1), false);
      assert.strictEqual(isOk(r2), false);
      assert.strictEqual(isOk(r3), false);
    });
  });
});