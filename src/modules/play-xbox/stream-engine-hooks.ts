import { BxLogger } from "@utils/bx-logger";
import { BxEventBus } from "@utils/bx-event-bus";
import { BxExposed } from "@utils/bx-exposed";
import { getGlobalPref, getStreamPref } from "@utils/pref-utils";
import { GlobalPref, StreamPref } from "@/enums/pref-keys";
import type { AppState } from "./app-state";
import type { HookRegistry, ReportHookFailure } from "./hook-registry";
import { pageKindOf, productIdOf } from "./page-kind";
import {
    capReportedDecodeTime,
    disableTouchInputMessages,
    FORTNITE_PRODUCT_ID,
    ignoreBlurPause,
    keepStreamHudShown,
    keepAliveWhenIdle,
    redirectHomeAfterStream,
    setLocalCoOp,
    suppressGamepadDisconnectedScreen,
    type KeepAliveSession,
    type MetadataStream,
    type PlaybackManager,
    type SourceManagedInputSink,
} from "./stream-engine";

type EngineSession = KeepAliveSession & {
    sourceManagedInputSink: SourceManagedInputSink | null,
    stream: MetadataStream | null,
};

type EngineGameStream = {
    playbackManager: PlaybackManager,
    inputModality: { tryShowGamepadDisconnectModal(force: boolean): void },
    navigationManager: object | undefined,
    session: EngineSession | null | undefined,
};

const VIRTUAL_GAMEPAD_ID = 'Better xCloud';

function isRemotePlayStream() {
    return pageKindOf(window.location.pathname) === 'remote-play-stream';
}

function isFortniteStream() {
    return pageKindOf(window.location.pathname) === 'stream' && productIdOf(window.location.pathname)?.toUpperCase() === FORTNITE_PRODUCT_ID;
}

function patchOnce<T extends object>(name: string, fail: ReportHookFailure, patch: (target: T) => void) {
    const patched = new WeakSet<T>();
    return (target: T | null | undefined) => {
        if (!target || patched.has(target)) {
            return;
        }

        patched.add(target);
        try {
            patch(target);
            BxLogger.notice(name, 'patched', target);
        } catch (e) {
            BxLogger.error(name, 'failed', e);
            fail(e);
        }
    };
}

function onEachGameStream(appState: AppState, name: string, fail: ReportHookFailure, patch: (gameStream: EngineGameStream) => void) {
    const patchGameStream = patchOnce(name, fail, patch);
    appState.subscribe('gameStream', gameStream => patchGameStream(gameStream as unknown as EngineGameStream | undefined));
}

function currentSession(appState: AppState) {
    return (appState.get('gameStream') as unknown as EngineGameStream | undefined)?.session;
}

function onEachStreamSession(appState: AppState, name: string, fail: ReportHookFailure, patch: (session: EngineSession) => void) {
    const patchSession = patchOnce(name, fail, patch);
    BxEventBus.Stream.on('state.playing', () => patchSession(currentSession(appState)));
}

function showStreamHud() {
    new MutationObserver(() => keepStreamHudShown(document)).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
}

function reconnectGamepadsAround(change: () => void) {
    const gamepads = window.navigator.getGamepads().filter((gamepad): gamepad is Gamepad => !!gamepad?.connected && !gamepad.id.includes(VIRTUAL_GAMEPAD_ID));
    gamepads.forEach(gamepad => window.dispatchEvent(new GamepadEvent('gamepaddisconnected', { gamepad })));
    change();
    gamepads.forEach(gamepad => window.dispatchEvent(new GamepadEvent('gamepadconnected', { gamepad })));
}

function installLocalCoOp(appState: AppState, fail: ReportHookFailure) {
    const toggle = (enabled: boolean) => {
        const sink = currentSession(appState)?.sourceManagedInputSink;
        if (!sink) {
            BxLogger.notice('local-co-op', 'no stream input sink to toggle');
            return false;
        }

        reconnectGamepadsAround(() => setLocalCoOp(sink, enabled));
        BxLogger.notice('local-co-op', enabled ? 'enabled' : 'disabled');
        return true;
    };

    BxExposed.toggleLocalCoOp = toggle;
    BxEventBus.Stream.on('state.playing', () => {
        getStreamPref(StreamPref.LOCAL_CO_OP_ENABLED) && !toggle(true) && fail('no stream input sink');
    });
}

function installFortniteConsole() {
    if (getGlobalPref(GlobalPref.GAME_FORTNITE_FORCE_CONSOLE)) {
        disableTouchInputMessages(RTCDataChannel.prototype, isFortniteStream);
    }
}

function installResolutionDropPrevention(appState: AppState, fail: ReportHookFailure) {
    if (getGlobalPref(GlobalPref.STREAM_PREVENT_RESOLUTION_DROPS)) {
        onEachStreamSession(appState, 'prevent-resolution-drops', fail, session => {
            if (!session.stream) {
                throw new Error('stream session has no stream');
            }

            capReportedDecodeTime(session.stream);
        });
    }
}

export function registerStreamEngineHooks(hooks: HookRegistry, appState: AppState) {
    hooks.register('gamepad-disconnected-screen', ['gamepad-disconnected-screen'], fail => onEachGameStream(appState, 'gamepad-disconnected-screen', fail, gameStream => suppressGamepadDisconnectedScreen(gameStream.inputModality)));
    hooks.register('no-pause-on-blur', ['no-pause-on-blur'], fail => onEachGameStream(appState, 'no-pause-on-blur', fail, gameStream => ignoreBlurPause(gameStream.playbackManager)));
    hooks.register('stream-hud', ['stream-hud'], showStreamHud);
    hooks.register('prevent-resolution-drops', [GlobalPref.STREAM_PREVENT_RESOLUTION_DROPS], fail => installResolutionDropPrevention(appState, fail));
    hooks.register('local-co-op', [StreamPref.LOCAL_CO_OP_ENABLED], fail => installLocalCoOp(appState, fail));
    hooks.register('fortnite-console', [GlobalPref.GAME_FORTNITE_FORCE_CONSOLE], installFortniteConsole);
    hooks.register('remote-play-keep-alive', ['remote-play-keep-alive'], fail => onEachStreamSession(appState, 'remote-play-keep-alive', fail, session => keepAliveWhenIdle(session, isRemotePlayStream)));
    hooks.register('remote-play-redirect', ['remote-play-redirect'], fail => onEachGameStream(appState, 'remote-play-redirect', fail, gameStream => {
        if (!gameStream.navigationManager) {
            throw new Error('game stream has no navigationManager');
        }

        redirectHomeAfterStream(gameStream.navigationManager, isRemotePlayStream);
    }));
}
