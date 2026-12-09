import { BxLogger } from "@utils/bx-logger";
import { LocalDb } from "@utils/local-db/local-db";
import { importHandoff, readHandoff, type Handoff } from "@utils/settings-handoff";
import { HookRegistry } from "./hook-registry";
import { pageKindOf } from "./page-kind";
import { recordingFetch, type Exchange, type Recording } from "./recorder";
import { regionFetch } from "./region";
import { remotePlayFetch } from "./remote-play";
import { rewriteSsrTerritory, rewriteStoredTerritory, syncTerritory, type TerritorySync } from "./territory";
import { getGlobalPref, getStreamPref } from "@utils/pref-utils";
import { STATES } from "@utils/global";
import { BypassServerIps } from "@/enums/bypass-servers";
import { injectSettingsEntry } from "./settings-entry";
import { BxExposed } from "@utils/bx-exposed";
import { GhPagesUtils } from "@utils/gh-pages";
import { GlobalPref, StreamPref } from "@/enums/pref-keys";
import { TouchController } from "@modules/touch-controller";
import { streamRequestFetch, type StreamRequestSettings } from "./stream-requests";
import { SettingsDialog } from "@/modules/ui/dialog/settings-dialog";
import { CodecProfile, NativeMkbMode } from "@/enums/pref-values";
import { GamePassCloudGallery } from "@/enums/game-pass-gallery";
import { blockingFetch, blockingSendBeacon, blockList, blockXhr } from "./request-blocking";
import { siglFetch } from "./catalog-lists";
import { wrapFetch } from "./fetch-chain";
import { BxEventBus } from "@utils/bx-event-bus";
import { AppState, type AppObjects, type DataRouter, type RuntimeEnvironment } from "./app-state";
import { findRuntimeEnvironment } from "./react-internals";
import { watchStreamVideo } from "./stream-video";
import { skipSplashVideo, takeOverStreamVideo, sdpRewritePrefs, patchRtcDataChannels } from "@utils/monkey-patches";
import { rewriteLocalDescriptions } from "@utils/sdp";
import { StreamStats } from "@/modules/stream/stream-stats";
import { StreamStatsCollector } from "@utils/stream-stats-collector";
import { boostStreamAudio, gestureTriggers, type BoostedAudio } from "./stream-audio";
import { watchStreamHud } from "./stream-hud";
import { updateVideoPlayer } from "@/modules/stream/stream-settings-utils";
import { ScreenshotManager } from "@utils/screenshot-manager";
import { WebGPUPlayer } from "@/modules/player/webgpu/webgpu-player";
import { BxEvent } from "@utils/bx-event";
import { StreamSettings } from "@utils/stream-settings";
import { ControllerShortcut } from "@/modules/controller-shortcut";
import { DeviceVibrationManager } from "@/modules/device-vibration-manager";
import { showGamepadToast } from "@utils/gamepad";
import { filterGamepads, scaleHaptics } from "./gamepads";
import { installMkb } from "./mkb";
import { registerBrowseUi } from "./browse-ui";
import { installStreamUi } from "./stream-ui";
import { installGuide } from "./guide";
import { skipPostStreamFeedback } from "./feedback-dialog";
import { registerStreamEngineHooks } from "./stream-engine-hooks";
import { installTouch } from "./touch";

const TIMEOUT_AFTER_LOAD_MS = 10_000;
const HYDRATION_POLL_MS = 100;
const SPLASH_VIDEO_PATH = '/assets/XboxSplashScreen-';
const STREAM_VIDEO_PREFS = [
    StreamPref.VIDEO_PLAYER_TYPE,
    StreamPref.VIDEO_POWER_PREFERENCE,
    StreamPref.VIDEO_PROCESSING,
    StreamPref.VIDEO_PROCESSING_MODE,
    StreamPref.VIDEO_SHARPNESS,
    StreamPref.VIDEO_SATURATION,
    StreamPref.VIDEO_CONTRAST,
    StreamPref.VIDEO_BRIGHTNESS,
    StreamPref.VIDEO_RATIO,
    StreamPref.VIDEO_POSITION,
    StreamPref.VIDEO_MAX_FPS,
    GlobalPref.SCREENSHOT_APPLY_FILTERS,
];
const STREAM_STATS_PREFS = [
    StreamPref.STATS_ITEMS,
    StreamPref.STATS_SHOW_WHEN_PLAYING,
    StreamPref.STATS_QUICK_GLANCE_ENABLED,
    StreamPref.STATS_POSITION,
    StreamPref.STATS_TEXT_SIZE,
    StreamPref.STATS_OPACITY_ALL,
    StreamPref.STATS_OPACITY_BACKGROUND,
    StreamPref.STATS_CONDITIONAL_FORMATTING,
];
const APP_OBJECTS: Array<keyof AppObjects> = ['router', 'queryClient', 'settings', 'routers', 'dialogs', 'gameStream', 'streamSession', 'inputChannel', 'peerConnection', 'xboxTitleId', 'titleInfo'];

