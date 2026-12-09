import { getGlobalPref } from "@utils/pref-utils";
import { STATES } from "@utils/global";
import { GlobalPref } from "@/enums/pref-keys";
import { NativeMkbMode } from "@/enums/pref-values";
import type { AppState } from "./app-state";
import type { HookRegistry } from "./hook-registry";
import { wrapFetch } from "./fetch-chain";
import { isHydrationCommitted } from "./react-internals";
import { waitTimeFetch } from "./wait-time";
import { installLoadingScreen } from "./loading-screen";
import { installGameCards } from "./game-cards";
import { installSiteStyle } from "./site-style";
import { installImageQuality } from "./image-quality";

const HYDRATION_POLL_MS = 100;
const TIMEOUT_AFTER_LOAD_MS = 10_000;
const DEFAULT_IMAGE_QUALITY = 90;

// React hydrates the whole <html>; nodes added before hydration commits are a hydration mismatch.
function hydrationCommitted(): Promise<void> {
    return new Promise((resolve, reject) => {
        const poll = window.setInterval(() => {
            if (isHydrationCommitted(document.documentElement)) {
                window.clearInterval(poll);
                resolve();
            }
        }, HYDRATION_POLL_MS);

        window.addEventListener('load', () => window.setTimeout(() => {
            window.clearInterval(poll);
            reject(new Error(`React hydration not committed ${TIMEOUT_AFTER_LOAD_MS} ms after load`));
        }, TIMEOUT_AFTER_LOAD_MS), { once: true });
    });
}

async function customInputs(touchLayoutIds: Promise<string[]>) {
    const forcedMkb = getGlobalPref(GlobalPref.NATIVE_MKB_MODE) === NativeMkbMode.OFF ? [] : getGlobalPref(GlobalPref.NATIVE_MKB_FORCED_GAMES);
    const upperCase = (ids: string[]) => new Set(ids.map(id => id.toUpperCase()));
    return { touch: upperCase(await touchLayoutIds.catch((): string[] => [])), mkb: upperCase(forcedMkb) };
}

export function registerBrowseUi(hooks: HookRegistry, appState: AppState, touchLayoutIds: Promise<string[]>) {
    const hydrated = hydrationCommitted();
    const loadingScreen = hydrated.then(() => installLoadingScreen(appState));

    hooks.register('wait-time', [GlobalPref.LOADING_SCREEN_SHOW_WAIT_TIME, GlobalPref.UI_GAME_CARD_SHOW_WAIT_TIME], () => wrapFetch(window, inner => waitTimeFetch(inner, {
        onLogin({ region, gsToken }) {
            STATES.selectedRegion = region;
            STATES.gsToken = gsToken;
        },
        onWaitTime: waitTime => loadingScreen.then(screen => screen.showWaitTime(waitTime)),
    })));
    hooks.register('loading-screen', [GlobalPref.LOADING_SCREEN_GAME_ART, GlobalPref.LOADING_SCREEN_SHOW_WAIT_TIME], async () => { await loadingScreen; });
    hooks.register('game-cards', [GlobalPref.UI_GAME_CARD_SHOW_WAIT_TIME], async () => {
        const custom = await customInputs(touchLayoutIds);
        await hydrated;
        installGameCards(appState, custom, getGlobalPref(GlobalPref.UI_GAME_CARD_SHOW_WAIT_TIME));
    });
    hooks.register('site-style', [GlobalPref.UI_HIDE_SECTIONS, GlobalPref.UI_THEME, GlobalPref.UI_SCROLLBAR_HIDE, GlobalPref.UI_REDUCE_ANIMATIONS], async () => {
        await hydrated;
        installSiteStyle();
    });

    const imageQuality = getGlobalPref(GlobalPref.UI_IMAGE_QUALITY);
    imageQuality !== DEFAULT_IMAGE_QUALITY && hooks.register('image-quality', [GlobalPref.UI_IMAGE_QUALITY], () => installImageQuality(imageQuality));
}
