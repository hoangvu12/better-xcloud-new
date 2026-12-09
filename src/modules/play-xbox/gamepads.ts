import { GamepadKey } from "@/enums/gamepad";
import type { StreamSettingsData } from "@utils/stream-settings";

type Controller = StreamSettingsData['controllers'][string];
type Customization = NonNullable<Controller['customization']>;
type CustomizedKey = keyof Customization['mapping'];

type GamepadFilterOptions = {
    isPlaying: () => boolean,
    controllerOf: (id: string) => Controller | undefined,
    handleShortcut: (gamepad: Gamepad) => boolean,
    resetShortcut: (index: number) => void,
    now: () => number,
};

type PadState = {
    rawTimestamp: number,
    forwarded: Gamepad,
    home?: { since: number, fired: boolean, frozen: Gamepad },
    nexus?: { from: number, until: number },
};

const MIN_RANGE = 0.1;
const TRIGGER_AS_BUTTON = 0.9;
const LONG_PRESS_MS = 500;
const SHORT_NEXUS_MS = 100;
const LONG_NEXUS_MS = 500;

const BUTTON_INDEX: PartialRecord<CustomizedKey, number> = {
    A: GamepadKey.A,
    B: GamepadKey.B,
    X: GamepadKey.X,
    Y: GamepadKey.Y,
    LeftShoulder: GamepadKey.LB,
    RightShoulder: GamepadKey.RB,
    LeftTrigger: GamepadKey.LT,
    RightTrigger: GamepadKey.RT,
    View: GamepadKey.SELECT,
    Menu: GamepadKey.START,
    LeftThumb: GamepadKey.L3,
    RightThumb: GamepadKey.R3,
    DPadUp: GamepadKey.UP,
    DPadDown: GamepadKey.DOWN,
    DPadLeft: GamepadKey.LEFT,
    DPadRight: GamepadKey.RIGHT,
    Nexus: GamepadKey.HOME,
    Share: GamepadKey.SHARE,
};

const STICK_AXES: PartialRecord<CustomizedKey, [number, number]> = {
    LeftStickAxes: [0, 1],
    RightStickAxes: [2, 3],
};

const TRIGGERS = [GamepadKey.LT, GamepadKey.RT];

function gamepadWith(gamepad: Gamepad, changes: Partial<Pick<Gamepad, 'axes' | 'buttons' | 'timestamp'>>): Gamepad {
    return {
        id: gamepad.id,
        index: gamepad.index,
        connected: gamepad.connected,
        mapping: gamepad.mapping,
        timestamp: gamepad.timestamp,
        axes: gamepad.axes,
        buttons: gamepad.buttons,
        vibrationActuator: gamepad.vibrationActuator,
        ...changes,
    } as Gamepad;
}

function withButton(gamepad: Gamepad, index: number, value: number, timestamp = gamepad.timestamp): Gamepad {
    const buttons = [...gamepad.buttons];
    buttons[index] = { pressed: value > 0, touched: value > 0, value };
    return gamepadWith(gamepad, { buttons, timestamp });
}

function clampTrigger(value: number, [from, to]: [number, number]) {
    return value > to ? 1 : value < from ? 0 : value;
}

function applyStickDeadzone(axes: number[], [x, y]: [number, number], [from, to]: [number, number]) {
    const range = Math.hypot(axes[x], axes[y]);
    const newRange = range > to ? 1 : range < from ? 0 : range;
    if (newRange !== range) {
        axes[x] *= newRange / range;
        axes[y] *= newRange / range;
    }
}

