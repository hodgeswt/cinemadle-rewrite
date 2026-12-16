import { F } from "$lib/business/funct/types.ts";

export abstract class ISelfList<T> {
  abstract self: T[]

  map<R>(mapper: F<T, R>): R[] {
    return this.self.map(mapper);
  }

  filter(cond: F<T, boolean>): T[] {
    return this.self.filter(cond);
  }
}