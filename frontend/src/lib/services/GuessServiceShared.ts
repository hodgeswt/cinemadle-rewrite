import type { GuessDomain, PossibleMediaDomain } from "$lib/domain.ts";
import type { GameSummaryDto, ImageDto } from "$lib/datamodel/dto.ts";
import Logger from "$lib/logger.ts";
import { type Result } from "$lib/result.ts";
import type { IGuessService } from "./IGuessService.ts";
import { Api } from "$lib/api/api.ts";
import { withSpan } from '$lib/trace/trace.ts';

export abstract class GuessServiceShared implements IGuessService {
    static guessError = "error making that guess! try another option.";
    static duplicateGuessError = "guess already made! try another option.";
    static unableToGetPreviousError = "unable to get previous guesses. try again later.";
    static unableToLoadImageError = "unable to load visual clue.";
    static unableToLoadGameSummaryError = "unable to load game summary.";

    private _initialized;
    protected _guesses: string[] = [];

    protected _possibleGuessTitles: string[] = [];
    protected _possibleGuesses: PossibleMediaDomain = { self: {} as Record<string, number> };

    constructor() {
        this._initialized = false;
    }

    possibleGuesses(): PossibleMediaDomain {
        return this._possibleGuesses;
    }

    possibleGuessTitles(): string[] {
        return this._possibleGuessTitles;
    }

    abstract guess(guess: string, skipTitleMap?: boolean): Promise<Result<GuessDomain>>;
    abstract guessCustomGame(customGameId: string, guess: string, skipTitleMap?: boolean): Promise<Result<GuessDomain>>;
    abstract getVisualClue(customGameId?: string): Promise<Result<ImageDto>>;
    abstract getGameSummary(customGameId?: string): Promise<Result<GameSummaryDto>>;

    isInitialized(): boolean {
        return this._initialized;
    }

    async initialize(parentSpan?: string): Promise<boolean> {
        await withSpan('GuessServiceShared.initialize', async (span) => {
            if (this._initialized) {
                span?.setAttribute('earlyReturn', true);
                return;
            }

            span?.setAttribute('earlyReturn', false);

            const result = await Api.getPossibleMovies(span?.spanId);

            if (result.ok) {
                this._possibleGuesses = result.data!;
                this._possibleGuessTitles = Object.keys(result.data!.self);
                this._initialized = true;
            }

            span?.setAttribute('initialized', this._initialized);
        }, parentSpan);

        return this._initialized;
    }

    protected getTitle(guess: string): string {
        Logger.log("GuessServiceShared.getTitle({0})", guess);
        return Object.keys(this._possibleGuesses.self).find(
            (x) => this._possibleGuesses.self[x]?.toString() === guess,
        ) ?? "unknown";
    }

    abstract getPreviousGuesses(customGameId?: string): Promise<Result<GuessDomain[]>>;
}