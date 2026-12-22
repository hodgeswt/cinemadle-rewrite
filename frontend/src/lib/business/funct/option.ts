import { assert } from "$lib/business/util/assert.ts";
import { type F } from "$lib/business/funct/types.ts";
import { B } from "$lib/business/funct/combinators.ts";

export type Some<T> = {
  _id: "some"
  val: T
}

export type None = {
  _id: "none"
}

export type Option<T> = Some<T> | None

export const none = (): Option<never> => { return { _id: "none" } }
export const isNone = <T>(opt: Option<T>): opt is None => opt._id === "none";

export const some = <T>(val: T): Option<T> => { return { _id: "some", val: val } }
export const isSome = <T>(opt: Option<T>): opt is Some<T> => opt._id === "some";

export const unwrap = <T>(opt: Option<T>): T => {
  assert(isSome(opt), "Attempted to unwrap None as Some");
  return opt.val
}

export const optBind = <T, R>(f: F<T, Option<R>>) => (val: Option<T>): Option<R> => {
  if (isNone(val)) return none();

  return B(f)(unwrap<T>)(val);
}

export const optMatch = <T, R>(f: F<T, R>) => (g: () => R) => (x: Option<T>): R => isSome(x) ? f(unwrap(x)) : g();

export const optOf = <T>(x: T | undefined) => x === undefined ? none() : some(x);

export type OptChain<T, U> = {
  bind: <V>(f: F<U, Option<V>>) => OptChain<T, V>;
  execute: F<Option<T>, Option<U>>;
};

const optChainFrom = <T, U>(execute: F<Option<T>, Option<U>>): OptChain<T, U> => ({
  bind: f => optChainFrom(B(optBind(f))(execute)),
  execute
});

export const optChain = <T>() => optChainFrom<T, T>(x => x)