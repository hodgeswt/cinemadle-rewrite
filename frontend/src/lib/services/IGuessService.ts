import type { GuessDomain, PossibleMediaDomain } from "$lib/domain.ts";
import type { GameSummaryDto, ImageDto } from "$lib/datamodel/dto.ts";
import type { Result } from "$lib/result.ts";
import { type Span } from "$lib/trace/trace.ts";

export interface IGuessService {
    guess(guess: string, skipTitleMap?: boolean, parentSpan?: string): Promise<Result<GuessDomain>>;
    guessCustomGame(customGameId: string, guess: string, skipTitleMap?: boolean, parentSpan?: string): Promise<Result<GuessDomain>>;
    isInitialized(): boolean;
    initialize(parentSpan?: string): Promise<boolean>;
    possibleGuesses(): PossibleMediaDomain;
    possibleGuessTitles(): string[];
    getPreviousGuesses(customGameId?: string, span?: Span): Promise<Result<GuessDomain[]>>;
    getVisualClue(customGameId?: string, span?: Span): Promise<Result<ImageDto>>;
    getGameSummary(customGameId?: string, span?: Span): Promise<Result<GameSummaryDto>>;
}
