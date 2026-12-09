import { describe, expect, test } from "bun:test";
import { GamepadKey } from "@/enums/gamepad";
import type { StreamSettingsData } from "@utils/stream-settings";
import { filterGamepads, scaleHaptics } from "./gamepads";

type Controller = StreamSettingsData['controllers'][string];

const PAD_ID = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)';
const ACTUATOR = {} as GamepadHapticActuator;

function pad(timestamp: number, { pressed = [] as number[], values = {} as Record<number, number>, axes = [0, 0, 0, 0] } = {}): Gamepad {
    const buttons = Array.from({ length: 17 }, (_, index) => {
        const value = values[index] ?? (pressed.includes(index) ? 1 : 0);
        return { pressed: value > 0, touched: value > 0, value };
    });

    return { id: PAD_ID, index: 0, connected: true, mapping: 'standard', timestamp, axes, buttons, vibrationActuator: ACTUATOR } as unknown as Gamepad;
}

function pressedOf(gamepad: Gamepad | null) {
    return gamepad!.buttons.flatMap((button, index) => button.pressed ? [index] : []);
}

function site(controller: Controller | undefined, { playing = true } = {}) {
    const clock = { now: 0 };
    const shortcutFrames: number[][] = [];
    let native: Gamepad = pad(0);
    const getGamepads = filterGamepads(() => [native, null], {
        isPlaying: () => playing,
        controllerOf: id => id === PAD_ID ? controller : undefined,
        handleShortcut: gamepad => {
            const others = pressedOf(gamepad).filter(index => index !== GamepadKey.HOME);
            shortcutFrames.push(others);
            return others.length > 0;
        },
        resetShortcut: () => {},
        now: () => clock.now,
    });

    return {
        clock,
        shortcutFrames,
        poll(gamepad: Gamepad, at = gamepad.timestamp) {
            native = gamepad;
            clock.now = at;
            return getGamepads();
        },
    };
}

function customized(mapping: object, ranges: object = {}): Controller {
    return { shortcuts: null, customization: { mapping, ranges, vibrationIntensity: 1 } } as Controller;
}

const WITH_SHORTCUTS = { shortcuts: { [GamepadKey.A]: 'stream-screenshot-capture' }, customization: null } as unknown as Controller;

describe("filterGamepads remapping", () => {
    test("a remapped button reaches the site as its target and the source is released", () => {
        const { poll } = site(customized({ A: 'B', X: false }));
        expect(pressedOf(poll(pad(1, { pressed: [GamepadKey.A, GamepadKey.X, GamepadKey.Y] }))[0])).toEqual([GamepadKey.B, GamepadKey.Y]);
    });

    test("a trigger mapped to a button presses it only past the threshold", () => {
        const { poll } = site(customized({ LeftTrigger: 'A' }));
        expect(pressedOf(poll(pad(1, { values: { [GamepadKey.LT]: 0.5 } }))[0])).toEqual([]);
        expect(pressedOf(poll(pad(2, { values: { [GamepadKey.LT]: 0.95 } }))[0])).toEqual([GamepadKey.A]);
    });

    test("swapped sticks move the other stick, and a resting stick's drift moves nothing", () => {
        const { poll } = site(customized({ LeftStickAxes: 'RightStickAxes', RightStickAxes: 'LeftStickAxes' }));
        expect(poll(pad(1, { axes: [0.5, -0.5, 0, 0.3] }))[0]!.axes).toEqual([0, 0.3, 0.5, -0.5]);
        expect(poll(pad(2, { axes: [0.5, -0.5, 0.05, 0] }))[0]!.axes).toEqual([0, 0, 0.5, -0.5]);
    });

    test("stick deadzones and trigger ranges clamp what the site reads", () => {
        const { poll } = site(customized({}, { LeftThumb: [0.2, 0.9], RightThumb: [0.2, 0.9], LeftTrigger: [0.1, 0.8], RightTrigger: [0.1, 0.8] }));
        const inside = poll(pad(1, { axes: [0.1, 0.1, 0, 0.1], values: { [GamepadKey.LT]: 0.05, [GamepadKey.RT]: 0.05 } }))[0]!;
        expect(inside.axes).toEqual([0, 0, 0, 0]);
        expect([inside.buttons[GamepadKey.LT].value, inside.buttons[GamepadKey.RT].value]).toEqual([0, 0]);

        const between = poll(pad(2, { axes: [0.4, 0, 0, 0.5], values: { [GamepadKey.LT]: 0.5, [GamepadKey.RT]: 0.5 } }))[0]!;
        expect(between.axes).toEqual([0.4, 0, 0, 0.5]);
        expect([between.buttons[GamepadKey.LT].value, between.buttons[GamepadKey.RT].value]).toEqual([0.5, 0.5]);

        const outside = poll(pad(3, { axes: [0, -0.95, 0.95, 0], values: { [GamepadKey.LT]: 0.85, [GamepadKey.RT]: 0.85 } }))[0]!;
        expect(outside.axes[1]).toBeCloseTo(-1);
        expect(outside.axes[2]).toBeCloseTo(1);
        expect([outside.buttons[GamepadKey.LT].value, outside.buttons[GamepadKey.RT].value]).toEqual([1, 1]);
    });

    test("outside a stream the site gets the native gamepads", () => {
        const { poll } = site(customized({ A: 'B' }), { playing: false });
        const native = pad(1, { pressed: [GamepadKey.A] });
        expect(poll(native)).toEqual([native, null]);
    });
});

