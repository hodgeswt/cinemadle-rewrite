// Decorator metadata needs Symbol.metadata, which most runtimes (browsers, Node) lack.
// Bundlers fall back to Symbol.for('Symbol.metadata') when it's absent, so define it
// to that same value before any decorated class is evaluated.
// deno-lint-ignore no-explicit-any
(Symbol as any).metadata ??= Symbol.for('Symbol.metadata');

export type TString = 'string';
export const TString = 'string' as const;
export type TNumber = 'number';
export const TNumber = 'number' as const;
export type TBoolean = 'boolean';
export const TBoolean = 'boolean' as const;
export type TPrimitive = TString | TNumber | TBoolean;

// deno-lint-ignore no-explicit-any
export type Ctor = abstract new (...args: any[]) => object

export function isTPrimitive(obj: unknown): obj is TPrimitive {
  return (obj === 'date' || obj === 'string' || obj === 'number' || obj === 'boolean');
}

export const dataTypeMetaKey = Symbol('dataType');

type DataTypeMap = Map<string | symbol, InternalDataTypeOpts>;

export interface DataTypeOpts {
  /** Is this field required for the object to be valid? */
  optional?: boolean

  /** Is this field a list of this type? */
  isList?: boolean

  /** Is this field a Map<string, this type>? */
  isMap?: boolean

  /** Is this field a Map<string, Array<this type>>? (requires isMap = true) */
  isMapList?: boolean

  /** Is this a proxy for a type that has no properties? */
  isSelf?: boolean
}

export interface InternalDataTypeOpts {
  /** Type of field */
  dataType: TPrimitive | Ctor

  /** Is this field required for the object to be valid? */
  optional?: boolean

  /** Is this field a list of this type? */
  isList?: boolean

  /** Is this field a Map<string, this type>? */
  isMap?: boolean

  /** Is this field a Map<string, Array<this type>>? (requires isMap = true) */
  isMapList?: boolean

  /** Is this a proxy for a type that has no properties? */
  isSelf?: boolean
}

/**
 * Designates this field to be a specified type for validation.
 * If the type is a list, provide the object's type
 * 
 * If the type is complex, it must use the `@validate()` decorator.
 * 
 * @param opts Configures the data type of the field
 * @returns Decorator
 */
export function DataType(dataType: TPrimitive | Ctor, opts?: DataTypeOpts) {
  return function <This, Value>(
    _value: undefined,
    context: ClassFieldDecoratorContext<This, Value>
  ) {
    const meta = context.metadata as Record<PropertyKey, unknown>;

    let d: DataTypeMap;
    if (Object.hasOwn(meta, dataTypeMetaKey)) {
      d = meta[dataTypeMetaKey] as DataTypeMap;
    } else {
      d = new Map();
      meta[dataTypeMetaKey] = d;
    }

    d.set(context.name, { dataType, ... opts });
  }
}

/** Reads the validation field metadata off a decorated class. */
export function getFieldMetadata(ctor: Ctor): Map<string, InternalDataTypeOpts> {
  // deno-lint-ignore no-explicit-any
  const objMetadata = (ctor as any)[Symbol.metadata];
  return objMetadata?.[dataTypeMetaKey] ?? new Map();
}
