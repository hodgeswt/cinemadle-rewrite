<script lang="ts">
    import Skeleton from "$lib/components/ui/skeleton/skeleton.svelte";
    import { Api } from "$lib/api/api";
    import type { IGuessService } from "$lib/services";
    import { Container } from "$lib/services";
    import { onMount } from "svelte";
    import { isErr, unwrap } from "$lib/business/funct/result";

    let loading = $state(true);
    let guessServicePing = $state(0);
    let serverDown = $state(false);
    let imageData = $state("");

    let guessService = (): IGuessService => Container.it().GuessService;
    const { customGameId = null } = $props();

    onMount(async () => {
        while (!guessService().isInitialized()) {
            if (guessServicePing === Api.PING_LIMIT) {
                serverDown = true;
                loading = false;
                return;
            }

            guessServicePing += 1;
            await new Promise((x) => setTimeout(x, 1000));
        }

        const result = await guessService().getVisualClue(customGameId ?? undefined);

        if (isErr(result)) {
            serverDown = true;
            loading = false;
            return;
        }

        imageData = unwrap(result).imageData;
        loading = false;
        serverDown = false;
    });
</script>

{#if loading}
    <Skeleton class="h-[200px] w-full mb-4" data-testid="visualclue-skeleton" />
{:else if serverDown}
    <p data-testid="visualclue-loaderror-text">unable to load image</p>
{:else}
    <img src={imageData} alt="blurred movie banner" style='w-500' data-testid="visualclue-image"/>
{/if}

