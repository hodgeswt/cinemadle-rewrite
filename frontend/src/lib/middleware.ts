import { ok, err } from "$lib/result.ts";
import type { Result } from "$lib/result.ts";
import { type GuessDomain, type CustomGameCreateDomain, type CustomGameDomain } from "./domain.ts";
import Logger from "./logger.ts";
import { MediaDtoToGuessDomain, CustomGameCreateDomainToDto, CustomGameDtoToDomain } from "./mappers.ts";
import { isoDateNoTime } from "./util.ts";

import { userStore } from "$lib/stores/index.ts";
import { GameSummaryDto, GuessDto, HintsResponseDto, ImageDto, LoginDto } from "./datamodel/dto.ts";
import { Validate } from "./business/typing/validations.ts";
import { type Span, withSpan } from '$lib/trace/trace.ts';

export const PING_LIMIT = 3;

export async function ping(parentSpan?: string): Promise<boolean> {
    let r = false;

    await withSpan('middleware.ping', async (span) => {
        const data = await get("healthz", null, null, undefined, true, span.spanId);
        r = data.ok;
    }, parentSpan);

    return r;
}

export async function healthcheck(parentSpan?: string): Promise<boolean> {
    let r = false;

    await withSpan('middleware.healthcheck', async (span) => {
        let alive = await ping(span.spanId);
        let healthPing = 0;
        while (!alive) {
            if (healthPing === PING_LIMIT) {
                console.error('failed');
                return;
            }
            alive = await ping(span.spanId);
            healthPing += 1;
            await new Promise((x) => setTimeout(x, 300));
        }

        r = true;
    }, parentSpan);

    return r;
}

export async function getAnswer(date: string, parentSpan?: string): Promise<Result<GuessDomain>> {
    let r = err<GuessDomain>('<ERR>');

    await withSpan('middleware.getAnswer', async (span) => {
        span.addEvent('functionCalled', { 'name': 'getAnswer', 'date': date });

        const data = await get(`target`, { date: date }, undefined, undefined, undefined, span.spanId);

        if (!data.ok) {
            r = err(data.error!, span);
            return;
        }

        try {
            const dto = JSON.parse(data.data!);
            const domain = MediaDtoToGuessDomain(dto, true);
            console.log(domain);
            r = domain.ok ? ok(domain.data!, span) : err("Invalid data", span);
        } catch (_e) {
            r = err("Invalid data", span);
        }
    }, parentSpan);

    return r;
}

export async function validateAndRefreshToken(userToken: string, refreshToken: string, parentSpan?: string): Promise<Result<string>> {
    let r = err<string>('<ERR>');

    await withSpan('middleware.validateAndRefreshToken', async (span) => {
        span.setAttribute('token.validate.attempted', true);

        const data = await get("validate", null, { "Authorization": userToken }, undefined, undefined, span.spanId);

        if (data.ok && data.data! === "true") {
            span.setAttribute('token.validate.succeeded', true);
            userStore.refresh(userToken, refreshToken);
            r = ok("", span);
            return;
        }

        span.setAttribute('token.validate.succeeded', false);
        span.setAttribute('token.refresh.attempted', true);

        const refresh = await post("refresh", true, { refreshToken: refreshToken }, undefined, undefined, span.spanId);

        if (refresh.ok) {
            span.setAttribute('token.refresh.succeeded', true);
            const j = JSON.parse(refresh.data!)
            if (Validate(LoginDto, j, undefined, span)) {
                userStore.refresh(j.accessToken, j.refreshToken);
                r = ok(refresh.data!, span);
                return;
            }
        }

        span.setAttribute('token.refresh.succeeded', false);

        span.setAttribute('context.user.logout.performed', true);
        span.setAttribute('context.user.logout.automatic', true);

        userStore.setLoggedOut();
        r = err("unable to login or refresh", span);
    }, parentSpan);

    return r;
}

function parseGuessDto(data: string | null, span?: Span): Result<GuessDto[]> {
    const parsed = JSON.parse(data!);
    if (!Array.isArray(parsed) || !parsed.every(x => Validate(GuessDto, x, undefined, span))) {
        return err("Invalid custom game guesses data", span);
    }

    return ok(parsed as GuessDto[], span);
}

export async function loadPreviousGuesses(userToken: string, parentSpan?: string): Promise<Result<GuessDto[]>> {
    let r = err<GuessDto[]>('<ERR>');

    await withSpan('middleware.loadPreviousGuesses', async (span) => {
        const data = await get("guesses", { date: isoDateNoTime() }, { "Authorization": userToken }, undefined, undefined, span.spanId);

        if (!data.ok) {
            r = err(data.error!, span);
            return;
        }

        r = parseGuessDto(data.data, span);
    }, parentSpan);

    return r;
}

