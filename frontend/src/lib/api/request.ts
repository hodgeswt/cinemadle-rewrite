import { DataType } from "$lib/business/typing/datatype.ts";
import { Validate } from "$lib/business/typing/validations.ts";
import { err, isErr, ok, unwrap, unwrapErr, type Result } from '$lib/business/funct/result.ts';
import { activate } from "../business/typing/activator.ts";
import { newSpan, type Span } from '$lib/trace/trace.ts';

// deno-lint-ignore no-explicit-any
type Ctor = new (...args: any) => object;
type TypedMapper<T, TResponse> = (x: T) => Result<TResponse, string>;

class ApiRequest {
  @DataType('string')
  endpoint!: string

  @DataType('string')
  method!: string

  @DataType('string', { optional: true })
  authorization?: string

  body?: unknown

  @DataType('boolean', { optional: true })
  isNotJson?: boolean

  @DataType('string')
  contentType!: string

  @DataType('string', { isMap: true, optional: true })
  queryParams!: Map<string, string>;

  // deno-lint-ignore no-explicit-any
  mapper!: (x: any) => Result<any, string>

  public toString(): string {
    return `Request [
      endpoint: ${this.endpoint};
      method: ${this.method};
      authorization: ${this.authorization ? "***" : null} ]
      contentType: ${this.contentType}
      queryParams: ${this.queryParams?.size ?? 0}
      body: ${this.body ? "***" : null }
      isNotJson: ${ this.isNotJson ?? false }
    `;
  }
}

export class StatusOnly {
  constructor() { }
}

export class RequestBuilder<TRequest extends Ctor, TResponse> {
  ctx: ApiRequest
  ctor: TRequest
  span: Span | undefined

  private returnErrorBody = false;

  private readonly host = import.meta.env.VITE_API_ENDPOINT;

  constructor(ctor: TRequest, parentSpan?: string) {
    this.span = newSpan('request', parentSpan);
    this.ctx = {
      mapper: (x: unknown) => ok(x),
      endpoint: "",
      method: "",
      contentType: "application/json",
      queryParams: new Map<string, string>(),
    };
    this.ctor = ctor;
  }

  public To(endpoint: string): RequestBuilder<TRequest, TResponse> {
    this.ctx.endpoint = endpoint;
    return this;
  }

  // on a non-2xx response, make the error string the response body instead of a generic message
  public WithErrorBody(): RequestBuilder<TRequest, TResponse> {
    this.returnErrorBody = true;
    return this;
  }

  public WithoutParsingAsJson(): RequestBuilder<TRequest, TResponse> {
    this.ctx.isNotJson = true;
    return this;
  }

  public Method(method: 'GET' | 'POST' | 'DELETE'): RequestBuilder<TRequest, TResponse> {
    this.ctx.method = method;
    return this;
  }

  public WithBody(body: unknown): RequestBuilder<TRequest, TResponse> {
    this.ctx.body = body;
    return this;
  }

  public WithAuthorizationToken(userToken: string): RequestBuilder<TRequest, TResponse> {
    this.ctx.authorization = userToken;
    return this;
  }

  public WithContentType(contentType: string): RequestBuilder<TRequest, TResponse> {
    this.ctx.contentType = contentType;
    return this;
  }

  public WithQueryParam(name: string, value: string): RequestBuilder<TRequest, TResponse> {
    this.ctx.queryParams.set(name, value);
    return this;
  }

  public WithMapper(mapper: (res: InstanceType<TRequest>) => Result<TResponse, string>): RequestBuilder<TRequest, TResponse> {
    this.ctx.mapper = mapper;
    return this;
  }

  public async Execute(): Promise<Result<TResponse, string>> {
    const apiResponse = await this.DoRequest();
    if (isErr(apiResponse)) {
      return err(unwrapErr(apiResponse))
    }

    let responseData: string;
    try {
      if (!this.ctx.isNotJson) {
        responseData = JSON.stringify(await unwrap(apiResponse).json());
      } else {
        responseData = await unwrap(apiResponse).text();
      }
      this.span?.setAttribute("http.response.size", responseData.length);
    }
    catch (e) {
      this.span?.setStatus('ERROR');
      this.span?.setAttribute('exception', (e as Error).message);
      this.span?.end();

      return err(`Error: unable to parse api response: ${e}`)
    }

    this.span?.setAttribute('parsingAsJson', !this.ctx.isNotJson);

    const b = this.ctx.isNotJson ? responseData : JSON.parse(responseData)

    const parsed = activate(this.ctor, b, this.span?.spanId);
    this.span?.end();
    if (isErr(parsed)) {
      return err(`Error: got a valid api response, but was unable to parse to desired type: ${this.ctx.toString()}`);
    }

    return this.GetMapper()(unwrap(parsed))
  }

  public async ExecuteStatusOnly(): Promise<Result<number, string>> {
    const apiResponse = await this.DoRequest();
    this.span?.end();
    if (isErr(apiResponse)) {
      return err(unwrapErr(apiResponse))
    }

    return ok(unwrap(apiResponse).status);
  }

  private GetMapper(): TypedMapper<InstanceType<TRequest>, TResponse> {
    return this.ctx.mapper as TypedMapper<InstanceType<TRequest>, TResponse>;
  }

  private async DoRequest(): Promise<Result<Response, string>> {
    if (!Validate(ApiRequest, this.ctx) || this.ctor === undefined) {
      this.span?.setAttribute('ApiRequestValidation.success', false);
      return err(`Unable to validate API request: ${this.ctx.toString()}`)
    }

    this.span?.setAttribute('ApiRequestValidation.success', true);

    const endpoint = this.GetEndpoint();
    const queryParams = this.GetQueryParams();
    const uri = endpoint + queryParams;

    this.span?.setAttribute("http.endpoint", endpoint);
    this.span?.setAttribute("http.params", queryParams);

    const headers = this.BuildHeaders();

    const method = this.ctx.method === "" ? "GET" : this.ctx.method;

    try {
      const r = await fetch(uri, {
        method: method,
        headers: headers,
        // deno-lint-ignore no-explicit-any
        body: (this.ctx.body as any)
      });

      this.span?.setAttribute("http.response.statusCode", r.status);

      if (r.ok) {
        return ok(r);
      }

      return err(this.returnErrorBody ? await r.text() : 'http error code');
    } catch (e) {
      this.span?.setAttribute("http.response.failed", true);
      this.span?.addEvent('exception', { 'message': (e as Error).message } );
      return err(`Unable to make request: ${e}`)
    }
  }

  private BuildHeaders(): Record<string, string> {
    const h: Record<string, string> = {
      "Content-Type": this.ctx.contentType
    };

    if (this.ctx.authorization) {
      h["Authorization"] = this.ctx.authorization;
    }

    return h;
  }

  private GetEndpoint(): string {
    // API host + our endpoint, trimming leading and trailing slash 
    return `${this.host}/${this.ctx.endpoint!.replace(/^\//, "").replace(/\/$/, "")}`;
  }

  private GetQueryParams(): string {
    if (!this.ctx.queryParams || this.ctx.queryParams.size === 0) {
      return '';
    }

    const parts: string[] = [];
    for (const [key, value] of this.ctx.queryParams.entries()) {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
    }

    return '?' + parts.join('&');
  }
}