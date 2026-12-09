import { describe, expect, test } from "bun:test";
import { TouchControllerMode } from "@/enums/pref-values";
import { seedDefaultOpacity, showTouchLayout, touchTitleInfo, watchCloudConnect, watchTitleDefaultLayout, type TouchGameStream, type TouchOptions } from "./touch-input";

const ALL: TouchOptions = { mode: TouchControllerMode.ALL, autoOff: false, gamepadConnected: false };

function titleInfo(titleId: string, xboxTitleId: number, supportedInputTypes: string[], supportedTabs?: object[]) {
    return { titleId, details: { productId: titleId, xboxTitleId, supportedInputTypes, ...supportedTabs && { supportedTabs } } } as unknown as XcloudTitleInfo;
}

class FakeTakConfig {
    received: unknown[] = [];

    constructor(readonly titleId: string | undefined) {}

    onGameLayoutChange(change: unknown) {
        this.received.push(change);
    }

    onDeveloperOverrideLayoutChange(layout: unknown) {
        this.received.push(layout);
    }
}

class FakeGameStream extends EventTarget {
    connectedWith: unknown[][] = [];
    tak: { config: FakeTakConfig };

    constructor(titleId?: string) {
        super();
        this.tak = { config: new FakeTakConfig(titleId) };
    }

    async cloudConnect(...args: unknown[]) {
        this.connectedWith.push(args);
    }

    sendTouchControlsCommand(command: string) {
        this.dispatchEvent(Object.assign(new Event('changeTouchControlsEvent'), { command }));
    }
}

describe("touchTitleInfo", () => {
    test("takes over a controller-only game", () => {
        expect(touchTitleInfo(titleInfo('ALBIONONLINE', 1, ['Controller']), ALL).takeOver).toBe(true);
    });

    test("leaves a game with official touch controls to the site", () => {
        const minecraft = titleInfo('MINECRAFT', 2, ['Controller', 'CustomTouchOverlay'], [{ id: 'tab' }]);
        const { titleInfo: edited, takeOver } = touchTitleInfo(minecraft, ALL);
        expect(takeOver).toBe(false);
        expect(edited.details.supportedTabs).toEqual([{ id: 'tab' }]);

        expect(touchTitleInfo(titleInfo('NATIVETOUCHGAME', 3, ['Controller', 'NativeTouch']), ALL).takeOver).toBe(false);
        expect(touchTitleInfo(titleInfo('GENERICTOUCHGAME', 4, ['Controller', 'GenericTouch']), ALL).takeOver).toBe(false);
    });

    test("does not take over in the default mode", () => {
        expect(touchTitleInfo(titleInfo('ALBIONONLINE', 1, ['Controller']), { ...ALL, mode: TouchControllerMode.DEFAULT }).takeOver).toBe(false);
    });

    test("removes the site's touch overlays when touch is off, without touching the cached title info", () => {
        const minecraft = titleInfo('MINECRAFT', 2, ['Controller', 'CustomTouchOverlay', 'NativeTouch', 'GenericTouch'], [{ id: 'tab' }]);
        const { titleInfo: edited, takeOver } = touchTitleInfo(minecraft, { ...ALL, mode: TouchControllerMode.OFF });
        expect(takeOver).toBe(false);
        expect(edited.details.supportedInputTypes).toEqual(['Controller', 'NativeTouch']);
        expect(edited.details.supportedTabs).toEqual([]);
        expect(minecraft.details.supportedTabs).toEqual([{ id: 'tab' }]);
    });

    test("turns touch off when auto-off is on and a controller is connected", () => {
        const albion = titleInfo('ALBIONONLINE', 1, ['Controller']);
        expect(touchTitleInfo(albion, { ...ALL, autoOff: true, gamepadConnected: true }).takeOver).toBe(false);
        expect(touchTitleInfo(albion, { ...ALL, autoOff: true, gamepadConnected: false }).takeOver).toBe(true);
        expect(touchTitleInfo(albion, { ...ALL, autoOff: false, gamepadConnected: true }).takeOver).toBe(true);
    });

    test("prefers the custom layout over the official one for Forza Horizon 6", () => {
        const { titleInfo: edited, takeOver } = touchTitleInfo(titleInfo('FORZAHORIZON6', 2079757188, ['Controller', 'CustomTouchOverlay'], [{ id: 'tab' }]), ALL);
        expect(takeOver).toBe(true);
        expect(edited.details.supportedTabs).toEqual([]);
    });
});

