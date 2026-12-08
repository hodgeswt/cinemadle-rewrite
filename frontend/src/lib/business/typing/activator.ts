import { getFieldMetadata, type Ctor } from './datatype.ts';
import { type ValidationErr, Validate } from "./validations.ts";
import { ok, err, type Result } from '$lib/result.ts';
import { withSpanSync } from '$lib/trace/trace.ts';
import { TNumber, TBoolean, TString } from '$lib/business/typing/datatype.ts';

// deno-lint-ignore no-explicit-any
export function activate<T extends Ctor>(ctor: T, obj: any, parentSpan?: string): Result<InstanceType<T>> {
  let r = err<InstanceType<T>>('<UNK>');
  
  withSpanSync('activate', (span) => {
    const errs: ValidationErr[] = [];
    if (!Validate(ctor, obj, (e) => errs.push(e))) {
      span.setAttribute("validation.success", false);
      span.setAttribute("errors", errs);

      r = err(errs.join(','), span);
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
        if (typeof v.dataType === 'string' || v.isMap || v.isList) {
          o[k] = obj;

          if (v.dataType === TNumber) {
            o[k] = Number(obj) as InstanceType<T>;
          } else if (v.dataType === TBoolean) {
            o[k] = Boolean(obj) as InstanceType<T>;
          } else if (v.dataType === TString) {
            o[k] = String(obj) as InstanceType<T>;
          }

          r = ok(o as InstanceType<T>);
          return;
        }

        const x = activate(v.dataType, obj, span.spanId)

        if (x.ok) {
          o[k] = x.data
          r = ok(o as InstanceType<T>);
          return;
        }

        r = err('unable to activate instance', span);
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

      r = err('Unable to activate object', span);
    }
  }, parentSpan);

  return r;
}