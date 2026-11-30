import { get } from 'svelte/store';
import { userStore } from "$lib/stores/index.ts";
import { type IGuessService } from './IGuessService.ts';
import { GuessService } from './GuessService.svelte.ts';
import { AnonGuessService } from "./AnonGuessService.ts";
import { FeatureFlagService } from './FeatureFlagService.ts';
import Logger from '../logger.ts';
import { withSpan } from "../trace/trace.ts";

export class Container {
    private static _it: Container | null;

    private authGuessService: IGuessService;
    private anonGuessService: IGuessService;
    private featureFlagService: FeatureFlagService;

    private constructor() {
        Logger.log("+Container.ctor");
        this.authGuessService = new GuessService();
        this.anonGuessService = new AnonGuessService();
        this.featureFlagService = new FeatureFlagService();

        withSpan('container-init', async (span) => {
            await Promise.all([
                this.authGuessService.initialize(span.spanId),
                this.anonGuessService.initialize(span.spanId),
                this.featureFlagService.initialize(span)
            ])
        })

        Logger.log("-Container.ctor");
    }

    public get FeatureFlagService(): FeatureFlagService {
        return this.featureFlagService;
    }

    public get GuessService(): IGuessService {
        if (get(userStore).loggedIn) {
            return this.authGuessService;
        }

        return this.anonGuessService;
    }

    public static it(): Container {
        if (Container._it === undefined || Container._it === null) {
            Container._it = new Container();
        }

        return Container._it;
    }
}