export async function loadAnonPreviousGuesses(anonUserId: string, parentSpan?: string): Promise<Result<GuessDto[]>> {
    let r = err<GuessDto[]>('<ERR>');

    await withSpan('middleware.loadAnonPreviousGuesses', async (span) => {
        const data = await get('/guesses/anon', { date: isoDateNoTime(), userId: anonUserId }, undefined, undefined, undefined, span.spanId);

        if (!data.ok) {
            r = err(data.error!, span);
            return;
        }

        r = parseGuessDto(data.data, span);
    }, parentSpan);

    return r;
}

export async function loadCustomGamePreviousGuesses(customGameId: string, userToken: string, parentSpan?: string): Promise<Result<GuessDto[]>> {
    let r = err<GuessDto[]>('<ERR>');

    await withSpan('middleware.loadCustomGamePreviousGuesses', async (span) => {
        const data = await get(`api/custom/${customGameId}/guesses`, null, { "Authorization": userToken }, undefined, true, span.spanId);

        if (!data.ok) {
            r = err(data.error!, span);
            return;
        }

        try {
            r = parseGuessDto(data.data, span);
        } catch (e) {
            Logger.log("loadCustomGamePreviousGuesses: failed to parse response {0}", JSON.stringify(e));
            r = err("Invalid custom game guesses data", span);
        }
    }, parentSpan);

    return r;
}

export async function createCustomGame(movieId: number, userToken: string, parentSpan?: string): Promise<Result<CustomGameDomain>> {
    let r = err<CustomGameDomain>('<ERR>');

    await withSpan('middleware.createCustomGame', async (span) => {
        Logger.log("middleware.createCustomGame: movieId {0}", movieId);

        const customGameCreate: CustomGameCreateDomain = { id: movieId };
        const dtoResult = CustomGameCreateDomainToDto(customGameCreate);

        if (!dtoResult.ok) {
            Logger.log("middleware.createCustomGame: failed to convert domain to DTO");
            r = err("Invalid custom game data", span);
            return;
        }

        const result = await post(
            "api/custom/create",
            true,
            JSON.stringify(dtoResult.data),
            {
                "Authorization": userToken,
                "Content-Type": "application/json"
            },
            undefined,
            span.spanId,
        );

        if (!result.ok) {
            Logger.log("middleware.createCustomGame: got bad response from server: {0}", result.error);
            r = err(result.error!, span);
            return;
        }

        try {
            const parsed = JSON.parse(result.data!);
            const domainResult = CustomGameDtoToDomain(parsed);

            if (!domainResult.ok) {
                Logger.log("middleware.createCustomGame: failed to map dto to domain");
                r = err("Invalid custom game data", span);
                return;
            }

            const domain = domainResult.data!;
            Logger.log("middleware.createCustomGame: successfully created custom game {0}", domain.id);
            r = ok(domain, span);
        } catch (e) {
            Logger.log("middleware.createCustomGame: failed to parse response {0}", JSON.stringify(e));
            r = err("Invalid custom game data", span);
        }
    }, parentSpan);

    return r;
}

export async function getCustomGame(customGameId: string, userToken: string, parentSpan?: string): Promise<Result<CustomGameDomain>> {
    let r = err<CustomGameDomain>('<ERR>');

    await withSpan('middleware.getCustomGame', async (span) => {
        span.addEvent('functionCalled', { 'name': 'getCustomGame' });
        span.setAttribute('context.gameId', customGameId);
        span.setAttribute('context.isCustomGame', true);

        const result = await get(`api/custom/${customGameId}`, null, { "Authorization": userToken }, undefined, true, span.spanId);

        if (!result.ok) {
            r = err(result.error!, span);
            return;
        }

        try {
            const parsed = JSON.parse(result.data!);
            const domainResult = CustomGameDtoToDomain(parsed);

            r = domainResult.ok ? ok(domainResult.data!, span) : err("Invalid custom game data", span);
        } catch (e) {
            span.addEvent('exception', { 'message': e });
            r = err("Invalid custom game data", span);
        }
    }, parentSpan);

    return r;
}