function rejectAfterLoad(reject: (reason: Error) => void, message: string) {
    window.addEventListener('load', () => {
        window.setTimeout(() => reject(new Error(`${message} ${TIMEOUT_AFTER_LOAD_MS} ms after load`)), TIMEOUT_AFTER_LOAD_MS);
    }, { once: true });
}

function domContentLoaded(): Promise<void> {
    if (document.readyState !== 'loading') {
        return Promise.resolve();
    }

    return new Promise(resolve => document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }));
}

function readMeta(name: string): string {
    const content = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content;
    if (!content) {
        throw new Error(`meta ${name} not found`);
    }

    return content;
}

async function readSiteVersion() {
    await domContentLoaded();
    BxLogger.notice('site', 'version', readMeta('web-app-version'), 'commit', readMeta('web-app-commit'));
}

function captureDataRouter(): Promise<DataRouter> {
    const KEY = '__reactRouterDataRouter';
    const existing = (window as any)[KEY];
    if (existing) {
        return Promise.resolve(existing);
    }

    return new Promise((resolve, reject) => {
        Object.defineProperty(window, KEY, {
            configurable: true,
            set(router: DataRouter) {
                Object.defineProperty(window, KEY, { value: router, writable: true, configurable: true, enumerable: true });
                resolve(router);
            },
        });

        rejectAfterLoad(reject, `window.${KEY} not set`);
    });
}

function hydratedRuntimeEnvironment(): Promise<RuntimeEnvironment> {
    return new Promise((resolve, reject) => {
        const poll = window.setInterval(() => {
            const environment = findRuntimeEnvironment(document.documentElement);
            if (environment) {
                window.clearInterval(poll);
                resolve(environment);
            }
        }, HYDRATION_POLL_MS);

        rejectAfterLoad(error => {
            window.clearInterval(poll);
            reject(error);
        }, 'runtime environment not found in the React tree');
    });
}

function trackPageKind(router: DataRouter) {
    let lastPathname: string | null = null;
    const onState = ({ location: { pathname } }: DataRouter['state']) => {
        if (pathname !== lastPathname) {
            lastPathname = pathname;
            BxLogger.notice('page', pageKindOf(pathname) ?? 'other', pathname);
        }
    };

    onState(router.state);
    router.subscribe(onState);
}

async function attachRouter(appState: AppState) {
    const router = await captureDataRouter();
    appState.attach({ router });
    trackPageKind(router);
}

async function attachRuntimeEnvironment(appState: AppState) {
    appState.attach({ environment: await hydratedRuntimeEnvironment() });
}

function exposeAppState(appState: AppState) {
    window.BX_EXPOSED.appState = appState;
    for (const name of APP_OBJECTS) {
        appState.subscribe(name, (value, previous) => {
            BxLogger.notice('app-state', name, value === undefined ? 'gone' : previous === undefined ? 'resolved' : 'changed', value);
        });
    }

    appState.subscribe('inputChannel', inputChannel => window.BX_EXPOSED.inputChannel = inputChannel);
    appState.subscribe('streamSession', streamSession => window.BX_EXPOSED.streamSession = streamSession);
    appState.subscribe('dialogs', dialogs => window.BX_EXPOSED.dialogRoutes = dialogs && { closeAll: () => dialogs.mutations.closeAll.execute() });
    appState.subscribe('titleInfo', titleInfo => STATES.currentStream.titleInfo = titleInfo);
    appState.subscribe('peerConnection', peerConnection => STATES.currentStream.peerConnection = peerConnection);
    appState.subscribe('xboxTitleId', xboxTitleId => {
        STATES.currentStream.xboxTitleId = xboxTitleId;
        BxEventBus.Stream.emit('xboxTitleId.changed', { id: xboxTitleId ?? -1 });
    });
}

