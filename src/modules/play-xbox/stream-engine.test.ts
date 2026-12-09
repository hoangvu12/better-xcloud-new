import { describe, expect, test } from "bun:test";
import {
    capReportedDecodeTime,
    disableTouchInputMessages,
    ignoreBlurPause,
    keepAliveWhenIdle,
    reconnectGamepadsAround,
    redirectHomeAfterStream,
    setLocalCoOp,
    type FrameMetadata,
    type GamepadMapping,
    type SourceManagedInputSink,
} from "./stream-engine";

const BLUR = 'Renderer.FocusState:FocusChanged';

class SitePlaybackManager {
    pauseRequestors = new Set<string>();
    session = { paused: false };

    requestPause = (reason: string) => {
        this.pauseRequestors.add(reason);
        this.session.paused = true;
    };

    requestResume = (reason: string) => {
        this.pauseRequestors.delete(reason);
        this.pauseRequestors.size === 0 && (this.session.paused = false);
    };
}

describe("ignoreBlurPause", () => {
    test("window blur no longer pauses the stream", () => {
        const playback = new SitePlaybackManager();
        ignoreBlurPause(playback);
        playback.requestPause(BLUR);
        expect(playback.session.paused).toBe(false);
    });

    test("lifts a blur pause taken before the patch", () => {
        const playback = new SitePlaybackManager();
        playback.requestPause(BLUR);
        ignoreBlurPause(playback);
        expect(playback.session.paused).toBe(false);
    });

    test("other pause reasons still pause the stream", () => {
        const playback = new SitePlaybackManager();
        ignoreBlurPause(playback);
        playback.requestPause('Renderer.visibilityState:hidden');
        expect(playback.session.paused).toBe(true);
    });
});

describe("capReportedDecodeTime", () => {
    test("reports a 10 ms decode time and keeps the render duration", () => {
        const sent: FrameMetadata[] = [];
        const stream = {
            metadataToSend: { frameSubmittedTimeMs: 1000, frameDecodedTimeMs: 1045, frameRenderedTimeMs: 1050, expectedDisplayTime: 1050 },
            sendMetadata() {
                sent.push({ ...this.metadataToSend });
            },
        };

        capReportedDecodeTime(stream);
        stream.sendMetadata();

        expect(sent).toEqual([{ frameSubmittedTimeMs: 1000, frameDecodedTimeMs: 1010, frameRenderedTimeMs: 1015, expectedDisplayTime: 1015 }]);
    });
});

describe("keepAliveWhenIdle", () => {
    function setup(isRemotePlay: boolean) {
        const calls: string[] = [];
        const session = {
            onServerDisconnectMessage(message: string) {
                calls.push(`handled ${JSON.parse(message).reason}`);
            },
            sendKeepAlive() {
                calls.push('keep-alive');
            },
        };
        keepAliveWhenIdle(session, () => isRemotePlay);
        return { calls, session };
    }

    test("answers an idle warning on Remote Play with a keep-alive", () => {
        const { calls, session } = setup(true);
        session.onServerDisconnectMessage(JSON.stringify({ reason: 'WarningForBeingIdle', secondsUntilKick: 60 }));
        expect(calls).toEqual(['keep-alive']);
    });

    test("leaves other disconnect reasons to the site", () => {
        const { calls, session } = setup(true);
        session.onServerDisconnectMessage(JSON.stringify({ reason: 'KickForBeingIdle' }));
        expect(calls).toEqual(['handled KickForBeingIdle']);
    });

    test("leaves idle warnings outside Remote Play to the site", () => {
        const { calls, session } = setup(false);
        session.onServerDisconnectMessage(JSON.stringify({ reason: 'WarningForBeingIdle' }));
        expect(calls).toEqual(['handled WarningForBeingIdle']);
    });
});

describe("redirectHomeAfterStream", () => {
    class SiteNavigationManager {
        _postStreamRedirectUrl: string | undefined;
        get postStreamRedirectUrl() {
            return this._postStreamRedirectUrl;
        }
        setPostStreamRedirectUrl(url: string | undefined) {
            this._postStreamRedirectUrl = url;
        }
    }

    test("sends Remote Play home after the stream", () => {
        const navigation = new SiteNavigationManager();
        redirectHomeAfterStream(navigation, () => true);
        expect(navigation.postStreamRedirectUrl).toBe('/');
    });

    test("keeps a redirect the site asked for", () => {
        const navigation = new SiteNavigationManager();
        redirectHomeAfterStream(navigation, () => true);
        navigation.setPostStreamRedirectUrl('/stream/9NBLGGH4PNC7');
        expect(navigation.postStreamRedirectUrl).toBe('/stream/9NBLGGH4PNC7');
    });

    test("leaves cloud streams to the site", () => {
        const navigation = new SiteNavigationManager();
        redirectHomeAfterStream(navigation, () => false);
        expect(navigation.postStreamRedirectUrl).toBeUndefined();
    });
});

