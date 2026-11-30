import { type Span } from "$lib/trace/trace.ts";

export type Result<T> = {
  data: T | null;
  error: string | null;
  ok: boolean;
};

export function ok<T>(data: T, span?: Span): Result<T> {
  span?.addEvent("functionCalled", { "name": "ok" } );
  span?.setAttribute("resultM.status", "OK");
  
  return {
    data: data,
    error: null,
    ok: true,
  } as Result<T>;
}

export function err<T>(error: string, span?: Span): Result<T> {
  span?.addEvent("functionCalled", { "name": "err" } );
  span?.setAttribute("resultM.status", "ERROR");
  span?.setAttribute("resultM.message", error);
  span?.setStatus("ERROR");

  return {
    data: null,
    error: error,
    ok: false,
  } as Result<T>;
}

export function match<T>(result: Result<T>, ok: () => void, err: () => void) {
  if (result.ok) {
    ok();
    return;
  }

  err();
}