function installRecorder() {
    const exchanges: Exchange[] = [];
    wrapFetch(window, inner => recordingFetch(inner, exchange => {
        exchanges.push(exchange);
        BxLogger.notice('recorder', 'captured', exchange.endpoint, exchange.status);
    }));

    const json = () => JSON.stringify({
        site: { version: readMeta('web-app-version'), commit: readMeta('web-app-commit') },
        exchanges,
    } satisfies Recording, null, 2);

    (window as any).BxRecordings = {
        json,
        download() {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob([json()], { type: 'application/json' }));
            link.download = `bxc-recordings-${readMeta('web-app-version')}-${Date.now()}.json`;
            link.click();
        },
    };
}

function reportTerritory(territory: TerritorySync, bypass: string) {
    if (territory === 'stuck') {
        throw new Error(`territory cookie ${bypass.toUpperCase()} was not kept by the browser`);
    }

    BxLogger.notice('territory', bypass === 'off' ? 'bypass off' : bypass.toUpperCase());
}

function rewriteIpTerritory(bypass: string) {
    if (bypass === 'off') {
        return;
    }

    rewriteStoredTerritory(window.localStorage, bypass.toUpperCase());
    return rewriteSsrTerritory(document, bypass.toUpperCase());
}

function installRegionFetch(bypass: string) {
    const bypassIp = BypassServerIps[bypass as keyof typeof BypassServerIps] ?? null;
    const preferredRegion = getGlobalPref(GlobalPref.SERVER_REGION);
    BxLogger.notice('region', 'bypass', bypassIp ?? 'off', 'preferred', preferredRegion);

    wrapFetch(window, inner => regionFetch(inner, { bypassIp, preferredRegion, ipTerritory: bypassIp && bypass.toUpperCase() }, regions => {
        STATES.serverRegions = regions;
        BxLogger.notice('region', 'servers', Object.keys(regions).join(', '), 'stream region', preferredRegion in regions ? preferredRegion : 'server default');
    }));
}

function nativeMkbOverride(): boolean | null {
    const mode = getGlobalPref(GlobalPref.NATIVE_MKB_MODE);
    if (mode !== NativeMkbMode.DEFAULT) {
        return mode === NativeMkbMode.ON;
    }

    const productId = STATES.currentStream.titleInfo?.details.productId;
    return productId && getGlobalPref(GlobalPref.NATIVE_MKB_FORCED_GAMES).includes(productId) ? true : null;
}

function streamRequestSettings(): StreamRequestSettings {
    return {
        resolution: getGlobalPref(GlobalPref.STREAM_RESOLUTION),
        locale: getGlobalPref(GlobalPref.STREAM_PREFERRED_LOCALE),
        preferIpv6: getGlobalPref(GlobalPref.SERVER_PREFER_IPV6),
        pollGamepadsIntervalMs: getStreamPref(StreamPref.CONTROLLER_POLLING_RATE),
        nativeMkb: nativeMkbOverride(),
        touch: TouchController.isEnabled(),
        mic: getGlobalPref(GlobalPref.AUDIO_MIC_ON_PLAYING),
        localCoOp: getStreamPref(StreamPref.LOCAL_CO_OP_ENABLED),
    };
}

function installStreamRequests() {
    wrapFetch(window, inner => streamRequestFetch(inner, streamRequestSettings, (endpoint, rewritten) => BxLogger.notice('stream-requests', endpoint, rewritten)));
}

function installRequestBlocking() {
    const blockOf = blockList({ tracking: getGlobalPref(GlobalPref.BLOCK_TRACKING), features: getGlobalPref(GlobalPref.BLOCK_FEATURES) });
    wrapFetch(window, inner => blockingFetch(inner, blockOf, url => BxLogger.notice('block', 'fetch', url)));
    blockXhr(XMLHttpRequest.prototype, blockOf, url => BxLogger.notice('block', 'xhr', url));
    navigator.sendBeacon = blockingSendBeacon(navigator.sendBeacon.bind(navigator), blockOf, url => BxLogger.notice('block', 'beacon', url));
}

function installFeedbackSkip(appState: AppState) {
    if (!getGlobalPref(GlobalPref.UI_DISABLE_FEEDBACK_DIALOG)) {
        return;
    }

    appState.subscribe('dialogs', dialogs => dialogs && skipPostStreamFeedback(dialogs, request => BxLogger.notice('feedback-dialog', 'skipped', request.key)));
}

function installSplashSkip() {
    if (!getGlobalPref(GlobalPref.UI_SKIP_SPLASH_VIDEO)) {
        return;
    }

    const nativePlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function() {
        if (!this.src.includes(SPLASH_VIDEO_PATH)) {
            return nativePlay.apply(this);
        }

        BxLogger.notice('splash-video', 'skipped', this.src);
        return skipSplashVideo(this);
    };
}

