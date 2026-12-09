import { GlobalPref, StorageKey } from "@/enums/pref-keys";
import { showTouchLayoutToast, touchStyleFilter, TouchController } from "@/modules/touch-controller";
import { BxEventBus } from "@utils/bx-event-bus";
import { BxLogger } from "@utils/bx-logger";
import { getGlobalPref } from "@utils/pref-utils";
import type { TouchLayout } from "@utils/touch-layouts";
import type { AppState } from "./app-state";
import type { ReportHookFailure } from "./hook-registry";
import { seedDefaultOpacity, showTouchLayout, touchTitleInfo, watchCloudConnect, watchTitleDefaultLayout, type TouchGameStream } from "./touch-input";

const TAK_SETTINGS = 'takSettings';
const FULL_OPACITY = 1;

let $style: HTMLStyleElement | undefined;

function describeError(e: unknown): string {
    return e instanceof Error ? e.stack ?? String(e) : String(e);
}

function setTouchStyle(css: string) {
    $style ??= document.head.appendChild(document.createElement('style'));
    $style.textContent = css;
}

function editTitleInfo(original: XcloudTitleInfo): XcloudTitleInfo {
    const { titleInfo, takeOver } = touchTitleInfo(original, {
        mode: getGlobalPref(GlobalPref.TOUCH_CONTROLLER_MODE),
        autoOff: getGlobalPref(GlobalPref.TOUCH_CONTROLLER_AUTO_OFF),
        gamepadConnected: navigator.getGamepads().some(gamepad => gamepad?.connected),
    });

    takeOver ? TouchController.enable() : TouchController.disable();
    const filter = touchStyleFilter(takeOver, getGlobalPref(GlobalPref.TOUCH_CONTROLLER_STYLE_STANDARD), getGlobalPref(GlobalPref.TOUCH_CONTROLLER_STYLE_CUSTOM));
    setTouchStyle(filter ? `#babylon-canvas { filter: ${filter} !important; }` : '');

    const opacity = getGlobalPref(GlobalPref.TOUCH_CONTROLLER_DEFAULT_OPACITY) / 100;
    const previousSeed = window.localStorage.getItem(StorageKey.TOUCH_SEEDED_OPACITY);
    if (opacity !== FULL_OPACITY || previousSeed !== null) {
        window.localStorage.setItem(TAK_SETTINGS, seedDefaultOpacity(window.localStorage.getItem(TAK_SETTINGS), String(titleInfo.details.xboxTitleId), opacity, previousSeed === null ? null : Number(previousSeed)));
        window.localStorage.setItem(StorageKey.TOUCH_SEEDED_OPACITY, String(opacity));
    }

    BxLogger.notice('touch', takeOver ? 'all-games controller' : 'site controls', titleInfo.titleId, titleInfo.details.xboxTitleId, titleInfo.details.supportedInputTypes, 'tabs', titleInfo.details.supportedTabs?.length ?? 0);
    return titleInfo;
}

function takeOverTouch(gameStream: TouchGameStream, fail: ReportHookFailure) {
    let toasted: TouchLayout | null = null;
    watchCloudConnect(gameStream, original => {
        toasted = null;
        try {
            return editTitleInfo(original);
        } catch (e) {
            BxLogger.error('touch', 'title info edit failed, using the site title info', describeError(e));
            fail(e);
            return original;
        }
    });

    watchTitleDefaultLayout(gameStream, () => {
        BxLogger.notice('touch', 'title default layout requested', TouchController.isEnabled() ? 'replacing' : 'left to the site');
        TouchController.isEnabled() && showTouchLayout(gameStream.tak.config).then(layout => {
            BxLogger.notice('touch', 'layout', layout ? `custom ${layout.name}` : 'standard', gameStream.tak.config.titleId);
            if (layout && layout !== toasted) {
                toasted = layout;
                showTouchLayoutToast(layout);
            }
        }).catch(e => BxLogger.error('touch', 'show layout failed', describeError(e)));
    });
}

export function installTouch(appState: AppState, fail: ReportHookFailure) {
    const watched = new WeakSet<object>();
    appState.subscribe('gameStream', gameStream => {
        if (gameStream && !watched.has(gameStream)) {
            watched.add(gameStream);
            takeOverTouch(gameStream as unknown as TouchGameStream, fail);
        }
    });

    BxEventBus.Stream.on('state.stopped', () => {
        TouchController.disable();
        $style && ($style.textContent = '');
    });
}
