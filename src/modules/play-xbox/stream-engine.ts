const HOME_PATH = '/';
export const FORTNITE_PRODUCT_ID = 'BT5P2X999VH2';

export const STREAM_HUD_TOGGLE = 'button[data-testid=stream-quick-actions-toggle]';
const BLUR_PAUSE_REASON = 'Renderer.FocusState:FocusChanged';
const IDLE_WARNING_REASON = 'WarningForBeingIdle';
const MAX_REPORTED_DECODE_MS = 10;
const MESSAGE_CHANNEL_LABEL = 'message';
const TOUCH_INPUT_TARGET = '/streaming/characteristics/touchinputenabledchanged';
const VIRTUAL_GAMEPAD_ID = 'Better xCloud';

const EMPTY_GAMEPAD_MAPPING = {
    GamepadIndex: 0,
    A: 0, B: 0, X: 0, Y: 0,
    LeftShoulder: 0, RightShoulder: 0, LeftTrigger: 0, RightTrigger: 0,
    View: 0, Menu: 0, LeftThumb: 0, RightThumb: 0,
    DPadUp: 0, DPadDown: 0, DPadLeft: 0, DPadRight: 0,
    Nexus: 0,
    LeftThumbXAxis: 0, LeftThumbYAxis: 0, RightThumbXAxis: 0, RightThumbYAxis: 0,
    PhysicalPhysicality: 0, VirtualPhysicality: 0,
    Dirty: false, Virtual: false,
};

export type GamepadMapping = typeof EMPTY_GAMEPAD_MAPPING;

type GamepadState = {
    lastGamepadMapping: GamepadMapping,
    sources: Map<string, { mapping: GamepadMapping }>,
};

type GamepadHandlers = {
    onGamepadChanged(source: string, index: number, added: boolean): void,
    onGamepadInput(source: string, timestamp: number, mappings: GamepadMapping[], send: boolean): void,
};

export type SourceManagedInputSink = GamepadHandlers & {
    inputSink: { onGamepadChanged(index: number, added: boolean): void },
    gamepadStates: Map<number, GamepadState>,
    gamepadMappingsToSend: GamepadMapping[],
    copyGamepadMapping(from: GamepadMapping, to: GamepadMapping): void,
};

export type PlaybackManager = {
    requestPause(reason: string): void,
    requestResume(reason: string): void,
};

export type FrameMetadata = {
    frameSubmittedTimeMs: number,
    frameDecodedTimeMs: number,
    frameRenderedTimeMs: number,
    expectedDisplayTime: number,
};

export type MetadataStream = {
    metadataToSend: FrameMetadata,
    sendMetadata(): void,
};

export type KeepAliveSession = {
    onServerDisconnectMessage(message: string): void,
    sendKeepAlive(): void,
};

export function keepStreamHudShown(root: ParentNode) {
    root.querySelector(STREAM_HUD_TOGGLE)?.closest('[hidden]')?.removeAttribute('hidden');
}

export function suppressGamepadDisconnectedScreen(inputModality: { tryShowGamepadDisconnectModal(force: boolean): void }) {
    inputModality.tryShowGamepadDisconnectModal = () => {};
}

export function ignoreBlurPause(playback: PlaybackManager) {
    const requestPause = playback.requestPause;
    playback.requestPause = reason => {
        if (reason !== BLUR_PAUSE_REASON) {
            requestPause.call(playback, reason);
        }
    };
    playback.requestResume(BLUR_PAUSE_REASON);
}

export function capReportedDecodeTime(stream: MetadataStream) {
    const sendMetadata = stream.sendMetadata;
    stream.sendMetadata = function(this: MetadataStream) {
        const metadata = this.metadataToSend;
        const renderMs = metadata.frameRenderedTimeMs - metadata.frameDecodedTimeMs;
        metadata.frameDecodedTimeMs = metadata.frameSubmittedTimeMs + MAX_REPORTED_DECODE_MS;
        metadata.frameRenderedTimeMs = metadata.frameDecodedTimeMs + renderMs;
        metadata.expectedDisplayTime = metadata.frameRenderedTimeMs;
        sendMetadata.call(this);
    };
}

export function keepAliveWhenIdle(session: KeepAliveSession, shouldKeepAlive: () => boolean) {
    const onServerDisconnectMessage = session.onServerDisconnectMessage;
    session.onServerDisconnectMessage = function(this: KeepAliveSession, message: string) {
        if (shouldKeepAlive() && JSON.parse(message).reason === IDLE_WARNING_REASON) {
            this.sendKeepAlive();
            return;
        }

        onServerDisconnectMessage.call(this, message);
    };
}