function installStreamVideo() {
    WebGPUPlayer.prepare();

    BxEventBus.Stream.on('state.playing', ({ $video }) => {
        STATES.isPlaying = true;
        ScreenshotManager.getInstance().updateCanvasSize($video!.videoWidth, $video!.videoHeight);
        updateVideoPlayer();
    });

    BxEventBus.Stream.on('state.stopped', () => {
        STATES.currentStream.streamPlayerManager?.destroy();
        STATES.currentStream.streamPlayerManager = null;
        STATES.isPlaying = false;
    });

    window.addEventListener(BxEvent.CAPTURE_SCREENSHOT, () => ScreenshotManager.getInstance().takeScreenshot());

    watchStreamVideo(HTMLMediaElement.prototype, {
        playing($video) {
            BxLogger.notice('stream-video', 'playing', `${$video.videoWidth}x${$video.videoHeight}`, 'renderer', getStreamPref(StreamPref.VIDEO_PLAYER_TYPE), $video);
            STATES.currentStream.titleSlug = STATES.currentStream.titleInfo?.titleId.toLowerCase() ?? 'remote-play';
            takeOverStreamVideo($video);
        },
        stopped() {
            BxLogger.notice('stream-video', 'stopped');
            BxEventBus.Stream.emit('state.stopped', {});
        },
    });
}

function installSdpRewrite() {
    const sdpRewrite = sdpRewritePrefs();
    BxLogger.notice('sdp', 'codec', sdpRewrite.codec, 'max video bitrate', sdpRewrite.maxVideoBitrateKbps ? `${sdpRewrite.maxVideoBitrateKbps} kbps` : 'unlimited');
    if (sdpRewrite.codec !== CodecProfile.DEFAULT || sdpRewrite.maxVideoBitrateKbps) {
        rewriteLocalDescriptions(RTCPeerConnection.prototype, sdpRewrite);
    }
}

function installStreamStats(appState: AppState) {
    BxEventBus.Stream.on('state.playing', appState.refresh);
    StreamStatsCollector.setupEvents();
    StreamStats.setupEvents();

    let unwatchHud = () => {};
    BxEventBus.Stream.on('state.playing', () => {
        BxLogger.notice('stream-stats', 'peer connection', STATES.currentStream.peerConnection ? 'found' : 'missing');
        unwatchHud = watchStreamHud(document.body, expanded => BxEventBus.Stream.emit('ui.streamHud.rendered', { expanded }));
    });

    BxEventBus.Stream.on('state.stopped', () => {
        unwatchHud();
        StreamStats.getInstance().destroy();
    });
}

function installVolumeBooster(appState: AppState) {
    if (!getGlobalPref(GlobalPref.AUDIO_VOLUME_CONTROL_ENABLED)) {
        return;
    }

    let boosted: BoostedAudio | null = null;
    BxEventBus.Stream.on('state.playing', ({ $video }) => {
        const volume = getStreamPref(StreamPref.AUDIO_VOLUME);
        const siteAudioContext = appState.get('gameStream')?.session?.audioContext;
        const resumeTriggers = gestureTriggers(window);
        siteAudioContext && resumeTriggers.push([siteAudioContext, 'statechange']);
        boosted = boostStreamAudio($video!.parentElement!, volume, resumeTriggers);
        BxLogger.notice('volume', boosted ? `${volume}%` : 'stream audio not found', 'audio context', boosted?.audioContext.state, 'site audio context', siteAudioContext?.state ?? 'not found');
        boosted?.audioContext.addEventListener('statechange', e => BxLogger.notice('volume', 'audio context', (e.target as AudioContext).state));
        STATES.currentStream.audioContext = boosted?.audioContext ?? null;
        STATES.currentStream.audioGainNode = boosted?.gainNode ?? null;
    });

    BxEventBus.Stream.on('state.stopped', () => {
        boosted?.stop();
        boosted = null;
        STATES.currentStream.audioContext = null;
        STATES.currentStream.audioGainNode = null;
    });
}

async function refreshControllerSettings() {
    await StreamSettings.refreshControllerSettings();
    BxLogger.notice('controllers', StreamSettings.settings.controllers, 'device vibration', StreamSettings.settings.deviceVibrationIntensity);
}