describe("disableTouchInputMessages", () => {
    function setup(shouldDisable: boolean) {
        const sent: Array<[string, string]> = [];
        class FakeChannel {
            constructor(readonly label: string) {}
            send(data: string) {
                sent.push([this.label, data]);
            }
        }
        disableTouchInputMessages(FakeChannel.prototype as unknown as RTCDataChannel, () => shouldDisable);
        return { sent, channel: (label: string) => new FakeChannel(label) };
    }

    const message = (target: string, content: object) => JSON.stringify({ type: 'Message', content: JSON.stringify(content), id: 'id-1', target, cv: 'cv.1' });
    const TOUCH_TARGET = '/streaming/characteristics/touchinputenabledchanged';

    test("tells the server touch input is off", () => {
        const { sent, channel } = setup(true);
        channel('message').send(message(TOUCH_TARGET, { touchInputEnabled: true }));

        const sentMessage = JSON.parse(sent[0][1]);
        expect(sentMessage).toEqual({ type: 'Message', content: expect.any(String), id: 'id-1', target: TOUCH_TARGET, cv: 'cv.1' });
        expect(JSON.parse(sentMessage.content)).toEqual({ touchInputEnabled: false });
    });

    test("leaves other messages and channels alone", () => {
        const { sent, channel } = setup(true);
        const dimensions = message('/streaming/characteristics/dimensionschanged', { horizontal: 1920 });
        const touchOnControl = message(TOUCH_TARGET, { touchInputEnabled: true });
        channel('message').send(dimensions);
        channel('control').send(touchOnControl);
        expect(sent).toEqual([['message', dimensions], ['control', touchOnControl]]);
    });

    test("leaves the message alone when disabled", () => {
        const { sent, channel } = setup(false);
        const touch = message(TOUCH_TARGET, { touchInputEnabled: true });
        channel('message').send(touch);
        expect(sent).toEqual([['message', touch]]);
    });
});

const BUTTONS = ['A', 'B', 'X', 'Y', 'LeftShoulder', 'RightShoulder', 'LeftTrigger', 'RightTrigger', 'View', 'Menu', 'LeftThumb', 'RightThumb', 'DPadUp', 'DPadDown', 'DPadLeft', 'DPadRight', 'Nexus', 'LeftThumbXAxis', 'LeftThumbYAxis', 'RightThumbXAxis', 'RightThumbYAxis', 'PhysicalPhysicality', 'VirtualPhysicality'] as const;

function mapping(index: number, pressed: Partial<GamepadMapping> = {}): GamepadMapping {
    return { GamepadIndex: index, ...Object.fromEntries(BUTTONS.map(button => [button, 0])), Dirty: false, Virtual: false, ...pressed } as GamepadMapping;
}

class SiteSourceManagedInputSink implements SourceManagedInputSink {
    received: Array<['changed', number, boolean] | ['input', Array<{ index: number, A: number }>]> = [];
    gamepadStates = new Map<number, { lastGamepadMapping: GamepadMapping, sources: Map<string, { mapping: GamepadMapping }> }>();
    gamepadMappingsToSend: GamepadMapping[] = [];
    inputSink = {
        onGamepadChanged: (index: number, added: boolean) => this.received.push(['changed', index, added]),
        onGamepadInput: (_timestamp: number, mappings: GamepadMapping[]) => this.received.push(['input', mappings.filter(m => m.Dirty).map(m => ({ index: m.GamepadIndex, A: m.A }))]),
    };

    onGamepadChanged(source: string, index: number, added: boolean) {
        const key = source + index;
        let state = this.gamepadStates.get(0);
        if (added) {
            if (!state) {
                this.inputSink.onGamepadChanged(0, added);
                state = { lastGamepadMapping: mapping(0), sources: new Map() };
                this.gamepadStates.set(0, state);
                this.gamepadMappingsToSend.push(mapping(0));
            }
            state.sources.set(key, { mapping: mapping(0) });
        } else {
            if (!state?.sources.has(key)) {
                return;
            }
            if (state.sources.size === 1) {
                this.inputSink.onGamepadChanged(0, added);
                this.gamepadStates.delete(0);
                const position = this.gamepadMappingsToSend.findIndex(m => m.GamepadIndex === 0);
                position !== -1 && this.gamepadMappingsToSend.splice(position, 1);
            } else {
                state.sources.delete(key);
            }
        }
    }

