import type { GuessDomain } from "$lib/domain.ts";
import { get } from "$lib/middleware.ts";
import { err, isOk, ok, unwrap, type Result } from "$lib/business/funct/result.ts";
import { isoDateNoTime } from "$lib/util.ts";
import type { IGuessService } from "./IGuessService.ts";
import { userStore } from "$lib/stores/index.ts";
import { GuessDtoToDomain } from "$lib/mappers.ts";
import { GuessServiceShared } from "./GuessServiceShared.ts";
import { GameSummaryDto, ImageDto } from "$lib/datamodel/dto.ts";
import { get as sget } from 'svelte/store';
import { type Span, withSpanR } from '$lib/trace/trace.ts';
import { Api } from "$lib/api/api.ts";
import { B } from "$lib/business/funct/combinators.ts";
import { optOf } from "$lib/business/funct/option.ts";

export class GuessService extends GuessServiceShared implements IGuessService {
    constructor() {
        super();
    }

    public async getGameSummary(customGameId?: string, span?: Span): Promise<Result<GameSummaryDto, string>> {
        const gameId = customGameId ?? isoDateNoTime();
        const userToken = sget(userStore).jwt;

        return await Api.getGameSummary({
            isAnon: false,
            gameId: gameId,
            userToken: userToken,
            isCustomGame: !!customGameId,
            parentSpan: span?.spanId
        });
    }

    public async getVisualClue(customGameId?: string, span?: Span): Promise<Result<ImageDto, string>> {
        const gameId = customGameId ?? isoDateNoTime();
        const userToken = sget(userStore).jwt;

        return await Api.getVisualClue({
            isAnon: false,
            gameId: gameId,
            userToken: userToken,
            isCustomGame: !!customGameId,
            parentSpan: span?.spanId
        });
    }

    public async guess(guess: string, skipTitleMap?: boolean, parentSpan?: string): Promise<Result<GuessDomain, string>> {
        const spanned = B(withSpanR)(optOf<string>)(parentSpan)('GuessService.guess');
        return await spanned(async (span) => {
            if (!(await this.initialize(span.spanId))) {
                span.setStatus('ERROR');
                return err('Unable to make guess');
            }

            if (guess.trim() === "") {
                span.setAttribute('guess.invalid', true);
                span.setStatus('ERROR');
                return err("Invalid guess");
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
                return err(GuessService.duplicateGuessError);
            }

            span.setAttribute('guess.duplicate', false);

            if (result.ok) {
                try {
                    const dto = JSON.parse(result.data as string);
                    const domain = GuessDtoToDomain(dto);

                    if (isOk(domain)) {
                        return ok(unwrap(domain) as GuessDomain);
                    }
                    span.setStatus('ERROR');
                    return err(GuessService.guessError)
                }
                catch (e) {
                    span.setStatus('ERROR');
                    span.setAttribute('exception', (e as Error).message);
                    return err(GuessService.guessError)
                }
            }

            return err(GuessService.guessError);
        });
    }

    public async guessCustomGame(customGameId: string, guess: string, skipTitleMap?: boolean, parentSpan?: string): Promise<Result<GuessDomain, string>> {
        const spanned = B(withSpanR)(optOf<string>)(parentSpan)('GuessService.guessCustomGame');
        return await spanned(async (span) => {
            span.setAttribute('context.gameId', customGameId);
            span.setAttribute('context.isCustomGame', true);

            if (guess.trim() === "") {
                span.setAttribute('guess.empty', true);
                return err("Invalid guess");
            }

            if (!customGameId || customGameId.trim() === "") {
                return err("Invalid custom game ID");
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

                return err(GuessService.duplicateGuessError);
            }

            if (result.ok) {
                try {
                    const dto = JSON.parse(result.data as string);
                    const domain = GuessDtoToDomain(dto);

                    if (isOk(domain)) {
                        return ok(unwrap(domain) as GuessDomain);
                    }

                    span.setStatus('ERROR');
                    return err(GuessService.guessError)
                }
                catch {
                    span.setStatus('ERROR');
                    return err(GuessService.guessError)
                }
            }

            span.setStatus('ERROR');
            return err(GuessService.guessError);
        });
    }

    public async getPreviousGuesses(customGameId?: string, span?: Span): Promise<Result<GuessDomain[], string>> {
        const userToken = sget(userStore).jwt;

        const r = await Api.loadPreviousGuesses({
            userToken: userToken,
            isAnon: false,
            customGameId: customGameId,
            parentSpan: span?.spanId
        });

        if (!isOk(r)) {
            return err("Unable to load previous guesses. Try again later.")
        }

        return (ok(unwrap(r)
                    .self.map(GuessDtoToDomain)
                    .filter(isOk)
                    .map(unwrap)))
    }
}
