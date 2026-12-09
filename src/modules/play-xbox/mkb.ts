import { EmulatedMkbHandler } from "@/modules/mkb/mkb-handler";
import { KeyboardShortcutHandler } from "@/modules/mkb/keyboard-shortcut-handler";
import { MouseCursorHider } from "@/modules/mkb/mouse-cursor-hider";
import { GlobalPref } from "@/enums/pref-keys";
import { BxEvent } from "@utils/bx-event";
import { BxEventBus } from "@utils/bx-event-bus";
import { BxLogger } from "@utils/bx-logger";
import { getGlobalPref } from "@utils/pref-utils";
import { StreamSettings } from "@utils/stream-settings";
import type { AppState, StreamSession } from "./app-state";
import { applyNativeMkbMode, watchInputFocus, type NativeMkbPrefs } from "./stream-input";

export function nativeMkbPrefs(): NativeMkbPrefs {
    return { mode: getGlobalPref(GlobalPref.NATIVE_MKB_MODE), forcedGames: getGlobalPref(GlobalPref.NATIVE_MKB_FORCED_GAMES) };
}

function setInputFocus(focused: boolean) {
    StreamSettings.settings.xCloudPollingMode = focused ? 'none' : 'all';
    BxEvent.dispatch(window, BxEvent.XCLOUD_POLLING_MODE_CHANGED);
}

async function startInput(session: StreamSession | undefined) {
    await StreamSettings.refreshAllSettings();
    KeyboardShortcutHandler.getInstance().start();

    const cursorHider = MouseCursorHider.getInstance();
    cursorHider?.start();
    cursorHider?.hide();

    if (session?.configuration.inputConfiguration.enableMouseInput) {
        BxLogger.notice('mkb', 'native');
        return;
    }

    const emulated = EmulatedMkbHandler.getInstance();
    emulated?.init();
    BxLogger.notice('mkb', emulated ? 'emulated' : 'off');
}

function stopInput() {
    KeyboardShortcutHandler.getInstance().stop();
    EmulatedMkbHandler.getInstance()?.destroy();
    MouseCursorHider.getInstance()?.stop();
}

export function installMkb(appState: AppState) {
    const prefs = nativeMkbPrefs();
    appState.subscribe('titleInfo', titleInfo => {
        if (titleInfo) {
            applyNativeMkbMode(titleInfo, prefs);
            BxLogger.notice('mkb', 'title inputs', titleInfo.details.productId, titleInfo.details.supportedInputTypes);
        }
    });

    appState.subscribe('streamSession', session => session && watchInputFocus(session, setInputFocus));

    BxEventBus.Stream.on('state.playing', () => {
        startInput(appState.get('streamSession')).catch(e => BxLogger.error('mkb', 'start failed', e));
    });
    BxEventBus.Stream.on('state.stopped', stopInput);
    BxEventBus.Stream.on('mkb.setting.updated', () => EmulatedMkbHandler.getInstance()?.refreshPresetData());
}
