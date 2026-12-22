import { ok, err, type Result, isOk, unwrap } from '$lib/business/funct/result.ts';
import Logger from "./logger.ts";

import { userStore } from "$lib/stores/index.ts";
import { withSpan, withSpanV } from '$lib/trace/trace.ts';
import { Api } from "$lib/api/api.ts";
import { none, type Option, optOf, some } from "$lib/business/funct/option.ts";
import { B } from "$lib/business/funct/combinators.ts";


export async function validateAndRefreshToken(userToken: string, refreshToken: string, parentSpan?: string): Promise<Option<string>> {
    const spanned = B(withSpanV)(optOf<string>)(parentSpan)('middleware.validateAndRefreshToken');
    return await spanned(async (span) => {
        span.setAttribute('token.validate.attempted', true);

        const data = await Api.validateToken(userToken, span?.spanId)
        if (isOk(data)) {
            span.setAttribute('token.validate.succeeded', true);
            userStore.refresh(userToken, refreshToken);
            return none();
        }

        span.setAttribute('token.validate.succeeded', false);
        span.setAttribute('token.refresh.attempted', true);

        const refresh = await Api.refreshToken(refreshToken, span?.spanId)

        let ok = false;
        if (isOk(refresh)) {
            const refreshData = unwrap(refresh);
            span.setAttribute('token.refresh.succeeded', true);
            userStore.refresh(refreshData.accessToken, refreshData.refreshToken);
            ok = true;
        }

        span.setAttribute('token.refresh.succeeded', false);
        span.setAttribute('context.user.logout.performed', true);
        span.setAttribute('context.user.logout.automatic', true);

        userStore.setLoggedOut();
        return ok ? none() : some("unable to login or refresh");
    });
}

export async function post(
    endpoint: string,
    useNoBase: boolean = false,
    body?: any | null,
    headers?: { [key: string]: string } | null,
    queryParams?: { [key: string]: string } | null,
    parentSpan?: string,
): Promise<Result<string>> {
    const host = import.meta.env.VITE_API_ENDPOINT;
    let r = err<string>('<UNK>');

    await withSpan('middleware.post', async (span) => {
        span.addEvent('functionCalled', { 'name': 'post', 'endpoint': endpoint, 'useNoBase': useNoBase, 'body': body, 'queryParams': queryParams });

        try {
            endpoint = endpoint.replace(/^\//, "");
            let uri = useNoBase ? `${host}/${endpoint}` : `${host}/api/cinemadle/${endpoint}`;
            span.setAttribute("http.method", "POST");

            if (queryParams !== null && queryParams !== undefined) {
                let first = true;
                for (const queryKey in queryParams) {
                    if (!queryParams.hasOwnProperty(queryKey)) {
                        continue;
                    }

                    if (first) {
                        uri += "?";
                        first = false;
                    } else {
                        uri += "&";
                    }

                    uri += `${queryKey}=${queryParams[queryKey]}`;
                }
            }

            span.setAttribute('http.uri', uri);

            const response = await fetch(uri, {
                method: 'POST',
                headers: { ...headers },
                body: body,
            });

            let responseData: string;
            let good = true;
            if (response.ok) {
                try {
                    const j = await response.json();
                    responseData = JSON.stringify(j);
                } catch {
                    responseData = "true"
                }
            } else {
                responseData = JSON.stringify(await response.json());
                Logger.log("post: error response {0}", responseData);
                good = false;
            }

            span.setAttribute('http.response.data', responseData.length === 0 ? "[empty]" : responseData);

            if (!good) {
                span.setAttribute('http.response.ok', false);
                r = err(responseData, span);
                return;
            }

            span.setAttribute('http.response.ok', true);
            r = ok(responseData, span);
        } catch (e) {
            span.addEvent('exception', { 'message': e })
            r = err("unknown error", span);
        }
    }, parentSpan);

    return r;
}

export async function get(
    endpoint: string,
    queryParams: { [key: string]: string } | null,
    headers?: { [key: string]: any } | null,
    raw?: boolean,
    useNoBase?: boolean,
    parentSpan?: string,
): Promise<Result<string>> {

    const host = import.meta.env.VITE_API_ENDPOINT;
    let r = err<string>('<UNK>');

    await withSpan('middleware.get', async (span) => {
        try {
            endpoint = endpoint.replace(/^\//, "");
            let uri = useNoBase ? `${host}/${endpoint}` : `${host}/api/cinemadle/${endpoint}`;
            span?.setAttribute("http.method", "GET");

            if (queryParams !== null) {
                let first = true;
                for (const queryKey in queryParams) {
                    if (!queryParams.hasOwnProperty(queryKey)) {
                        continue;
                    }

                    if (first) {
                        uri += "?";
                        first = false;
                    } else {
                        uri += "&";
                    }

                    uri += `${queryKey}=${queryParams[queryKey]}`;
                }
            }

            span?.setAttribute('http.uri', uri);
            const response = await fetch(uri, {
                headers: {
                    ...headers,
                },
            });

            let responseData: string;
            let good = true;
            if (response.ok) {
                try {
                    if (raw !== true) {
                        span?.setAttribute('http.response.raw', false);
                        if (response.status != 204) {
                            responseData = JSON.stringify(await response.json());
                        } else {
                            responseData = "true";
                        }
                    } else {
                        span?.setAttribute('http.response.raw', true);
                        responseData = await response.text();
                    }
                }
                catch {
                    responseData = "false";
                }
            } else {
                span?.setAttribute('http.response.statusText', response.statusText);
                responseData = `Error: ${response.status} ${response.statusText}`;
                good = false;
            }

            span?.setAttribute('http.response.data', responseData.length === 0 ? "[empty]" : responseData);

            if (!good) {
                span?.setAttribute('http.response.ok', false);
                r = err(responseData, span);
                return;
            }

            span?.setAttribute('http.response.ok', true);

            r = ok(responseData, span);
        } catch (e) {
            span?.addEvent('exception', { 'message': e });
            r = err("Unknown error", span);
        }
    }, parentSpan);

    return r;
}
