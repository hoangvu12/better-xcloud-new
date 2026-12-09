import { CE } from "@utils/html";
import { STATES } from "@utils/global";
import { GlobalPref } from "@/enums/pref-keys";
import { getGlobalPref } from "@/utils/pref-utils";
import { compressCss } from "@macros/build" with { type: "macro" };
import { LoadingScreenRocket } from "@/enums/pref-values";
import { WaitTimeBox } from "./wait-time-box";

export class LoadingScreen {
    private static $bgStyle: HTMLElement;
    private static waitTimeBox = new WaitTimeBox();

    static setup() {
        const titleInfo = STATES.currentStream.titleInfo;
        if (!titleInfo) {
            return;
        }

        if (!LoadingScreen.$bgStyle) {
            const $bgStyle = CE('style');
            document.documentElement.appendChild($bgStyle);
            LoadingScreen.$bgStyle = $bgStyle;
        }

        if (titleInfo.product) {
            LoadingScreen.setBackground(titleInfo.product.heroImageUrl || titleInfo.product.titledHeroImageUrl || titleInfo.product.tileImageUrl);
        }

        if (getGlobalPref(GlobalPref.LOADING_SCREEN_ROCKET) === LoadingScreenRocket.HIDE) {
            LoadingScreen.hideRocket();
        }
    }

    private static hideRocket() {
        let $bgStyle = LoadingScreen.$bgStyle;

        $bgStyle.textContent! += compressCss(`
#game-stream div[class*=RocketAnimation-module__container] > svg {
    display: none;
}

#game-stream video[class*=RocketAnimationVideo-module__video] {
    display: none;
}
`);
    }

    private static setBackground(imageUrl: string) {
        // Setup style tag
        let $bgStyle = LoadingScreen.$bgStyle;

        // Limit max width to reduce image size
        imageUrl = imageUrl + '?w=1920';

        const imageQuality = getGlobalPref(GlobalPref.UI_IMAGE_QUALITY);
        if (imageQuality !== 90) {
            imageUrl += '&q=' + imageQuality;
        }

        $bgStyle.textContent! += compressCss(`
#game-stream {
    background-color: transparent !important;
    background-position: center center !important;
    background-repeat: no-repeat !important;
    background-size: cover !important;
}

#game-stream rect[width="800"] {
    transition: opacity 0.3s ease-in-out !important;
}
`) + `#game-stream {background-image: linear-gradient(#00000033, #000000e6), url(${imageUrl}) !important;}`;

        const bg = new Image();
        bg.onload = e => {
            $bgStyle.textContent += compressCss(`
#game-stream rect[width="800"] {
    opacity: 0 !important;
}
`);
        };
        bg.src = imageUrl;
    }

    static setupWaitTime(waitTime: number) {
        // Hide rocket when queing
        if (getGlobalPref(GlobalPref.LOADING_SCREEN_ROCKET) === LoadingScreenRocket.HIDE_QUEUE) {
            LoadingScreen.hideRocket();
        }

        const endDate = new Date();
        const timeZoneOffsetSeconds = endDate.getTimezoneOffset() * 60;
        endDate.setSeconds(endDate.getSeconds() + waitTime - timeZoneOffsetSeconds);

        let endDateStr = endDate.toISOString().slice(0, 19);
        endDateStr = endDateStr.substring(0, 10) + ' ' + endDateStr.substring(11, 19);
        LoadingScreen.waitTimeBox.show(waitTime, endDateStr);
    }

    static hide() {
        LoadingScreen.waitTimeBox.hide();

        if (getGlobalPref(GlobalPref.LOADING_SCREEN_GAME_ART) && LoadingScreen.$bgStyle) {
            const $rocketBg = document.querySelector('#game-stream rect[width="800"]');
            $rocketBg && $rocketBg.addEventListener('transitionend', e => {
                LoadingScreen.$bgStyle.textContent += compressCss(`
#game-stream {
    background: #000 !important;
}
`);
            });

            LoadingScreen.$bgStyle.textContent += compressCss(`
#game-stream rect[width="800"] {
    opacity: 1 !important;
}
`);
        }

        setTimeout(LoadingScreen.reset, 2000);
    }

    static reset() {
        LoadingScreen.$bgStyle && (LoadingScreen.$bgStyle.textContent = '');

        LoadingScreen.waitTimeBox.hide();
    }
}