export function redirectHomeAfterStream(navigationManager: object, shouldRedirectHome: () => boolean) {
    if (Object.hasOwn(navigationManager, 'postStreamRedirectUrl')) {
        return;
    }

    const redirectUrl = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigationManager), 'postStreamRedirectUrl')?.get;
    if (!redirectUrl) {
        throw new Error('navigationManager has no postStreamRedirectUrl getter');
    }

    Object.defineProperty(navigationManager, 'postStreamRedirectUrl', {
        configurable: true,
        get() {
            return redirectUrl.call(this) ?? (shouldRedirectHome() ? HOME_PATH : undefined);
        },
    });
}

function withTouchInputDisabled(data: string): string {
    if (!data.includes(TOUCH_INPUT_TARGET)) {
        return data;
    }

    const message = JSON.parse(data);
    return JSON.stringify({ ...message, content: JSON.stringify({ ...JSON.parse(message.content), touchInputEnabled: false }) });
}

export function disableTouchInputMessages(channelPrototype: Pick<RTCDataChannel, 'send'>, shouldDisable: () => boolean) {
    const send = channelPrototype.send;
    channelPrototype.send = function(this: RTCDataChannel, data: any) {
        if (this.label === MESSAGE_CHANNEL_LABEL && typeof data === 'string' && shouldDisable()) {
            data = withTouchInputDisabled(data);
        }

        send.call(this, data);
    };
}

function emptyMapping(index: number): GamepadMapping {
    return { ...EMPTY_GAMEPAD_MAPPING, GamepadIndex: index };
}

function onGamepadChangedPerPlayer(this: SourceManagedInputSink, source: string, index: number, added: boolean) {
    const key = source + index;
    let state = this.gamepadStates.get(index);
    if (added) {
        if (!state) {
            this.inputSink.onGamepadChanged(index, added);
            state = { lastGamepadMapping: emptyMapping(index), sources: new Map() };
            this.gamepadStates.set(index, state);
            this.gamepadMappingsToSend.push(emptyMapping(index));
        }

        state.sources.set(key, { mapping: emptyMapping(index) });
        return;
    }

    if (!state?.sources.has(key)) {
        return;
    }

    if (state.sources.size > 1) {
        state.sources.delete(key);
        return;
    }

    this.inputSink.onGamepadChanged(index, added);
    this.gamepadStates.delete(index);
    const position = this.gamepadMappingsToSend.findIndex(mapping => mapping.GamepadIndex === index);
    position !== -1 && this.gamepadMappingsToSend.splice(position, 1);
}

type ToastableGamepad = Gamepad & { _noToast?: boolean };
type GamepadPage = Pick<Window, 'dispatchEvent'> & { navigator: Pick<Navigator, 'getGamepads'> };

export function reconnectGamepadsAround(page: GamepadPage, change: () => void) {
    const gamepads = page.navigator.getGamepads().filter((gamepad): gamepad is ToastableGamepad => !!gamepad?.connected && !gamepad.id.includes(VIRTUAL_GAMEPAD_ID));
    const dispatch = (type: string) => gamepads.forEach(gamepad => page.dispatchEvent(Object.assign(new Event(type), { gamepad })));

    gamepads.forEach(gamepad => gamepad._noToast = true);
    dispatch('gamepaddisconnected');
    change();
    dispatch('gamepadconnected');
    gamepads.forEach(gamepad => delete gamepad._noToast);
}

const singlePlayerHandlers = new WeakMap<SourceManagedInputSink, GamepadHandlers>();

export function setLocalCoOp(sink: SourceManagedInputSink, enabled: boolean) {
    const singlePlayer = singlePlayerHandlers.get(sink) ?? { onGamepadChanged: sink.onGamepadChanged, onGamepadInput: sink.onGamepadInput };
    singlePlayerHandlers.set(sink, singlePlayer);

    if (!enabled) {
        Object.assign(sink, singlePlayer);
        return;
    }

    sink.onGamepadChanged = onGamepadChangedPerPlayer;
    sink.onGamepadInput = function(this: SourceManagedInputSink, source, timestamp, mappings, send) {
        for (const mapping of mappings) {
            const input = this.gamepadStates.get(mapping.GamepadIndex)?.sources.get(source + mapping.GamepadIndex);
            input && this.copyGamepadMapping(mapping, input.mapping);
        }

        singlePlayer.onGamepadInput.call(this, source, timestamp, [], send);
    };
}