export function customizeGamepad(gamepad: Gamepad, { mapping, ranges }: Customization): Gamepad {
    const values = gamepad.buttons.map(button => button.value || (button.pressed ? 1 : 0));
    const axes = [...gamepad.axes];

    ranges.LeftTrigger && (values[GamepadKey.LT] = clampTrigger(values[GamepadKey.LT], ranges.LeftTrigger));
    ranges.RightTrigger && (values[GamepadKey.RT] = clampTrigger(values[GamepadKey.RT], ranges.RightTrigger));
    ranges.LeftThumb && applyStickDeadzone(axes, STICK_AXES.LeftStickAxes!, ranges.LeftThumb);
    ranges.RightThumb && applyStickDeadzone(axes, STICK_AXES.RightStickAxes!, ranges.RightThumb);

    const released = new Set<number>();
    const releasedAxes = new Set<number>();
    const pressed = new Map<number, number>();
    const movedAxes = new Map<number, number>();

    let key: CustomizedKey;
    for (key in mapping) {
        const target = mapping[key];
        const sourceStick = STICK_AXES[key];
        if (sourceStick) {
            sourceStick.forEach(axis => releasedAxes.add(axis));
            const targetStick = target ? STICK_AXES[target] : undefined;
            if (targetStick && Math.hypot(axes[sourceStick[0]], axes[sourceStick[1]]) >= MIN_RANGE) {
                movedAxes.set(targetStick[0], axes[sourceStick[0]]);
                movedAxes.set(targetStick[1], axes[sourceStick[1]]);
            }
            continue;
        }

        const source = BUTTON_INDEX[key];
        if (source === undefined) {
            continue;
        }

        released.add(source);
        const targetIndex = target ? BUTTON_INDEX[target] : undefined;
        if (targetIndex === undefined) {
            continue;
        }

        const value = values[source] ?? 0;
        const mapped = !TRIGGERS.includes(source) ? value
            : TRIGGERS.includes(targetIndex) ? (value >= MIN_RANGE ? value : 0)
            : (value >= TRIGGER_AS_BUTTON ? 1 : 0);

        mapped > 0 && pressed.set(targetIndex, Math.max(pressed.get(targetIndex) ?? 0, mapped));
    }

    released.forEach(index => values[index] = 0);
    pressed.forEach((value, index) => values[index] = value);
    releasedAxes.forEach(axis => axes[axis] = 0);
    movedAxes.forEach((value, axis) => axes[axis] = value);

    const buttons = gamepad.buttons.map((button, index) => {
        const value = values[index];
        return value === button.value ? button : { pressed: value > 0, touched: value > 0, value };
    });

    return gamepadWith(gamepad, { buttons, axes });
}

export function filterGamepads(nativeGetGamepads: () => (Gamepad | null)[], options: GamepadFilterOptions): () => (Gamepad | null)[] {
    const states = new Map<number, PadState>();

    const advance = (raw: Gamepad, previous: PadState | undefined): PadState => {
        const controller = options.controllerOf(raw.id);
        const live = controller?.customization ? customizeGamepad(raw, controller.customization) : raw;
        let { home, nexus } = previous ?? {};

        if (controller?.shortcuts && raw.buttons[GamepadKey.HOME]?.pressed) {
            if (!home) {
                options.resetShortcut(raw.index);
                home = { since: raw.timestamp, fired: false, frozen: previous?.forwarded ?? withButton(live, GamepadKey.HOME, 0) };
            }

            home.fired = options.handleShortcut(raw) || home.fired;
            return { rawTimestamp: raw.timestamp, forwarded: home.frozen, home, nexus };
        }

        if (home && !home.fired) {
            const from = options.now();
            nexus = { from, until: from + (raw.timestamp - home.since >= LONG_PRESS_MS ? LONG_NEXUS_MS : SHORT_NEXUS_MS) };
        }

        return { rawTimestamp: raw.timestamp, forwarded: live, nexus };
    };

    const present = ({ forwarded, nexus }: PadState): Gamepad => {
        if (!nexus || forwarded.timestamp > nexus.until) {
            return forwarded;
        }

        return options.now() < nexus.until
            ? withButton(forwarded, GamepadKey.HOME, 1, Math.max(forwarded.timestamp, nexus.from))
            : gamepadWith(forwarded, { timestamp: nexus.until });
    };

    return () => {
        const gamepads = Array.from(nativeGetGamepads());
        if (!options.isPlaying()) {
            states.clear();
            return gamepads;
        }

        return gamepads.map((raw, index) => {
            if (!raw) {
                states.delete(index);
                return raw;
            }

            let state = states.get(index);
            if (state?.rawTimestamp !== raw.timestamp) {
                state = advance(raw, state);
                states.set(index, state);
            }

            return present(state);
        });
    };
}

const SCALED_EFFECT_PARAMS = ['strongMagnitude', 'weakMagnitude', 'leftTrigger', 'rightTrigger'] as const;

export function scaleHaptics(actuatorPrototype: GamepadHapticActuator, intensityOf: (actuator: GamepadHapticActuator) => number) {
    const nativePlayEffect = actuatorPrototype.playEffect;
    actuatorPrototype.playEffect = function(this: GamepadHapticActuator, type: GamepadHapticEffectType, params?: GamepadEffectParameters) {
        const intensity = intensityOf(this);
        if (intensity === 1 || !params) {
            return nativePlayEffect.call(this, type, params);
        }

        const scaled: GamepadEffectParameters = { ...params };
        for (const name of SCALED_EFFECT_PARAMS) {
            typeof params[name] === 'number' && (scaled[name] = params[name] * intensity);
        }

        return nativePlayEffect.call(this, type, scaled);
    };
}
