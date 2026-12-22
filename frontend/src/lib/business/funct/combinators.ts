import { type F } from "$lib/business/funct/types.ts";

export const Apply = <T, U>(f: F<T, U>) => (x: T): U => f(x)
export const A = Apply

export const Bluebird = <U,V>(f: F<U, V>) => <T>(g: F<T, U>) => (x: T) => f(g(x))
export const B = Bluebird

export const Identity = <T>(_f: F<T, T>) => (x: T): T => x
export const I = Identity