export async function getCustomGameSummary(customGameId: string, userToken: string, parentSpan?: string): Promise<Result<GameSummaryDto>> {
    let r = err<GameSummaryDto>('<ERR>');

    await withSpan('middleware.getCustomGameSummary', async (span) => {
        span.addEvent('functionCalled', { 'name': 'getCustomGameSummary', 'customGameId': customGameId });

        const result = await get(`api/custom/${customGameId}/gameSummary`, null, { "Authorization": userToken }, undefined, true, span.spanId);

        if (!result.ok) {
            r = err(result.error!, span);
            return;
        }

        try {
            const parsed = JSON.parse(result.data!);
            if (!Validate(GameSummaryDto, parsed, undefined, span)) {
                r = err("Invalid custom game summary data", span);
                return;
            }

            r = ok(parsed as GameSummaryDto, span);
        } catch (e) {
            span.addEvent('exception', { 'message': e });
            r = err("Invalid custom game summary data", span);
        }
    }, parentSpan);

    return r;
}

export async function getCustomGameAnswer(customGameId: string, userToken: string, parentSpan?: string): Promise<Result<GuessDomain>> {
    let r = err<GuessDomain>('<ERR>');

    await withSpan('middleware.getCustomGameAnswer', async (span) => {
        span.addEvent("functionCalled", { "name": "getCustomGameAnswer", 'customGameId': customGameId });

        const result = await get(`api/custom/${customGameId}/target`, null, { "Authorization": userToken }, undefined, true, span.spanId);

        if (!result.ok) {
            r = err(result.error!, span);
            return;
        }

        try {
            const parsed = JSON.parse(result.data!);
            const domain = MediaDtoToGuessDomain(parsed, true);

            r = domain.ok ? ok(domain.data!, span) : err("Invalid custom game answer data", span);
        } catch (e) {
            span.addEvent('exception', { 'message': e });
            r = err("Invalid custom game answer data", span);
        }
    }, parentSpan);

    return r;
}

export async function getCustomGameVisualClue(customGameId: string, userToken: string, parentSpan?: string): Promise<Result<ImageDto>> {
    let r = err<ImageDto>('<ERR>');

    await withSpan('middleware.getCustomGameVisualClue', async (span) => {
        span.addEvent("functionCalled", { "name": "getCustomGameVisualClue", 'customGameId': customGameId });

        const result = await get(`api/custom/${customGameId}/target/image`, null, { "Authorization": userToken }, undefined, true, span.spanId);

        if (!result.ok) {
            r = err(result.error!, span);
            return;
        }

        try {
            const parsed = JSON.parse(result.data!);
            if (!Validate(ImageDto, parsed, undefined, span)) {
                r = err("Invalid custom game visual clue data", span);
                return;
            }

            r = ok(parsed as ImageDto, span);
        } catch (e) {
            span.addEvent('exception', { 'message': e })
            r = err("Invalid custom game visual clue data", span);
        }
    }, parentSpan);

    return r;
}

export async function getHints(userToken: string, parentSpan?: string): Promise<Result<HintsResponseDto>> {
    let r = err<HintsResponseDto>('<ERR>');

    await withSpan('middleware.getHints', async (span) => {
        const result = await get("hints", { date: isoDateNoTime() }, { "Authorization": userToken }, undefined, undefined, span.spanId);

        if (!result.ok) {
            Logger.log("middleware.getHints: request failed {0}", result.error);
            r = err(result.error!, span);
            return;
        }

        try {
            const parsed = JSON.parse(result.data!);
            if (!Validate(HintsResponseDto, parsed, undefined, span)) {
                r = err("Invalid hints data", span);
                return;
            }

            r = ok(parsed, span);
        } catch (e) {
            span.addEvent('exception', { 'message': e });
            r = err("Invalid hints data", span);
        }
    }, parentSpan);

    return r;
}

export async function getHintsCustomGame(customGameId: string, userToken: string, parentSpan?: string): Promise<Result<HintsResponseDto>> {
    let r = err<HintsResponseDto>('<ERR>');

    await withSpan('middleware.getHintsCustomGame', async (span) => {
        span.addEvent("functionCalled", { "name": "getHintsCustomGame", 'customGameId': customGameId });

        const result = await get(`hints/custom/${customGameId}`, null, { "Authorization": userToken }, undefined, undefined, span.spanId);

        if (!result.ok) {
            r = err(result.error!, span);
            return;
        }

        try {
            const parsed = JSON.parse(result.data!);
            if (!Validate(HintsResponseDto, parsed, undefined, span)) {
                r = err("Invalid hints data", span);
                return;
            }

            r = ok(parsed, span);
        } catch (e) {
            span.addEvent('exception', { 'message': e });
            r = err("Invalid hints data", span);
        }
    }, parentSpan);

    return r;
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