describe("filterGamepads Xbox button", () => {
    test("a shortcut combo fires and neither the Xbox button nor the combo reaches the game", () => {
        const { poll, shortcutFrames } = site(WITH_SHORTCUTS);
        poll(pad(1));

        const held = poll(pad(2, { pressed: [GamepadKey.HOME] }))[0]!;
        const combo = poll(pad(3, { pressed: [GamepadKey.HOME, GamepadKey.A] }))[0]!;
        poll(pad(3, { pressed: [GamepadKey.HOME, GamepadKey.A] }), 10);
        const comboLetGo = poll(pad(4, { pressed: [GamepadKey.HOME] }))[0]!;
        const afterRelease = poll(pad(5), 5)[0]!;
        const later = poll(pad(5), 200)[0]!;

        expect(shortcutFrames).toEqual([[], [GamepadKey.A], []]);
        expect([held.timestamp, pressedOf(held)]).toEqual([1, []]);
        expect([combo.timestamp, pressedOf(combo)]).toEqual([1, []]);
        expect([comboLetGo.timestamp, pressedOf(comboLetGo)]).toEqual([1, []]);
        expect([afterRelease.timestamp, pressedOf(afterRelease)]).toEqual([5, []]);
        expect([later.timestamp, pressedOf(later)]).toEqual([5, []]);
    });

    test("a lone Xbox button tap reaches the game after release as a short press", () => {
        const { poll } = site(WITH_SHORTCUTS);
        poll(pad(1));
        poll(pad(2, { pressed: [GamepadKey.HOME] }));

        const pressed = poll(pad(50), 50)[0]!;
        const stillPressed = poll(pad(50), 120)[0]!;
        const released = poll(pad(50), 151)[0]!;
        const nextInput = poll(pad(300, { pressed: [GamepadKey.A] }), 300)[0]!;

        expect([pressed.timestamp, pressedOf(pressed)]).toEqual([50, [GamepadKey.HOME]]);
        expect(pressedOf(stillPressed)).toEqual([GamepadKey.HOME]);
        expect([released.timestamp, pressedOf(released)]).toEqual([150, []]);
        expect([nextInput.timestamp, pressedOf(nextInput)]).toEqual([300, [GamepadKey.A]]);
    });

    test("without shortcuts the Xbox button passes straight through", () => {
        const { poll, shortcutFrames } = site(customized({}));
        expect(pressedOf(poll(pad(1, { pressed: [GamepadKey.HOME] }))[0])).toEqual([GamepadKey.HOME]);
        expect(shortcutFrames).toEqual([]);
    });
});

describe("scaleHaptics", () => {
    function actuatorWith(intensity: number) {
        const played: unknown[] = [];
        const prototype = { playEffect: (type: string, params: object) => { played.push([type, params]); return Promise.resolve('complete'); } } as unknown as GamepadHapticActuator;
        scaleHaptics(prototype, () => intensity);
        return { actuator: Object.create(prototype) as GamepadHapticActuator, played };
    }

    test("rumble magnitudes are scaled by the controller's vibration intensity", async () => {
        const { actuator, played } = actuatorWith(0.5);
        await actuator.playEffect('dual-rumble', { duration: 100, strongMagnitude: 0.8, weakMagnitude: 0.4 });
        expect(played).toEqual([['dual-rumble', { duration: 100, strongMagnitude: 0.4, weakMagnitude: 0.2 }]]);
    });

    test("zero intensity silences rumble", async () => {
        const { actuator, played } = actuatorWith(0);
        await actuator.playEffect('trigger-rumble', { duration: 100, strongMagnitude: 1, weakMagnitude: 1, leftTrigger: 1, rightTrigger: 0.5 });
        expect(played).toEqual([['trigger-rumble', { duration: 100, strongMagnitude: 0, weakMagnitude: 0, leftTrigger: 0, rightTrigger: 0 }]]);
    });
});
