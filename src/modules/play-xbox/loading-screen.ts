import { CE } from "@utils/html";
import { BxLogger } from "@utils/bx-logger";
import { getGlobalPref } from "@utils/pref-utils";
import { GlobalPref } from "@/enums/pref-keys";
import { BxEventBus } from "@utils/bx-event-bus";
import type { AppState } from "./app-state";
import { gameArtUrl, productInfoIndex } from "./product-info";
import { WaitTimeBox } from "@/modules/wait-time-box";

const PROVISIONING_SCREEN = '[data-testid=provisioning-screen-container]';

function gameArtCss(url: string) {
    return `${PROVISIONING_SCREEN}{background:linear-gradient(#00000033,#000000e6),url(${JSON.stringify(url)}) center/cover no-repeat !important;}`;
}

export function installLoadingScreen(appState: AppState) {
    const waitTimeBox = new WaitTimeBox();
    const $gameArt = CE('style');
    document.documentElement.appendChild($gameArt);

    appState.subscribe('titleInfo', titleInfo => {
        if (!titleInfo) {
            $gameArt.textContent = '';
            waitTimeBox.hide();
            return;
        }

        if (!getGlobalPref(GlobalPref.LOADING_SCREEN_GAME_ART)) {
            return;
        }

        const queryClient = appState.get('queryClient');
        const product = queryClient && productInfoIndex(queryClient).get(titleInfo.details.productId.toUpperCase());
        const url = product && gameArtUrl(product, getGlobalPref(GlobalPref.UI_IMAGE_QUALITY));
        $gameArt.textContent = url ? gameArtCss(url) : '';
        BxLogger.notice('loading-screen', 'game art', titleInfo.details.productId, url ?? 'not in the catalog cache');
    });

    BxEventBus.Stream.on('state.playing', () => waitTimeBox.hide());

    return {
        showWaitTime(waitTime: XcloudWaitTimeInfo) {
            const seconds = waitTime.estimatedTotalWaitTimeInSeconds ?? 0;
            BxLogger.notice('loading-screen', 'wait time', seconds);
            getGlobalPref(GlobalPref.LOADING_SCREEN_SHOW_WAIT_TIME) && seconds > 0 && waitTimeBox.show(seconds, new Date(Date.now() + seconds * 1000).toLocaleString());
        },
    };
}
