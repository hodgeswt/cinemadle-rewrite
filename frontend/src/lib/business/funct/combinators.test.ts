import { describe, it } from "node:test";
import assert from 'node:assert';
import { A, Apply, B, Bluebird, I, Identity } from "$lib/business/funct/combinators.ts";

const succ = (x: number): number => x + 1

describe("apply", () => {
  it("works for successor function", () => {
    const o1 = Apply(succ)(1);
    const o2 = A(succ)(1);

    assert.strictEqual(o1, 2);
    assert.strictEqual(o2, 2);
  });

  it("works chained", () => {
    const o1 = Apply(succ)(Apply(succ)(1));
    const o2 = A(succ)(A(succ)(1));

    assert.strictEqual(o1, 3);
    assert.strictEqual(o2, 3);
  });
});

describe("bluebird", () => {
  it("works for successor function", () => {
    const o1 = Bluebird(succ)(succ)(1);
    const o2 = B(succ)(succ)(1);

    assert.strictEqual(o1, 3);
    assert.strictEqual(o2, 3);
  });

  it("works in proper order ", () => {
    const yell = (x: string): string => x + "!";
    const question = (x: string): string => x + "?";

    const oa1 = Bluebird(yell)(question)("hello, world");
    const oa2 = B(yell)(question)("hello, world");

    const ob1 = Bluebird(question)(yell)("hello, world");
    const ob2 = B(question)(yell)("hello, world");

    assert.strictEqual(oa1, "hello, world?!");
    assert.strictEqual(oa2, "hello, world?!");
    assert.strictEqual(ob1, "hello, world!?");
    assert.strictEqual(ob2, "hello, world!?");
  });
});

describe("identity", () => {
  it("returns the input", () => {
    const x = "test";
    const transform = (_y: string) => "something else";

    const o1 = Identity(transform)(x);
    const o2 = I(transform)(x);

    assert.strictEqual(o1, x);
    assert.strictEqual(o2, x);
  });
});