function installControllerSettings() {
    window.BX_STREAM_SETTINGS = StreamSettings.settings;
    const refresh = () => refreshControllerSettings().catch(e => BxLogger.error('controllers', 'refresh failed', e));
    window.addEventListener('gamepadconnected', refresh);
    window.addEventListener('gamepaddisconnected', refresh);
    BxEventBus.Stream.on('state.playing', refresh);
    return refreshControllerSettings();
}

function installGamepadFilter() {
    navigator.getGamepads = filterGamepads(navigator.getGamepads.bind(navigator), {
        isPlaying: () => STATES.isPlaying,
        controllerOf: id => StreamSettings.settings.controllers[id],
        handleShortcut: ControllerShortcut.handle,
        resetShortcut: ControllerShortcut.reset,
        now: () => performance.now(),
    });
}

function installHaptics() {
    scaleHaptics(GamepadHapticActuator.prototype, actuator => {
        const gamepad = navigator.getGamepads().find(gamepad => gamepad?.vibrationActuator === actuator);
        return (gamepad && StreamSettings.settings.controllers[gamepad.id]?.customization?.vibrationIntensity) ?? 1;
    });
}

function installDeviceVibration() {
    patchRtcDataChannels();
    DeviceVibrationManager.getInstance();
}

function installControllerToasts() {
    if (getGlobalPref(GlobalPref.UI_CONTROLLER_SHOW_STATUS)) {
        window.addEventListener('gamepadconnected', e => showGamepadToast(e.gamepad));
        window.addEventListener('gamepaddisconnected', e => showGamepadToast(e.gamepad));
    }
}

function installCatalogLists(touchLayoutIds: Promise<string[]>) {
    const forcedNativeMkb = getGlobalPref(GlobalPref.NATIVE_MKB_MODE) === NativeMkbMode.OFF ? [] : getGlobalPref(GlobalPref.NATIVE_MKB_FORCED_GAMES);
    wrapFetch(window, inner => siglFetch(inner, {
        [GamePassCloudGallery.TOUCH]: touchLayoutIds,
        [GamePassCloudGallery.CLOUD_MOUSE_AND_KEYBOARD]: Promise.resolve(forcedNativeMkb),
    }));
}

function installRemotePlay() {
    wrapFetch(window, inner => remotePlayFetch(inner, () => ({
        resolution: getGlobalPref(GlobalPref.REMOTE_PLAY_STREAM_RESOLUTION),
        preferIpv6: getGlobalPref(GlobalPref.REMOTE_PLAY_PREFER_IPV6),
    }), (endpoint, rewritten) => BxLogger.notice('remote-play', endpoint, rewritten)));
}

async function receiveHandoff(handoff: Handoff) {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    const result = await importHandoff(handoff, window.localStorage, await LocalDb.getInstance().open());
    BxLogger.notice('handoff', result);
    if (result === 'imported') {
        window.location.reload();
    }
}

