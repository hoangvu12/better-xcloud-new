import { TouchControllerMode } from "@/enums/pref-values";
import { titleTouchLayouts, type TouchLayout } from "@utils/touch-layouts";

const TOUCH_INPUT_TYPES = ['NativeTouch', 'CustomTouchOverlay', 'GenericTouch'];
const OVERLAY_INPUT_TYPES = ['CustomTouchOverlay', 'GenericTouch'];
const CUSTOM_LAYOUT_OVER_OFFICIAL = ['FORZAHORIZON6'];
const CHANGE_TOUCH_CONTROLS = 'changeTouchControlsEvent';
const STANDARD_LAYOUT_ID = '';

export type TouchOptions = {
    mode: TouchControllerMode,
    autoOff: boolean,
    gamepadConnected: boolean,
};

type TakConfig = {
    titleId: string | undefined,
    onGameLayoutChange(change: { command: 'show', layout: string }): void,
    onDeveloperOverrideLayoutChange(layout: { id: string, displayName: string, layoutFile: TouchLayout }): void,
};

export type TouchGameStream = Pick<EventTarget, 'addEventListener'> & {
    tak: { config: TakConfig },
    cloudConnect(titleInfo: XcloudTitleInfo, ...rest: unknown[]): Promise<void>,
};

type TakScopeSettings = { style?: { opacityMultiplier?: number } };
type TakSettings = { version?: number, system?: TakScopeSettings, scopedSettings?: Record<string, TakScopeSettings> };

export function touchTitleInfo(original: XcloudTitleInfo, { mode, autoOff, gamepadConnected }: TouchOptions) {
    const titleInfo: XcloudTitleInfo = JSON.parse(JSON.stringify(original));
    const { details } = titleInfo;

    if (mode === TouchControllerMode.OFF || (autoOff && gamepadConnected)) {
        details.supportedInputTypes = details.supportedInputTypes.filter(type => !OVERLAY_INPUT_TYPES.includes(type));
        details.supportedTabs = [];
        return { titleInfo, takeOver: false };
    }

    if (mode !== TouchControllerMode.ALL) {
        return { titleInfo, takeOver: false };
    }

    if (CUSTOM_LAYOUT_OVER_OFFICIAL.includes(titleInfo.titleId)) {
        details.supportedInputTypes = details.supportedInputTypes.filter(type => !TOUCH_INPUT_TYPES.includes(type));
        details.supportedTabs = [];
    }

    return { titleInfo, takeOver: !details.supportedInputTypes.some(type => TOUCH_INPUT_TYPES.includes(type)) };
}

export function watchCloudConnect(gameStream: TouchGameStream, edit: (titleInfo: XcloudTitleInfo) => XcloudTitleInfo) {
    const native = gameStream.cloudConnect;
    gameStream.cloudConnect = (titleInfo, ...rest) => native.call(gameStream, edit(titleInfo), ...rest);
}

export function watchTitleDefaultLayout(gameStream: TouchGameStream, onRequest: () => void) {
    gameStream.addEventListener(CHANGE_TOUCH_CONTROLS, e => (e as Event & { command: string }).command === 'showTitleDefault' && onRequest());
}

export async function showTouchLayout(config: TakConfig): Promise<TouchLayout | null> {
    const title = config.titleId ? await titleTouchLayouts(config.titleId) : null;
    const layout = title?.layouts[title.defaultLayout];
    if (!layout) {
        config.onGameLayoutChange({ command: 'show', layout: STANDARD_LAYOUT_ID });
        return null;
    }

    config.onDeveloperOverrideLayoutChange({ id: `bx-${config.titleId}-${title.defaultLayout}`, displayName: layout.name, layoutFile: layout });
    return layout;
}

export function seedDefaultOpacity(stored: string | null, xboxTitleId: string, opacity: number, previousSeed: number | null): string {
    const parsed: TakSettings | null = stored && JSON.parse(stored);
    const settings: TakSettings = parsed?.version ? parsed : { version: 2, scopedSettings: {} };
    const seed = (scope: TakScopeSettings = {}): TakScopeSettings => {
        const current = scope.style?.opacityMultiplier;
        return current === undefined || current === previousSeed ? { ...scope, style: { ...scope.style, opacityMultiplier: opacity } } : scope;
    };

    settings.system = seed(settings.system);
    const scopes = { ...settings.scopedSettings, [xboxTitleId]: settings.scopedSettings?.[xboxTitleId] };
    settings.scopedSettings = Object.fromEntries(Object.entries(scopes).map(([id, scope]) => [id, seed(scope)]));
    return JSON.stringify(settings);
}
