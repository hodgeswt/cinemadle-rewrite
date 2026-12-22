import { assert } from "$lib/business/util/assert.ts";
import { type F } from "$lib/business/funct/types.ts";
import { B } from "$lib/business/funct/combinators.ts";

export type Ok<TResult> = {
  _id: "ok"
  val: TResult
}

export type Err<TError> = {
  _id: "err",
  val: TError
}

export type Result<TResult, TError> = (Ok<TResult> | Err<TError>);

export const err = <TResult, TError>(val: TError): Result<TResult, TError> => { return { _id: "err", val } }
export const isErr = <TResult, TError>(opt: Result<TResult, TError>): opt is Err<TError> => opt._id === "err";

export const ok = <TResult, TError>(val: TResult): Result<TResult, TError> => { return { _id: "ok", val: val } }
export const isOk = <TResult, TError>(opt: Result<TResult, TError>): opt is Ok<TResult> => opt._id === "ok";

export const unwrap = <TResult, TError>(opt: Result<TResult, TError>): TResult => {
  assert(isOk(opt), "Attempted to unwrap Err as Ok");
  return opt.val
}

export const unwrapErr = <TResult, TError>(opt: Result<TResult, TError>): TError => {
  assert(isErr(opt), "Attempted to unwrap Ok as Err");
  return opt.val
}

export const resultBind = <T, R, E>(f: F<T, Result<R, E>>) => (val: Result<T, E>): Result<R, E> => isErr(val) ? val : B(f)(unwrap<T, E>)(val);
export const resultMatch = <T, E, Ret>(onOk: F<T, Ret>) => (onErr: F<E, Ret>) => (x: Result<T, E>): Ret => isOk(x) ? onOk(x.val) : onErr(x.val);

export type ResultChain<TInput, TInputError, TOutput, TError> = {
  bind: <TNew, TNewError = TError>(
    f: F<TOutput, Result<TNew, TNewError>>,
  ) => ResultChain<TInput, TInputError, TNew, TError | TNewError>;
  execute: F<Result<TInput, TInputError>, Result<TOutput, TError>>;
};

const resultChainFrom = <TInput, TInputError, TOutput, TError>(execute: F<Result<TInput, TInputError>, Result<TOutput, TError>>): ResultChain<TInput, TInputError, TOutput, TError> => ({
  bind: <TNew, TNewError>(f: F<TOutput, Result<TNew, TNewError>>) =>
    resultChainFrom(B(resultBind<TOutput, TNew, TError | TNewError>(f))(execute)),
  execute,
});

export const resultChain = <TInput, TInputError = never>() => resultChainFrom<TInput, TInputError, TInput, TInputError>((r) => r);