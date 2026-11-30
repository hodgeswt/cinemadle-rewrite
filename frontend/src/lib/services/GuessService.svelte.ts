import type { GuessDomain } from "$lib/domain.ts";
import { get, loadPreviousGuesses, loadCustomGamePreviousGuesses, getCustomGameSummary as fetchCustomGameSummary, getCustomGameVisualClue } from "$lib/middleware";
import { err, ok, type Result } from "$lib/result.ts";
import { isoDateNoTime } from "$lib/util.ts";
import type { IGuessService } from "./IGuessService.ts";
import { userStore } from "$lib/stores/index.ts";
import { GuessDtoToDomain } from "$lib/mappers.ts";
import { GuessServiceShared } from "./GuessServiceShared.ts";
import Logger from "$lib/logger.ts";
import { GameSummaryDto, ImageDto } from "$lib/datamodel/dto.ts";
import { get as sget } from 'svelte/store';
import { Validate } from "../business/typing/validations.ts";
import { type Span, withSpan } from '$lib/trace/trace.ts';

export class GuessService extends GuessServiceShared implements IGuessService {
    constructor() {
        super();
    }

    public async getGameSummary(customGameId?: string, span?: Span): Promise<Result<GameSummaryDto>> {
        if (customGameId) {
            const jwt = sget(userStore).jwt;
            const result = await fetchCustomGameSummary(customGameId, jwt, span?.spanId);

            if (!result.ok) {
                return err(GuessService.unableToLoadGameSummaryError, span);
            }

            return ok(result.data!, span);
        }

        const result = await get(
            '/gameSummary',
            { date: isoDateNoTime() },
            { Authorization: sget(userStore).jwt },
            undefined,
            undefined,
            span?.spanId,
        );

        if (!result.ok) {
            Logger.log("GuessService.getGameSummary(): got bad response from server")
            return err(GuessService.unableToLoadGameSummaryError, span);
        }

        const data = JSON.parse(result.data!);
        if (!Validate(GameSummaryDto, data, undefined, span)) {
            Logger.log("GuessService.getGameSummary(): got invalid object {0}", data)
            return err(GuessService.unableToLoadGameSummaryError, span);
        }

        return ok(data, span);
    }

    public async getVisualClue(customGameId?: string, span?: Span): Promise<Result<ImageDto>> {
        if (customGameId) {
            const jwt = sget(userStore).jwt;
            const result = await getCustomGameVisualClue(customGameId, jwt, span?.spanId);

            if (!result.ok) {
                return err(GuessService.unableToLoadImageError, span);
            }

            return ok(result.data!, span);
        }

        const result = await get(
            '/target/image',
            { date: isoDateNoTime() },
            { Authorization: sget(userStore).jwt },
            undefined,
            undefined,
            span?.spanId,
        )

        if (!result.ok) {
            Logger.log("GuessService.getVisualClue(): got bad response from server")
            return err(GuessService.unableToLoadImageError, span);
        }

        const data = JSON.parse(result.data!);
        if (!Validate(ImageDto, data, undefined, span)) {
            Logger.log("GuessService.getVisualClue(): got invalid object {0}", data);
            return err(GuessService.unableToLoadImageError, span);
        }

        return ok(data as ImageDto, span);
    }

    public async guess(guess: string, skipTitleMap?: boolean, parentSpan?: string): Promise<Result<GuessDomain>> {
        let r = err<GuessDomain>('<UNK>');

        await withSpan('GuessService.guess', async (span) => {
            if (!(await this.initialize(span.spanId))) {
                span.setStatus('ERROR');
                r = err('Unable to make guess');
                return;
            }

            if (guess.trim() === "") {
                span.setAttribute('guess.invalid', true);
                span.setStatus('ERROR');
                r = err("Invalid guess", span);
                return;
            }

            const id = skipTitleMap !== true ? this._possibleGuesses.self[guess] : guess;
            span.setAttribute('guess.finalId', id);
            const result = await get(
                `/guess/${id}`,
                { date: isoDateNoTime() },
                { Authorization: sget(userStore).jwt },
                undefined,
                undefined,
                span.spanId,
            );

            const title = skipTitleMap !== true ? guess : this.getTitle(guess);
            span.setAttribute('guess.finalId', title);

            if (this._guesses.includes(title)) {
                span.setAttribute('guess.duplicate', true);
                span.setStatus('ERROR');
                r = err(GuessService.duplicateGuessError);
                return;
            } else {
                span.setAttribute('guess.duplicate', false);
            }

            if (result.ok) {
                try {
                    const dto = JSON.parse(result.data as string);
                    const domain = GuessDtoToDomain(dto);

                    if (domain.ok) {
                        r = ok(domain.data as GuessDomain, span);
                    } else {
                        span.setStatus('ERROR');
                        r = err(GuessService.guessError, span)
                    }

                    return;
                }
                catch (e) {
                    span.setStatus('ERROR');
                    span.setAttribute('exception', (e as Error).message);
                    r = err(GuessService.guessError, span)
                    return;
                }
            }

            r = err(GuessService.guessError, span);
        }, parentSpan);

        return r;
    }

    public async guessCustomGame(customGameId: string, guess: string, skipTitleMap?: boolean, parentSpan?: string): Promise<Result<GuessDomain>> {
        let r = err<GuessDomain>('<UNK>')
        await withSpan('GuessService.guessCustomGame', async (span) => {
            span.setAttribute('context.gameId', customGameId);
            span.setAttribute('context.isCustomGame', true);

            if (guess.trim() === "") {
                span.setAttribute('guess.empty', true);
                r = err("Invalid guess");
                return;
            }

            if (!customGameId || customGameId.trim() === "") {
                r = err("Invalid custom game ID");
                return;
            }

            const id = skipTitleMap !== true ? this._possibleGuesses.self[guess] : guess;
            span.setAttribute('guess.finalId', id);

            const result = await get(
                `api/custom/${customGameId}/guess/${id}`,
                null,
                { Authorization: sget(userStore).jwt },
                undefined,
                true,
                span.spanId,
            );

            const title = skipTitleMap !== true ? guess : this.getTitle(guess);

            if (this._guesses.includes(title)) {
                span.setAttribute('guess.duplicate', true);
                span.setStatus('ERROR');

                r = err(GuessService.duplicateGuessError, span);
                return;
            }

            if (result.ok) {
                try {
                    const dto = JSON.parse(result.data as string);
                    const domain = GuessDtoToDomain(dto);

                    if (domain.ok) {
                        r = ok(domain.data as GuessDomain, span);
                    } else {
                        span.setStatus('ERROR');
                        r = err(GuessService.guessError, span)
                    }

                    return;
                }
                catch {
                    span.setStatus('ERROR');
                    r = err(GuessService.guessError, span)
                    return;
                }
            }

            span.setStatus('ERROR');
            r = err(GuessService.guessError, span);
        }, parentSpan);

        return r;
    }

    public async getPreviousGuesses(customGameId?: string, span?: Span): Promise<Result<GuessDomain[]>> {
        Logger.log("GuessService.getPreviousGuesses({0})", customGameId ?? "daily");

        const jwt = sget(userStore).jwt;

        const prev = customGameId
            ? await loadCustomGamePreviousGuesses(customGameId, jwt, span?.spanId)
            : await loadPreviousGuesses(jwt, span?.spanId);

        if (prev.ok) {
            const dtos = prev.data!;
            const domains = dtos.map(GuessDtoToDomain).filter(x => x.ok).map(x => x.data!);
            return ok(domains, span);
        }

        return err("Unable to load previous guesses. Try again later.", span);
    }
}