describe("watchCloudConnect", () => {
    test("connects the site with the edited title info and the site's own session options", async () => {
        const gameStream = new FakeGameStream();
        watchCloudConnect(gameStream as unknown as TouchGameStream, info => touchTitleInfo(info, { ...ALL, mode: TouchControllerMode.OFF }).titleInfo);
        const sessionOptions = { options: {}, inputConfiguration: { enableTouchInput: true } };

        await gameStream.cloudConnect(titleInfo('MINECRAFT', 2, ['Controller', 'CustomTouchOverlay'], [{ id: 'tab' }]), sessionOptions);

        const [[connectedTitle, ...rest]] = gameStream.connectedWith as [[XcloudTitleInfo, ...unknown[]]];
        expect(connectedTitle.details.supportedTabs).toEqual([]);
        expect(rest).toEqual([sessionOptions]);
    });
});

describe("watchTitleDefaultLayout", () => {
    test("reacts only when the game asks for its default touch layout", () => {
        const gameStream = new FakeGameStream();
        let requests = 0;
        watchTitleDefaultLayout(gameStream as unknown as TouchGameStream, () => requests++);

        gameStream.sendTouchControlsCommand('hide');
        gameStream.sendTouchControlsCommand('showTitleDefault');

        expect(requests).toBe(1);
    });
});

describe("showTouchLayout", () => {
    test("shows the standard layout for a game without a custom layout", async () => {
        const config = new FakeTakConfig('123');
        expect(await showTouchLayout(config)).toBeNull();
        expect(config.received).toEqual([{ command: 'show', layout: '' }]);
    });

    test("shows the bundled default layout for a game that has several", async () => {
        const forzaHorizon6 = new FakeTakConfig('2079757188');
        const layout = await showTouchLayout(forzaHorizon6);

        expect(layout?.name).toBe('Layout 1');
        expect(layout?.content).toContainKeys(['left', 'right']);
        expect(forzaHorizon6.received).toEqual([{ id: expect.stringContaining('2079757188'), displayName: 'Layout 1', layoutFile: layout }]);
    });
});

describe("seedDefaultOpacity", () => {
    test("sets the default opacity for the game and the system layout when nothing is stored", () => {
        const seeded = JSON.parse(seedDefaultOpacity(null, '123', 0.5, null));
        expect(seeded.version).toBe(2);
        expect(seeded.system.style.opacityMultiplier).toBe(0.5);
        expect(seeded.scopedSettings['123'].style.opacityMultiplier).toBe(0.5);
    });

    test("keeps opacities and other settings the player already chose", () => {
        const stored = JSON.stringify({
            version: 2,
            touchHapticsEnabled: false,
            system: { style: { opacityMultiplier: 0.8 } },
            scopedSettings: { '123': { gyro: { enabled: false }, style: { opacityMultiplier: 0.3 } }, '456': { gyro: { enabled: false } } },
        });

        const seeded = JSON.parse(seedDefaultOpacity(stored, '456', 0.5, 0.7));

        expect(seeded.touchHapticsEnabled).toBe(false);
        expect(seeded.system.style.opacityMultiplier).toBe(0.8);
        expect(seeded.scopedSettings['123']).toEqual({ gyro: { enabled: false }, style: { opacityMultiplier: 0.3 } });
        expect(seeded.scopedSettings['456']).toEqual({ gyro: { enabled: false }, style: { opacityMultiplier: 0.5 } });
    });

    test("a changed default replaces the previous default in every game the player did not adjust", () => {
        const firstStream = seedDefaultOpacity(null, '123', 0.5, null);
        const playerAdjusted = JSON.parse(seedDefaultOpacity(firstStream, '456', 0.5, 0.5));
        playerAdjusted.scopedSettings['456'].style.opacityMultiplier = 0.3;

        const seeded = JSON.parse(seedDefaultOpacity(JSON.stringify(playerAdjusted), '789', 1, 0.5));

        expect(seeded.system.style.opacityMultiplier).toBe(1);
        expect(seeded.scopedSettings['123'].style.opacityMultiplier).toBe(1);
        expect(seeded.scopedSettings['456'].style.opacityMultiplier).toBe(0.3);
        expect(seeded.scopedSettings['789'].style.opacityMultiplier).toBe(1);
    });
});
