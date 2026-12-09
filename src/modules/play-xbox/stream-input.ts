import { NativeMkbMode } from "@/enums/pref-values";
import type { StreamSession } from "./app-state";

const NATIVE_MKB_INPUT = 'MKB';

type PausableSession = Pick<StreamSession, 'paused' | 'pause' | 'resume'>;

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

export function applyNativeMkbMode(titleInfo: XcloudTitleInfo, mode: NativeMkbMode, forcedGames: string[]) {
    const inputs = titleInfo.details.supportedInputTypes;
    const index = inputs.indexOf(NATIVE_MKB_INPUT);
    if (mode === NativeMkbMode.OFF && index !== -1) {
        inputs.splice(index, 1);
    } else if (index === -1 && (mode === NativeMkbMode.ON || forcedGames.includes(titleInfo.details.productId))) {
        inputs.push(NATIVE_MKB_INPUT);
    }
}
