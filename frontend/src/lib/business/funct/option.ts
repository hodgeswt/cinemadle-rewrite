import { assert } from "$lib/business/util/assert.ts";
import { F } from "$lib/business/funct/types.ts";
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

export const bind = <T, R>(f: F<T, R>) => (val: Option<T>): Option<R> => {
  if (isNone(val)) return none();

  return some(B(f)(unwrap<T>)(val));
}