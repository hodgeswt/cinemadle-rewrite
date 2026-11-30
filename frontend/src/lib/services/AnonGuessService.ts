import type { GuessDomain } from "$lib/domain.ts";
import { get, loadAnonPreviousGuesses } from "$lib/middleware.ts";
import { err, ok, type Result } from "$lib/result.ts";
import { isoDateNoTime } from "$lib/util.ts";
import type { IGuessService } from "./IGuessService.ts";
import { GuessDtoToDomain } from "$lib/mappers.ts";
import { GuessServiceShared } from "./GuessServiceShared.ts";
import Logger from "$lib/logger.ts";
import { GameSummaryDto, ImageDto } from "$lib/datamodel/dto.ts";
import { withSpan, type Span } from '$lib/trace/trace.ts';
import { Validate } from '$lib/business/typing/validations.ts';

export class AnonGuessService extends GuessServiceShared implements IGuessService {
    private readonly anonUserIdKey = 'anonUserId';

    constructor() {
        super();
    }

    public async getGameSummary(customGameId?: string, span?: Span): Promise<Result<GameSummaryDto>> {
        if (customGameId) {
            Logger.log("AnonGuessService.getGameSummary(): custom games unsupported for anon users");
            return err(GuessServiceShared.unableToLoadGameSummaryError, span);
        }

        const anonUserId = await this.getAnonUserId(span?.spanId);

        if (anonUserId === undefined) {
            return err(GuessServiceShared.unableToLoadGameSummaryError, span);
        }

        const result = await get(
            '/gameSummary/anon',
            { date: isoDateNoTime(), userId: anonUserId },
            null,
            undefined,
            undefined,
            span?.spanId,
        );

        if (!result.ok) {
            Logger.log("AnonGuessService.getGameSummary(): got bad response from server")
            return err(GuessServiceShared.unableToLoadGameSummaryError, span);
        }

        const data = JSON.parse(result.data!);
        if (!Validate(GameSummaryDto, data, undefined, span)) {
            Logger.log("AnonGuessService.getGameSummary(): got invalid object {0}", data)
            return err(GuessServiceShared.unableToLoadGameSummaryError, span);
        }

        return ok(data, span);
    }

    public async getVisualClue(customGameId?: string, span?: Span): Promise<Result<ImageDto>> {
        if (customGameId) {
            Logger.log("AnonGuessService.getVisualClue(): custom games unsupported for anon users");
            return err(AnonGuessService.unableToLoadImageError, span);
        }

        const anonUserId = await this.getAnonUserId(span?.spanId);

        if (anonUserId === undefined) {
            return err(GuessServiceShared.guessError, span);
        }

        const result = await get(
            '/target/image/anon',
            { date: isoDateNoTime(), userId: anonUserId },
            null,
            true,
            undefined,
            span?.spanId,
        )

        if (!result.ok) {
            Logger.log("AnonGuessService.getVisualClue(): got bad response from server")
            return err(AnonGuessService.unableToLoadImageError, span);
        }

        const data = JSON.parse(result.data!);

        if (!Validate(ImageDto, data, undefined, span)) {
            Logger.log("AnonGuessService.getVisualClue(): got invalid object {0}", data);
            return err(AnonGuessService.unableToLoadImageError, span);
        }
        return ok(data as ImageDto, span);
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

            Logger.log("AnonGuessService.getAnonUserId(): Acquired anon id: {0}", result.data!);

            const data = result.data!
            localStorage.setItem(this.anonUserIdKey, data);
            storedAnonUserId = data;
        }

        return storedAnonUserId;
    }

    public async getPreviousGuesses(customGameId?: string, span?: Span): Promise<Result<GuessDomain[]>> {
        if (customGameId) {
            Logger.log("AnonGuessService.getPreviousGuesses(): custom games unsupported for anon users");
            return err(AnonGuessService.unableToGetPreviousError, span);
        }

        Logger.log("+GuessService.getPreviousGuesses()");

        const anonUserId = await this.getAnonUserId(span?.spanId);

        if (anonUserId === undefined) {
            Logger.log("GuessService.getPreviousGuesses(): unknown anon user id");
            Logger.log("-GuessService.getPreviousGuesses()");
            return err(AnonGuessService.unableToGetPreviousError, span);
        }

        const prev = await loadAnonPreviousGuesses(anonUserId, span?.spanId);

        if (prev.ok) {
            const dtos = prev.data!;
            const domains = dtos.map(GuessDtoToDomain).filter(x => x.ok).map(x => x.data!);
            return ok(domains, span);
        }

        return err("Unable to load previous guesses. Try again later.", span);
    }

    public async guess(guess: string, skipTitleMap?: boolean, parentSpan?: string): Promise<Result<GuessDomain>> {
        let r = err<GuessDomain>('unable to perform guess');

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
                r = err("Invalid guess", span);
                return;
            }

            const id = skipTitleMap !== true ? this._possibleGuesses.self[guess] : guess;

            span.setAttribute('guess.finalId', id);

            const anonUserId = await this.getAnonUserId(span.spanId);
            span.setAttribute('context.userId', anonUserId);
            span.setAttribute('context.isAnon', true);

            if (anonUserId === undefined) {
                span.setStatus('ERROR');
                r = err(GuessServiceShared.guessError, span);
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
                r = err(AnonGuessService.duplicateGuessError, span);
                return;
            }

            span.setAttribute('guess.duplicate', false);

            if (result.ok) {
                try {
                    const dto = JSON.parse(result.data as string);
                    const domain = GuessDtoToDomain(dto);

                    if (domain.ok) {
                        r = ok(domain.data as GuessDomain, span);
                    } else {
                        span.setStatus('ERROR');
                        r = err(AnonGuessService.guessError, span)
                    }

                    return;
                }
                catch {
                    span.setStatus('ERROR');
                    r = err(AnonGuessService.guessError, span);
                    return;
                }
            }

            span.setStatus('ERROR');
            r = err(AnonGuessService.guessError, span);
        }, parentSpan);

        return r;
    }

    // deno-lint-ignore require-await
    public async guessCustomGame(_customGameId: string, _guess: string, _skipTitleMap?: boolean, _parentSpan?: string): Promise<Result<GuessDomain>> {
        return err(AnonGuessService.guessError);
    }
}
