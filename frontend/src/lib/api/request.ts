import { DataType } from "$lib/business/typing/datatype.ts";
import { Validate } from "$lib/business/typing/validations.ts";
import { err, ok, type Result } from '$lib/result.ts';
import { activate } from "../business/typing/activator.ts";
import { newSpan, type Span } from '$lib/trace/trace.ts';

// deno-lint-ignore no-explicit-any
type Ctor = new (...args: any) => object;
type TypedMapper<T, R> = (x: T) => Result<R>;

class ApiRequest {
  @DataType('string')
  endpoint!: string

  @DataType('string')
  method!: string

  @DataType('string', { optional: true })
  authorization?: string

  @DataType('string')
  contentType!: string

  @DataType('string', { isMap: true, optional: true })
  queryParams!: Map<string, string>;

  // deno-lint-ignore no-explicit-any
  mapper!: (x: any) => Result<any>

  public toString(): string {
    return `Request [
      endpoint: ${this.endpoint};
      method: ${this.method};
      authorization: ${this.authorization ? "***" : null} ]
      contentType: ${this.contentType}
      queryParams: ${this.queryParams?.size ?? 0}
    `;
  }
}

export class StatusOnly {
  constructor() { }
}

export class RequestBuilder<T extends Ctor, R> {
  ctx: ApiRequest
  ctor: T
  span: Span | undefined

  private readonly host = import.meta.env.VITE_API_ENDPOINT;


  constructor(ctor: T, parentSpan?: string) {
    this.span = newSpan('request', parentSpan);
    this.ctx = {
      mapper: (x: unknown) => ok(x),
      endpoint: "",
      method: "",
      contentType: "application/json",
      queryParams: new Map<string, string>()
    };
    this.ctor = ctor;
  }

  public To(endpoint: string): RequestBuilder<T, R> {
    this.ctx.endpoint = endpoint;
    return this;
  }

  public Method(method: 'GET' | 'POST' | 'DELETE'): RequestBuilder<T, R> {
    this.ctx.method = method;
    return this;
  }

  public WithAuthorizationToken(userToken: string): RequestBuilder<T, R> {
    this.ctx.authorization = userToken;
    return this;
  }

  public WithContentType(contentType: string): RequestBuilder<T, R> {
    this.ctx.contentType = contentType;
    return this;
  }

  public WithQueryParam(name: string, value: string): RequestBuilder<T, R> {
    this.ctx.queryParams.set(name, value);
    return this;
  }

  public WithMapper(mapper: (res: InstanceType<T>) => Result<R>): RequestBuilder<T, R> {
    this.ctx.mapper = mapper;
    return this;
  }

  public async Execute(): Promise<Result<R>> {
    const apiResponse = await this.DoRequest();
    if (!apiResponse.ok) {
      return err(apiResponse.error!)
    }

    let responseData: string;
    try {
      responseData = JSON.stringify(await apiResponse.data!.json());
      this.span?.setAttribute("http.response.size", responseData.length);
    }
    catch (e) {
      this.span?.setStatus('ERROR');
      this.span?.setAttribute('exception', (e as Error).message);
      this.span?.end();

      return err(`Error: unable to parse api response: ${e}`)
    }

    const parsed = activate(this.ctor, JSON.parse(responseData), this.span?.spanId);
    this.span?.end();
    if (!parsed.ok) {
      return err(`Error: got a valid api response, but was unable to parse to desired type: ${this.ctx.toString()}`);
    }

    return this.GetMapper()(parsed.data!)
  }

  public async ExecuteStatusOnly(): Promise<Result<number>> {
    const apiResponse = await this.DoRequest();
    this.span?.end();
    if (!apiResponse.ok) {
      return err(apiResponse.error!, this.span)
    }

    return ok(apiResponse.data!.status, this.span);
  }

  private GetMapper(): TypedMapper<InstanceType<T>, R> {
    return this.ctx.mapper as TypedMapper<InstanceType<T>, R>;
  }

  private async DoRequest(): Promise<Result<Response>> {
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

    try {
      const r = await fetch(uri, { headers: headers });
      this.span?.setAttribute("http.response.statusCode", r.status);

      return r.ok ? ok(r) : err('http error code');
    } catch (e) {
      this.span?.setAttribute("http.response.failed", true);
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