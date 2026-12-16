export function assert(f: boolean, message: string): asserts f { 
  if (!f) throw new Error(message);
}