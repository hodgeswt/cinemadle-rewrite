/// <reference path="../../vite-env.d.ts" />
import { v7 as uuidv7, NIL as UUIDNIL } from 'uuid';

const name = import.meta.env?.VITE_APPLICATION_NAME;
const version = import.meta.env?.VITE_APPLICATION_VERSION;

type SpanStatus = 'OK' | 'ERROR'

export interface SpanEvent {
  readonly name: string,
  readonly at: Date,
  readonly attributes: Record<string, unknown>
}

export interface Span {
  readonly spanId: string,
  readonly name: string,
  readonly attributes: Map<string, unknown>
  readonly events: Array<SpanEvent>
  readonly children: Array<DataSpan>,
  readonly parentSpanId?: string,
  status?: SpanStatus,
  readonly setAttribute: (name: string, value: unknown) => void,
  readonly addEvent: (name: string, attributes?: Record<string, unknown>, at?: Date) => void,
  readonly setStatus: (status: SpanStatus) => void,
  readonly end: () => void,
  readonly isOk: () => boolean;
}

interface DataSpan {
  readonly spanId: string,
  readonly name: string,
  readonly attributes: Map<string, unknown>
  readonly events: Array<SpanEvent>
  readonly children: Array<DataSpan>,
  readonly parentSpanId?: string,
  status?: SpanStatus,
}

interface SpanExporter {
  export(span: DataSpan): void
}

class ConsoleExporter {
  public export(span: DataSpan): void {
    console.log(span);
  }
}

class ContextManager {
  private _spans: Map<string, Span> = new Map<string, Span>();

  private readonly _name: string;
  private readonly _version: string;
  private readonly _exporter: SpanExporter;

  constructor(name: string, version: string, exporter: SpanExporter) {
    this._name = name;
    this._version = version;
    this._exporter = exporter;
  }

  public newSpan(name: string, parentSpanId?: string): Span {
    const spanId = uuidv7();
    
    const newSpan = {
      name: name,
      spanId: spanId,
      parentSpanId: parentSpanId,
      attributes: new Map<string, unknown>(),
      events: [],
      children: [],
      status: 'OK' as SpanStatus,

      setAttribute: (name: string, value: unknown): void => {
        this._spans.get(spanId)?.attributes.set(name, value);
      },
      addEvent: (name: string, attributes?: Record<string, unknown>, at?: Date): void => {
        this._spans.get(spanId)?.events.push({
          name: name,
          at: at ?? new Date(Date.now()),
          attributes: attributes ?? {}
        })
      },
      setStatus: (status: SpanStatus): void => {
        const s = this._spans.get(spanId);
        if (!s) return;
        s.status = status;
      },
      isOk: (): boolean => {
        const span = this._spans.get(spanId);
        if (span === undefined) return false;

        return span.status === 'OK' && (span.children.find(x => x.status !== 'OK') === undefined);
      },
      end: (): void => {
        const span = this._spans.get(spanId);
        if (span === undefined) return;

        if (!span.isOk()) {
          span.status = 'ERROR';
        }

        this._spans.delete(spanId);
        
        const c = this._spans.get(span?.parentSpanId ?? UUIDNIL)?.children
        if (c) {
          const entries = Object.entries(span).filter(
            ([, value]) => typeof value !== "function"
          );

          c.push(Object.fromEntries(entries) as DataSpan);
        } else {
          const entries = Object.entries(span).filter(
            ([, value]) => typeof value !== "function"
          );

          this._exporter.export(Object.fromEntries(entries) as DataSpan);
        }
      }
    }


    this._spans.set(spanId, newSpan);

    newSpan.setAttribute('context.application.name', this._name);
    newSpan.setAttribute('context.application.version', this._version);
    return newSpan;
  }
}

const ctxMgr = new ContextManager(name, version, new ConsoleExporter());

export function newSpan(name: string, parentSpan?: string): Span {
  return ctxMgr.newSpan(name, parentSpan);
}

export async function withSpan(name: string, fn: (span: Span) => Promise<void>, parentSpan?: string) {
  const span = ctxMgr.newSpan(name, parentSpan);
  span.addEvent(name);

  const x = async () => {
    try {
      await fn(span);
    } catch (e) {
      span.addEvent('exception', { 'message': (e as Error).message });
      console.error(e);
      span.setStatus('ERROR');
    } finally {
      span.end();
    }
  };

  await x();
}

export function withSpanSync(name: string, fn: (span: Span) => void, parentSpan?: string) {
  const span = ctxMgr.newSpan(name, parentSpan);

  const x = () => {
    try {
      fn(span);
    } catch (e) {
      span.addEvent('exception', { 'message': (e as Error).message });
      console.error(e);
      span.setStatus('ERROR');
    } finally {
      span.end();
    }
  };

  x();
}