export function startPlayXbox() {
    const bypass = getGlobalPref(GlobalPref.SERVER_BYPASS_RESTRICTION);
    const territory = syncTerritory(document, window.localStorage, window.sessionStorage, bypass);
    if (territory === 'reload') {
        BxLogger.notice('territory', 'reloading for', bypass);
        window.stop();
        window.location.reload();
        return;
    }

    const handoff = readHandoff(window.location.href);
    if (handoff) {
        receiveHandoff(handoff).catch(e => BxLogger.error('handoff', 'failed', e));
    }

    window.BX_EXPOSED = BxExposed;
    const appState = new AppState();
    exposeAppState(appState);

    const hooks = new HookRegistry(status => {
        BxLogger.error('hook', 'failed', status.name, status.reason);
        SettingsDialog.showUnavailable();
    });
    hooks.register('site-version', ['site-version'], readSiteVersion);
    hooks.register('router', ['page-kind'], () => attachRouter(appState));
    hooks.register('app-state', ['app-state'], () => attachRuntimeEnvironment(appState));
    hooks.register('recorder', ['debug-export'], installRecorder);
    hooks.register('territory', [GlobalPref.SERVER_BYPASS_RESTRICTION], () => reportTerritory(territory, bypass));
    hooks.register('ip-territory', [GlobalPref.SERVER_BYPASS_RESTRICTION], () => rewriteIpTerritory(bypass));
    hooks.register('region', [GlobalPref.SERVER_REGION, GlobalPref.SERVER_BYPASS_RESTRICTION], () => installRegionFetch(bypass));
    hooks.register('stream-requests', [GlobalPref.STREAM_RESOLUTION, GlobalPref.STREAM_PREFERRED_LOCALE, GlobalPref.SERVER_PREFER_IPV6, GlobalPref.AUDIO_MIC_ON_PLAYING, GlobalPref.NATIVE_MKB_MODE, StreamPref.CONTROLLER_POLLING_RATE, StreamPref.LOCAL_CO_OP_ENABLED], installStreamRequests);
    hooks.register('request-blocking', [GlobalPref.BLOCK_TRACKING, GlobalPref.BLOCK_FEATURES], installRequestBlocking);
    const touchLayoutIds = Promise.resolve(GhPagesUtils.getTouchControlCustomList());
    hooks.register('catalog-lists', [GlobalPref.NATIVE_MKB_FORCED_GAMES], () => installCatalogLists(touchLayoutIds));
    hooks.register('remote-play', [GlobalPref.REMOTE_PLAY_STREAM_RESOLUTION, GlobalPref.REMOTE_PLAY_PREFER_IPV6], installRemotePlay);
    hooks.register('touch-layout-list', [GlobalPref.TOUCH_CONTROLLER_MODE], async () => { await touchLayoutIds; });
    registerBrowseUi(hooks, appState, touchLayoutIds);
    hooks.register('touch', [GlobalPref.TOUCH_CONTROLLER_MODE, GlobalPref.TOUCH_CONTROLLER_AUTO_OFF, GlobalPref.TOUCH_CONTROLLER_DEFAULT_OPACITY, GlobalPref.TOUCH_CONTROLLER_STYLE_STANDARD, GlobalPref.TOUCH_CONTROLLER_STYLE_CUSTOM], fail => installTouch(appState, fail));
    hooks.register('settings-entry', ['settings-entry'], injectSettingsEntry);
    hooks.register('stream-video', STREAM_VIDEO_PREFS, installStreamVideo);
    hooks.register('splash-video', [GlobalPref.UI_SKIP_SPLASH_VIDEO], installSplashSkip);
    hooks.register('sdp-rewrite', [GlobalPref.STREAM_CODEC_PROFILE, GlobalPref.STREAM_MAX_VIDEO_BITRATE], installSdpRewrite);
    hooks.register('stream-stats', STREAM_STATS_PREFS, () => installStreamStats(appState));
    hooks.register('volume-booster', [GlobalPref.AUDIO_VOLUME_CONTROL_ENABLED, StreamPref.AUDIO_VOLUME], () => installVolumeBooster(appState));
    hooks.register('controller-settings', [StreamPref.CONTROLLER_SETTINGS, StreamPref.DEVICE_VIBRATION_MODE, StreamPref.DEVICE_VIBRATION_INTENSITY], installControllerSettings);
    hooks.register('gamepads', [StreamPref.CONTROLLER_SETTINGS], installGamepadFilter);
    hooks.register('haptics', [StreamPref.CONTROLLER_SETTINGS], installHaptics);
    hooks.register('device-vibration', [StreamPref.DEVICE_VIBRATION_MODE, StreamPref.DEVICE_VIBRATION_INTENSITY], installDeviceVibration);
    hooks.register('controller-toasts', [GlobalPref.UI_CONTROLLER_SHOW_STATUS], installControllerToasts);
    hooks.register('mkb', [GlobalPref.MKB_ENABLED, GlobalPref.MKB_HIDE_IDLE_CURSOR, GlobalPref.NATIVE_MKB_MODE, GlobalPref.NATIVE_MKB_FORCED_GAMES, StreamPref.MKB_P1_MAPPING_PRESET_ID, StreamPref.MKB_P1_SLOT, StreamPref.KEYBOARD_SHORTCUTS_IN_GAME_PRESET_ID], () => installMkb(appState));
    hooks.register('stream-ui', [GlobalPref.UI_SIMPLIFY_STREAM_MENU, GlobalPref.GAME_BAR_POSITION], () => installStreamUi(appState));
    hooks.register('guide', ['guide'], () => installGuide(appState));
    hooks.register('feedback-dialog', [GlobalPref.UI_DISABLE_FEEDBACK_DIALOG], () => installFeedbackSkip(appState));
    hooks.register('gh-pages', [GlobalPref.SCRIPT_LOCALE], GhPagesUtils.fetchLatestCommit);
    registerStreamEngineHooks(hooks, appState);
    SettingsDialog.unavailableReason = pref => hooks.unavailableReason(pref);

    hooks.attachAll().then(statuses => {
        for (const status of statuses) {
            status.state === 'attached' && BxLogger.notice('hook', 'attached', status.name);
        }
    });
}
