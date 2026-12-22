<script lang="ts">
  import BuyMeAPizza from "$lib/ui/BuyMeAPizza.svelte";
  import HintsDisplay from "$lib/ui/HintsDisplay.svelte";
  import { flip } from "svelte/animate";
  import { validateAndRefreshToken } from "$lib/middleware";
  import { onMount } from "svelte";
  import { userStore, hintsStore } from "$lib/stores";
  import { toast } from "svelte-sonner";
  import { type IGuessService } from "$lib/services";
  import VisualClue from "$lib/ui/VisualClue.svelte";
  import { getGameState } from "./Game.state.svelte";
  import GameOverSubheader from "./subcomponents/GameOverSubheader.svelte";
  import GameDialogs from "./subcomponents/GameDialogs.svelte";
  import GameLoading from "./subcomponents/GameLoading.svelte";
  import VisualClueOption from "./subcomponents/VisualClueOption.svelte";
  import InputBox from "./subcomponents/InputBox.svelte";
  import SearchResults from "./subcomponents/SearchResults.svelte";
  import Guess from "./subcomponents/Guess.svelte";
  import { withSpan } from "$lib/trace/trace";
  import { isoDateNoTime } from "$lib/util";
  import { Api } from "$lib/api/api";
  import { isErr, unwrap, unwrapErr } from "$lib/business/funct/result";

  type PropsType = {
    gameId: string;
    guessService: IGuessService;
    isCustomGame: boolean;
  };

  let { gameId, guessService, isCustomGame }: PropsType = $props();

  const game = getGameState(gameId);
  const customGameId = isCustomGame ? gameId : undefined;

  const openError = (message: string) => {
    game.errorMessage = message;

    game.dialogs?.open({
      titleText: "uh-oh!",
      dialogId: "error",
      body: errorText,
    });
  };

  onMount(async () => {
    await withSpan("game-onmount", async (span) => {
      try {
        game.guessService = guessService;
        game.isCustomGame = isCustomGame;

        span.setAttribute("context.gameId", customGameId ?? isoDateNoTime());
        span.setAttribute("context.isCustomGame", customGameId ? true : false);

        let promises = [];

        if ($userStore.loggedIn) {
          promises.push(
            validateAndRefreshToken(
              $userStore.jwt,
              $userStore.refreshToken,
              span.spanId,
            ),
          );
        }

        // the store may be holding cached daily hints; don't show them for a custom game
        if (customGameId) {
          hintsStore.clear();
        }

        refreshHints(span?.spanId);

        promises.push(
          (async () => {
            const answer = customGameId
              ? await Api.getAnswer({
                  customGameId: customGameId,
                  userToken: $userStore.jwt,
                  parentSpan: span.spanId,
                })
              : await Api.getAnswer({ parentSpan: span.spanId });
            if (isErr(answer)) {
              throw new Error(unwrapErr(answer));
            }

            game.answer = unwrap(answer);
          })(),
        );

        promises.push(guessService.initialize());

        await Promise.allSettled(promises);

        const prev = await guessService.getPreviousGuesses(customGameId, span);
        if (isErr(prev)) {
          span.setStatus("ERROR");
          throw new Error(unwrapErr(prev));
        }

        game.guesses = unwrap(prev);
        game.gameLoading = false;
      } catch (e) {
        openError("Unable to contact server.");
        span.setStatus("ERROR");
        game.gameLoading = false;
      }

      span.setStatus("OK");
    });
  });

  async function showShareSheet(_event: Event): Promise<void> {
    await withSpan("show-share-sheet", async (span) => {
      span.setAttribute("game.id", customGameId ?? isoDateNoTime());
      span.setAttribute("game.isCustomGame", customGameId ? true : false);

      const result = await guessService.getGameSummary(customGameId, span);
      game.shareData = isErr(result) ? [unwrapErr(result)] : unwrap(result).summary;
      game.dialogs?.open({
        titleText: "your results",
        dialogId: "results",
        confirmButtonText: "close",
        cancelButtonText: "share",
        cancelCallback: () => deviceShare(),
        body: shareSheet,
      });
    });
  }

  async function deviceShare(): Promise<void> {
    let shareData = game.shareData.join("\n");

    if (!navigator.share) {
      navigator.clipboard.writeText(shareData);
      toast("copied to clipboard");
      return;
    }

    const url = isCustomGame
      ? `https://cinemadle.com/customGame/${gameId}`
      : "https://cinemadle.com";

    navigator.share({
      title: "cinemadle",
      text: shareData,
      url: url,
    });
  }

  async function makeGuess(guess: string): Promise<void> {
    await withSpan("make-guess", async (span) => {
      span.setAttribute("guess.id", guess);
      span.setAttribute("guess.gameId", customGameId ?? isoDateNoTime());
      let result = customGameId
        ? await guessService.guessCustomGame(
            customGameId,
            guess,
            undefined,
            span.spanId,
          )
        : await guessService.guess(guess, undefined, span.spanId);

      if (isErr(result)) {
        openError(unwrapErr(result));
        span.setStatus("ERROR");
        return;
      }

      game.guesses.push(unwrap(result));

      span.setStatus("OK");
    });

    // Refresh hints after successful guess (non-blocking)
    if (customGameId) {
      hintsStore.clear();
    } else {
      hintsStore.invalidate();
    }
    refreshHints();
  }

  function refreshHints(parentSpan?: string): void {
    if ($userStore.loggedIn) {
      hintsStore.fetchHints($userStore.jwt, customGameId, parentSpan);
    } else {
      const anonUserId = localStorage.getItem("anonUserId");
      if (anonUserId) {
        hintsStore.fetchHintsAnon(anonUserId ?? "", parentSpan);
      }
    }
  }

  function showVisualClue(_event: Event): void {
    game.dialogs?.open({
      titleText: "visual clue",
      dialogId: "visualclue",
      body: visualClue,
    });
  }
</script>

{#snippet errorText()}
  {game.errorMessage}
{/snippet}

{#snippet shareSheet()}
  {#each game.shareData as line}
    <div class="leading-none">{line}</div>
  {/each}
{/snippet}

{#snippet visualClue()}
  <VisualClue {customGameId} />
{/snippet}

{#if !game.loading}
  {#if game.gameOver}
    <GameOverSubheader {showShareSheet} {gameId} />
  {/if}

  {#if game.remainingGuesses > 0 && !game.win}
    <InputBox {gameId} guessMadeCallback={makeGuess} />

    {#if game.filteredGuesses.length > 0}
      <SearchResults {gameId} guessMadeCallback={makeGuess} />
    {/if}
  {/if}

  {#if $userStore.loggedIn && game.visualClueEligible}
    <VisualClueOption onclick={showVisualClue} {gameId} />
  {/if}

  {#if game.anyGuesses}
    <HintsDisplay {gameId} />
  {/if}

  <GameDialogs bind:this={game.dialogs} {gameId} />

  <div class="guesses z-10">
    {#each game.noWinGuesses as _, i (_)}
      <div animate:flip={{ duration: 1000 }}>
        <Guess {gameId} index={i} />
      </div>
    {/each}
  </div>
{/if}

{#if game.loading}
  <GameLoading />
{/if}

{#if !game.loading && game.guesses.length > 0}
  <BuyMeAPizza />
{/if}