    onGamepadInput(source: string, timestamp: number, mappings: GamepadMapping[], send: boolean) {
        for (const input of mappings) {
            const target = this.gamepadStates.get(0)?.sources.get(source + input.GamepadIndex);
            target && this.copyGamepadMapping(input, target.mapping);
        }

        if (!send) {
            return;
        }

        for (const [index, state] of this.gamepadStates) {
            const toSend = this.gamepadMappingsToSend.find(m => m.GamepadIndex === index);
            if (!toSend) {
                continue;
            }

            toSend.Dirty = false;
            this.copyGamepadMapping(mapping(0), toSend);
            for (const { mapping: source } of state.sources.values()) {
                BUTTONS.forEach(button => toSend[button] += source[button]);
            }

            if (BUTTONS.some(button => toSend[button] !== state.lastGamepadMapping[button])) {
                toSend.Dirty = true;
                this.copyGamepadMapping(toSend, state.lastGamepadMapping);
            }
        }

        this.inputSink.onGamepadInput(timestamp, this.gamepadMappingsToSend);
    }

    copyGamepadMapping(from: GamepadMapping, to: GamepadMapping) {
        BUTTONS.forEach(button => to[button] = from[button]);
        to.Dirty = from.Dirty;
    }
}

describe("setLocalCoOp", () => {
    function connectTwoPads(sink: SiteSourceManagedInputSink) {
        sink.onGamepadChanged('physical', 0, true);
        sink.onGamepadChanged('physical', 1, true);
    }

    test("each controller is its own player when enabled", () => {
        const sink = new SiteSourceManagedInputSink();
        setLocalCoOp(sink, true);
        connectTwoPads(sink);
        sink.onGamepadInput('physical', 1, [mapping(0, { A: 1 }), mapping(1)], true);
        sink.onGamepadInput('physical', 2, [mapping(0, { A: 1 }), mapping(1, { A: 1 })], true);

        expect(sink.received).toEqual([
            ['changed', 0, true],
            ['changed', 1, true],
            ['input', [{ index: 0, A: 1 }]],
            ['input', [{ index: 1, A: 1 }]],
        ]);
    });

    test("a player leaves when their controller disconnects and sends no more input", () => {
        const sink = new SiteSourceManagedInputSink();
        setLocalCoOp(sink, true);
        connectTwoPads(sink);
        sink.onGamepadInput('physical', 1, [mapping(0), mapping(1, { A: 1 })], true);
        sink.onGamepadChanged('physical', 1, false);
        sink.onGamepadInput('physical', 2, [mapping(0, { A: 1 })], true);
        expect(sink.received).toEqual([
            ['changed', 0, true],
            ['changed', 1, true],
            ['input', [{ index: 1, A: 1 }]],
            ['changed', 1, false],
            ['input', [{ index: 0, A: 1 }]],
        ]);
    });

    test("disabling restores the merged single player", () => {
        const sink = new SiteSourceManagedInputSink();
        setLocalCoOp(sink, true);
        setLocalCoOp(sink, false);
        connectTwoPads(sink);
        sink.onGamepadInput('physical', 1, [mapping(0), mapping(1, { A: 1 })], true);
        expect(sink.received).toEqual([['changed', 0, true], ['input', [{ index: 0, A: 1 }]]]);
    });
});

describe("reconnectGamepadsAround", () => {
    function pad(index: number, id: string, connected = true) {
        return { index, id, connected, mapping: 'standard', axes: [], buttons: [], timestamp: 0 } as unknown as Gamepad;
    }

    function pageWith(gamepads: (Gamepad | null)[]) {
        const page = Object.assign(new EventTarget(), { navigator: { getGamepads: () => gamepads } });
        const seen: unknown[] = [];
        const listen = (type: string) => page.addEventListener(type, e => {
            const { gamepad } = e as Event & { gamepad: Gamepad & { _noToast?: boolean } };
            seen.push([type, gamepad.index, gamepad.id, gamepad.connected, gamepad.mapping, gamepad._noToast === true]);
        });
        listen('gamepaddisconnected');
        listen('gamepadconnected');
        return { page, seen };
    }

    test("reconnects remapped controllers around the change without controller toasts", () => {
        const remapped = pad(0, 'Xbox Controller');
        const { page, seen } = pageWith([remapped, null, pad(2, 'Better xCloud Virtual Controller'), pad(3, 'Old Pad', false)]);

        reconnectGamepadsAround(page, () => seen.push('change'));

        expect(seen).toEqual([
            ['gamepaddisconnected', 0, 'Xbox Controller', true, 'standard', true],
            'change',
            ['gamepadconnected', 0, 'Xbox Controller', true, 'standard', true],
        ]);
    });

    test("a later real reconnect of the same controller still toasts", () => {
        const native = pad(0, 'Xbox Controller');
        const { page, seen } = pageWith([native]);

        reconnectGamepadsAround(page, () => {});
        page.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: native }));

        expect(seen.at(-1)).toEqual(['gamepadconnected', 0, 'Xbox Controller', true, 'standard', false]);
    });
});
