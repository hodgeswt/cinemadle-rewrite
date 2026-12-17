import { writable, get } from 'svelte/store';
import { type HintsResponseDto, Hints } from '$lib/datamodel/dto.ts';
import Logger from '$lib/logger.ts';
import { Api } from '$lib/api/api.ts';
import { isOk, unwrap } from "$lib/business/funct/result.ts";

export type HintsStore = {
    hints: HintsResponseDto | null;
    loading: boolean;
    error: string | null;
};

const HINTS_STORAGE_KEY = 'cinemadle_hints';
const HINTS_DATE_KEY = 'cinemadle_hints_date';

function getStoredHints(): HintsResponseDto | null {
    if (typeof window === 'undefined') return null;
    
    try {
        const storedDate = localStorage.getItem(HINTS_DATE_KEY);
        const today = new Date().toISOString().split('T')[0];
        
        // Clear if different day
        if (storedDate !== today) {
            localStorage.removeItem(HINTS_STORAGE_KEY);
            localStorage.removeItem(HINTS_DATE_KEY);
            return null;
        }
        
        const stored = localStorage.getItem(HINTS_STORAGE_KEY);
        if (stored) {
            return JSON.parse(stored);
        }
    } catch (e) {
        Logger.log('hintsStore: failed to get stored hints: {0}', e);
    }
    return null;
}

function storeHints(hints: HintsResponseDto): void {
    if (typeof window === 'undefined') return;
    
    try {
        const today = new Date().toISOString().split('T')[0];
        localStorage.setItem(HINTS_STORAGE_KEY, JSON.stringify(hints));
        localStorage.setItem(HINTS_DATE_KEY, today);
    } catch (e) {
        Logger.log('hintsStore: failed to store hints: {0}', e);
    }
}

function createHintsStore() {
    const { subscribe, set, update } = writable<HintsStore>({
        hints: getStoredHints(),
        loading: false,
        error: null,
    });

    return {
        subscribe,
        
        async fetchHints(userToken: string, customGameId?: string, parentSpan?: string): Promise<void> {
            update(s => ({ ...s, loading: true, error: null }));
            
            try {
                
                const result = await Api.getHints({
                    userToken: userToken,
                    isAnon: false,
                    customGameId: customGameId,
                    parentSpan: parentSpan
                });
                
                if (isOk(result)) {
                    const hints = unwrap(result);
                    // only the daily game's hints are persisted
                    if (!customGameId) {
                        storeHints(hints);
                    }
                    set({ hints, loading: false, error: null });
                } else {
                    update(s => ({ ...s, loading: false, error: 'Failed to fetch hints' }));
                }
            } catch (e) {
                Logger.log('hintsStore: error fetching hints: {0}', e);
                update(s => ({ ...s, loading: false, error: 'Failed to fetch hints' }));
            }
        },
        
        async fetchHintsAnon(anonUserId: string, parentSpan?: string): Promise<void> {
            update(s => ({ ...s, loading: true, error: null }));
            
            try {
                const result = await Api.getHints({
                    userToken: anonUserId,
                    isAnon: true,
                    parentSpan: parentSpan
                });
                
                if (isOk(result)) {
                    const hints = unwrap(result);
                    storeHints(hints);
                    set({ hints, loading: false, error: null });
                } else {
                    update(s => ({ ...s, loading: false, error: 'Failed to fetch hints' }));
                }
            } catch (e) {
                Logger.log('hintsStore: error fetching anon hints: {0}', e);
                update(s => ({ ...s, loading: false, error: 'Failed to fetch hints' }));
            }
        },
        
        invalidate(): void {
            if (typeof window !== 'undefined') {
                localStorage.removeItem(HINTS_STORAGE_KEY);
                localStorage.removeItem(HINTS_DATE_KEY);
            }
            set({ hints: null, loading: false, error: null });
        },

        // clears in-memory hints without touching the persisted daily hints
        clear(): void {
            set({ hints: null, loading: false, error: null });
        },

        getHintsForField(fieldKey: string): Hints | null {
            const state = get({ subscribe });
            switch(fieldKey) {
                case 'boxOffice': return state.hints?.boxOffice ?? null;
                case 'cast': return state.hints?.cast ?? null;
                case 'creatives': return state.hints?.creatives ?? null;
                case 'rating': return state.hints?.rating ?? null;
                case 'year': return state.hints?.year ?? null;
                case 'genre': return state.hints?.genre ?? null;
                default: return null;
            }
        }
    };
}

export const hintsStore = createHintsStore();
