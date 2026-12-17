import type { GuessDomain } from "$lib/domain.ts";
import { get } from "$lib/middleware.ts";
import { err, isOk, ok, unwrap, type Result } from "$lib/business/funct/result.ts";
import { isoDateNoTime } from "$lib/util.ts";
import type { IGuessService } from "./IGuessService.ts";
import { GuessDtoToDomain } from "$lib/mappers.ts";
import { GuessServiceShared } from "./GuessServiceShared.ts";
import { GameSummaryDto, ImageDto } from "$lib/datamodel/dto.ts";
import { withSpan, type Span } from '$lib/trace/trace.ts';
import { Api } from "$lib/api/api.ts";

export class AnonGuessService extends GuessServiceShared implements IGuessService {
    private readonly anonUserIdKey = 'anonUserId';

    constructor() {
        super();
    }

    public async getGameSummary(customGameId?: string, span?: Span): Promise<Result<GameSummaryDto, string>> {
        const gameId = customGameId ?? isoDateNoTime();
        const anonUserId = await this.getAnonUserId(span?.spanId);

        if (anonUserId === undefined) {
            return err(GuessServiceShared.guessError);
        }

        return await Api.getGameSummary({
            isAnon: true,
            gameId: gameId,
            userToken: anonUserId,
            isCustomGame: !!customGameId,
            parentSpan: span?.spanId
        });
    }

    public async getVisualClue(customGameId?: string, span?: Span): Promise<Result<ImageDto, string>> {
        const gameId = customGameId ?? isoDateNoTime();
        const anonUserId = await this.getAnonUserId(span?.spanId);

        if (anonUserId === undefined) {
            return err(GuessServiceShared.guessError);
        }

        return await Api.getVisualClue({
            isAnon: true,
            gameId: gameId,
            userToken: anonUserId,
            isCustomGame: !!customGameId,
            parentSpan: span?.spanId
        });
    }

    private async getAnonUserId(parentSpan?: string): Promise<string | undefined> {
        if (typeof window === 'undefined') {
            return undefined;
        }

        let storedAnonUserId = localStorage.getItem(this.anonUserIdKey);

        if (storedAnonUserId === null || storedAnonUserId === "") {
            const result = await get('/anonUserId', null, null, true, undefined, parentSpan);

            if (!result.ok) {
                return undefined;
            }

            const data = result.data!
            localStorage.setItem(this.anonUserIdKey, data);
            storedAnonUserId = data;
        }

        return storedAnonUserId!;
    }

    public async getPreviousGuesses(customGameId?: string, span?: Span): Promise<Result<GuessDomain[], string>> {
        if (customGameId) {
            return err(AnonGuessService.unableToGetPreviousError);
        }

        const anonUserId = await this.getAnonUserId(span?.spanId);

        if (anonUserId === undefined) {
            return err(AnonGuessService.unableToGetPreviousError);
        }

        const r = await Api.loadPreviousGuesses({
            userToken: anonUserId,
            isAnon: true,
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

    public async guess(guess: string, skipTitleMap?: boolean, parentSpan?: string): Promise<Result<GuessDomain, string>> {
        let r = err<GuessDomain, string>('unable to perform guess');

        await withSpan('AnonGuessService.guess', async (span) => {
            if (!this.isInitialized) {
                await this.initialize();

                if (!this.isInitialized) {
                    span.setStatus('ERROR');
                    span.setAttribute('initialized', false);
                    r = err('unable to initialize guess service');
                    return;
                }
            }

            span.setAttribute('initialized', true);

            if (guess.trim() === "") {
                span.setAttribute('guess.invalid', true);
                span.setStatus('ERROR');
                r = err("Invalid guess");
                return;
            }

            const id = skipTitleMap !== true ? this._possibleGuesses.self[guess] : guess;

            span.setAttribute('guess.finalId', id);

            const anonUserId = await this.getAnonUserId(span.spanId);
            span.setAttribute('context.userId', anonUserId);
            span.setAttribute('context.isAnon', true);

            if (anonUserId === undefined) {
                span.setStatus('ERROR');
                r = err(GuessServiceShared.guessError);
                return;
            }

            const result = await get(
                `/guess/anon/${id}`,
                { date: isoDateNoTime(), userId: anonUserId },
                undefined,
                undefined,
                undefined,
                span.spanId,
            );

            const title = skipTitleMap !== true ? guess : this.getTitle(guess);

            span.setAttribute('responseData.title', title);

            if (this._guesses.includes(title)) {
                span.setAttribute('guess.duplicate', true);
                r = err(AnonGuessService.duplicateGuessError);
                return;
            }

            span.setAttribute('guess.duplicate', false);

            if (result.ok) {
                try {
                    const dto = JSON.parse(result.data as string);
                    const domain = GuessDtoToDomain(dto);

                    if (isOk(domain)) {
                        r = ok(unwrap(domain) as GuessDomain);
                    } else {
                        span.setStatus('ERROR');
                        r = err(AnonGuessService.guessError)
                    }

                    return;
                }
                catch {
                    span.setStatus('ERROR');
                    r = err(AnonGuessService.guessError);
                    return;
                }
            }

            span.setStatus('ERROR');
            r = err(AnonGuessService.guessError);
        }, parentSpan);

        return r;
    }

    // deno-lint-ignore require-await
    public async guessCustomGame(_customGameId: string, _guess: string, _skipTitleMap?: boolean, _parentSpan?: string): Promise<Result<GuessDomain, string>> {
        return err(AnonGuessService.guessError);
    }
}
