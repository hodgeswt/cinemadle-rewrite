import { getFieldMetadata, type Ctor } from './datatype.ts';
import { type ValidationErr, Validate } from "./validations.ts";
import { ok, err, type Result, isErr, unwrap } from '$lib/business/funct/result.ts';
import { withSpanSync } from '$lib/trace/trace.ts';
import { TNumber, TBoolean, TString } from '$lib/business/typing/datatype.ts';

// deno-lint-ignore no-explicit-any
export function activate<T extends Ctor>(ctor: T, obj: any, parentSpan?: string): Result<InstanceType<T>, string> {
  let r = err<InstanceType<T>, string>('<UNK>');
  
  withSpanSync('activate', (span) => {
    const errs: ValidationErr[] = [];
    if (!Validate(ctor, obj, (e) => errs.push(e))) {
      span.setAttribute("validation.success", false);
      span.setAttribute("errors", errs);

      r = err(errs.join(','));
      return;
    }

    span.setAttribute("validation.success", true);

    const fieldsToValidate = getFieldMetadata(ctor);

    span.setAttribute('fieldsToValidate', fieldsToValidate);

    try {
      const selfProp = fieldsToValidate.entries().find(([_, v]) => v.isSelf === true);
      if (selfProp) {
        span.setAttribute("selfProp.exists", true);
        const [k, v] = selfProp;
        const o: Record<string, unknown> = {};

        // Primitives and containers (map/list) were already validated above;
        // only a bare complex type needs to be activated recursively.
        if (v.isMap || v.isList) {
          o[k] = obj;
          r = ok(o as InstanceType<T>);
          return;
        }

        if (v.dataType === TNumber) {
          o[k] = Number(obj) as InstanceType<T>;
        } else if (v.dataType === TBoolean) {
          o[k] = Boolean(obj) as InstanceType<T>;
        } else if (v.dataType === TString) {
          o[k] = String(obj) as InstanceType<T>;
        } else {
          const x = activate(v.dataType, obj, span.spanId)

          if (isErr(x)) {
            r = err('unable to activate instance');
          } else {
            o[k] = unwrap(x)
          }

        }

        r = ok(o as InstanceType<T>);
        return;
      } else {
        span.setAttribute("selfProp.exists", false);
      }

      if (typeof ctor === 'string' && ctor === TNumber) {
        r = ok(Number(obj) as InstanceType<T>);
      } else if (typeof ctor === 'string' && ctor === TBoolean) {
        r = ok(Boolean(obj) as InstanceType<T>);
      } else if (typeof ctor === 'string' && ctor === TString) {
        r = ok(String(obj) as InstanceType<T>);
      } else {
        r = ok(obj as InstanceType<T>);
      }
    } catch (e) {
      span.setStatus('ERROR');
      span.addEvent('exception', { 'message': (e as Error).message });

      r = err('Unable to activate object');
    }
  }, parentSpan);

  return r;
}