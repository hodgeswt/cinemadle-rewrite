import type { GuessDomain } from "$lib/domain.ts";
import { find } from "$lib/util/fuzzy.ts";
import { writable } from "svelte/store";
import { SvelteMap } from "svelte/reactivity";
import GameDialogs from "./subcomponents/GameDialogs.svelte";
import type { IGuessService } from "$lib/services/IGuessService.ts";

class GameState {
    readonly LIMIT = 10;

    guessInput = $state("");
    errorMessage = $state("");
    shareData = $state([] as string[]);
    searchOpen = $state(false);
    gameLoading = $state(true);
    parentLoading = $state(true);
    loading = $derived(this.gameLoading || this.parentLoading);
    guessServicePing = $state(0);
    dialogs: GameDialogs | undefined = $state();

    isCustomGame = $state(false);

    answerOpen = writable(false);

    guesses: GuessDomain[] = $state([]);

    anyGuesses = $derived(this.guesses.length > 0);
    remainingGuesses = $derived(this.LIMIT - this.guesses.length);
    visualClueEligible = $derived(this.guesses.length >= 6);

    guessService: IGuessService | undefined = $state();

    
    customGameAnswerTitle = $state("");
    answer: GuessDomain | undefined = $state()
    answerTitle = $derived(this.answer?.title ?? "unknown (this is a bug)");

    win = $derived(this.guesses.filter((x) => x.win).length > 0);
    lose = $derived(this.guesses.length >= this.LIMIT && !this.win);
    done = $derived(this.guesses.length >= this.LIMIT && this.win);
    gameOver = $derived(this.win || this.lose);

    titles = $derived(this.guesses.map((x) => x.title));

    filteredGuesses = $derived(
        this.guessService ?
            find(
                this.guessInput,
                this.guessService.possibleGuessTitles()
            )
                .filter((x) => !this.titles.includes(x))
                .filter((_, i) => i < 10) : []
    );

    noWinGuesses = $derived(this.guesses.filter(g => !g.win).reverse())

    constructor() {
        $effect(() => {
            if (!this.lose) {
                return;
            }
        });
    }
};

const gameStates = new SvelteMap<string, GameState>();

export const getGameState = (id: string) => gameStates.getOrInsert(id, new GameState());
export const clearGameStates = () => (() => gameStates.clear())();
