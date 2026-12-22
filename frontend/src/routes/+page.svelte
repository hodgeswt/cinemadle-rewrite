<script lang="ts">
    import { onMount } from "svelte";
    import { Container } from "$lib/services";
    import PageWrapper from "$lib/ui/PageWrapper.svelte";
    import Game from "$lib/business/game/Game.svelte";
    import { isoDateNoTime } from "$lib/util";
    import { getGameState } from "$lib/business/game/Game.state.svelte";
    import Header from "$lib/ui/Header.svelte";
    import { withSpan } from "$lib/trace/trace";
    import { Api } from "$lib/api/api";

    let gameId = $state(isoDateNoTime());


    let guessService = () => Container.it().GuessService;
    let serverDown = $state(false);
    let game = $derived(getGameState(gameId));

    onMount(async () => {
        await withSpan("mainpage-onmount", async (span) => {
            span.addEvent("pageLoad");
            game.parentLoading = true;
            try {
                serverDown = !(await Api.ping(span.spanId));
                span.setAttribute("healthcheck.ok", !serverDown);
            } catch (e) {
                span.setAttribute("healthcheck.ok", false);
                serverDown = true;
            }

            game.parentLoading = false;
        });
    });
</script>

<PageWrapper>
    {#if serverDown}
        <Header showDate={true} lose={false} />
        <h2
            class="mb-4 text-2xl font-semibold leading-none tracking-tight"
            data-testid="serverdown-text"
        >
            server down. please try again later
        </h2>
    {/if}

    {#if !serverDown}
        <Header showDate={true} lose={game.lose} />
        <Game {gameId} guessService={guessService()} isCustomGame={false} />
    {/if}
</PageWrapper>
