import { getGlobalPref } from "@utils/pref-utils";
import { STATES } from "@utils/global";
import { GlobalPref } from "@/enums/pref-keys";
import type { AppState } from "./app-state";
import type { HookRegistry } from "./hook-registry";
import { wrapFetch } from "./fetch-chain";
import { isHydrationCommitted, waitForReactTree } from "./react-internals";
import { waitTimeFetch } from "./wait-time";
import { installLoadingScreen } from "./loading-screen";
import { installGameCards } from "./game-cards";
import { installSiteStyle } from "./site-style";
import { DEFAULT_IMAGE_QUALITY, installImageQuality } from "./image-quality";
import { nativeMkbGames } from "./stream-input";
import { nativeMkbPrefs } from "./mkb";


// React hydrates the whole <html>; nodes added before hydration commits are a hydration mismatch.
function hydrationCommitted() {
    return waitForReactTree(container => isHydrationCommitted(container) || undefined, 'React hydration not committed');
}

function customInputs(touchLayoutIds: string[]) {
    const upperCase = (ids: string[]) => new Set(ids.map(id => id.toUpperCase()));
    return { touch: upperCase(touchLayoutIds), mkb: upperCase(nativeMkbGames(nativeMkbPrefs())) };
}

export function registerBrowseUi(hooks: HookRegistry, appState: AppState, touchLayoutIds: string[]) {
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
        const custom = customInputs(touchLayoutIds);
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
