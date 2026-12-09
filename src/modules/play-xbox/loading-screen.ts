import { CE } from "@utils/html";
import { t } from "@utils/translation";
import { getPreferredServerRegion } from "@utils/region";
import { BxLogger } from "@utils/bx-logger";
import { getGlobalPref } from "@utils/pref-utils";
import { GlobalPref } from "@/enums/pref-keys";
import { BxEventBus } from "@utils/bx-event-bus";
import type { AppState } from "./app-state";
import { gameArtUrl, productInfoIndex } from "./product-info";

const PROVISIONING_SCREEN = '[data-testid=provisioning-screen-container]';

function secondsToString(seconds: number) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return (m > 0 ? `${m}m` : '') + `${s}s`.padStart(3, '0');
}

function gameArtCss(url: string) {
    return `${PROVISIONING_SCREEN}{background:linear-gradient(#00000033,#000000e6),url(${JSON.stringify(url)}) center/cover no-repeat !important;}`;
}

class WaitTimeBox {
    #$box: HTMLElement | null = null;
    #$estimated = CE('span');
    #$countdown = CE('span');
    #interval: number | null = null;
    #originalTitle: string | null = null;

    show(seconds: number) {
        this.#stopCountdown();
        this.#originalTitle ??= document.title;
        if (!this.#$box) {
            this.#$box = CE('div', { class: 'bx-wait-time-box' },
                CE('label', false, t('server')),
                CE('span', false, getPreferredServerRegion() ?? ''),
                CE('label', false, t('wait-time-estimated')),
                this.#$estimated,
                CE('label', false, t('wait-time-countdown')),
                this.#$countdown,
            );
            document.documentElement.appendChild(this.#$box);
        }

        this.#$box.classList.remove('bx-gone');
        this.#$estimated.textContent = `${new Date(Date.now() + seconds * 1000).toLocaleString()} (${secondsToString(seconds)})`;

        let secondsLeft = seconds;
        const render = () => {
            this.#$countdown.textContent = secondsToString(secondsLeft);
            document.title = `[${this.#$countdown.textContent}] ${this.#originalTitle}`;
        };

        render();
        this.#interval = window.setInterval(() => {
            secondsLeft--;
            render();
            secondsLeft <= 0 && this.#stopCountdown();
        }, 1000);
    }

    hide() {
        this.#stopCountdown();
        this.#$box?.classList.add('bx-gone');
        if (this.#originalTitle !== null) {
            document.title = this.#originalTitle;
            this.#originalTitle = null;
        }
    }

    #stopCountdown() {
        this.#interval !== null && window.clearInterval(this.#interval);
        this.#interval = null;
    }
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
            getGlobalPref(GlobalPref.LOADING_SCREEN_SHOW_WAIT_TIME) && seconds > 0 && waitTimeBox.show(seconds);
        },
    };
}
