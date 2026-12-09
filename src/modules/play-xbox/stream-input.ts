import { NativeMkbMode } from "@/enums/pref-values";
import type { StreamSession } from "./app-state";

const NATIVE_MKB_INPUT = 'MKB';

type PausableSession = Pick<StreamSession, 'paused' | 'pause' | 'resume'>;

export type NativeMkbPrefs = { mode: NativeMkbMode, forcedGames: string[] };

export function watchInputFocus(session: PausableSession, onChange: (focused: boolean) => void) {
    for (const method of ['pause', 'resume'] as const) {
        const native = session[method];
        session[method] = () => {
            native.call(session);
            onChange(!session.paused);
        };
    }

    onChange(!session.paused);
}

export function nativeMkbOverride(productId: string | undefined, { mode, forcedGames }: NativeMkbPrefs): boolean | null {
    if (mode !== NativeMkbMode.DEFAULT) {
        return mode === NativeMkbMode.ON;
    }

    return productId && forcedGames.includes(productId) ? true : null;
}

export function nativeMkbGames(prefs: NativeMkbPrefs): string[] {
    return prefs.forcedGames.filter(productId => nativeMkbOverride(productId, prefs));
}

export function applyNativeMkbMode(titleInfo: XcloudTitleInfo, prefs: NativeMkbPrefs) {
    const inputs = titleInfo.details.supportedInputTypes;
    const index = inputs.indexOf(NATIVE_MKB_INPUT);
    const override = nativeMkbOverride(titleInfo.details.productId, prefs);
    if (override === false && index !== -1) {
        inputs.splice(index, 1);
    } else if (override && index === -1) {
        inputs.push(NATIVE_MKB_INPUT);
    }
}
