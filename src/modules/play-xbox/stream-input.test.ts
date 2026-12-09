import { describe, expect, test } from "bun:test";
import { NativeMkbMode } from "@/enums/pref-values";
import { applyNativeMkbMode, watchInputFocus } from "./stream-input";

class FakeSession {
    paused = false;
    pauses = 0;

    pause() {
        this.paused = true;
        this.pauses++;
    }

    resume() {
        this.paused = false;
    }
}

function titleInfo(productId: string, supportedInputTypes: string[]) {
    return { titleId: productId, details: { productId, supportedInputTypes } } as unknown as XcloudTitleInfo;
}

describe("watchInputFocus", () => {
    test("reports the stream losing and regaining input focus as the site pauses and resumes the session", () => {
        const session = new FakeSession();
        const seen: boolean[] = [];
        watchInputFocus(session, focused => seen.push(focused));

        session.pause();
        session.resume();

        expect(seen).toEqual([true, false, true]);
        expect(session.pauses).toBe(1);
        expect(session.paused).toBe(false);
    });

    test("starts unfocused when the session is already paused", () => {
        const session = new FakeSession();
        session.paused = true;
        const seen: boolean[] = [];
        watchInputFocus(session, focused => seen.push(focused));

        expect(seen).toEqual([false]);
    });
});

describe("applyNativeMkbMode", () => {
    test("adds native keyboard and mouse to a custom-listed controller-only game", () => {
        const forza = titleInfo('9NBLGGH4R315', ['Controller']);
        applyNativeMkbMode(forza, { mode: NativeMkbMode.DEFAULT, forcedGames: ['9NBLGGH4R315'] });
        expect(forza.details.supportedInputTypes).toEqual(['Controller', 'MKB']);
    });

    test("leaves an unlisted game as the site reports it", () => {
        const forza = titleInfo('9NBLGGH4R315', ['Controller']);
        applyNativeMkbMode(forza, { mode: NativeMkbMode.DEFAULT, forcedGames: ['9PP5G1F0C2B6'] });
        expect(forza.details.supportedInputTypes).toEqual(['Controller']);
    });

    test("keeps a game that supports keyboard and mouse natively unchanged", () => {
        const halo = titleInfo('9PP5G1F0C2B6', ['Controller', 'MKB']);
        applyNativeMkbMode(halo, { mode: NativeMkbMode.DEFAULT, forcedGames: ['9PP5G1F0C2B6'] });
        expect(halo.details.supportedInputTypes).toEqual(['Controller', 'MKB']);
    });

    test("removes native keyboard and mouse when the mode is off", () => {
        const halo = titleInfo('9PP5G1F0C2B6', ['Controller', 'MKB']);
        applyNativeMkbMode(halo, { mode: NativeMkbMode.OFF, forcedGames: ['9PP5G1F0C2B6'] });
        expect(halo.details.supportedInputTypes).toEqual(['Controller']);
    });

    test("adds native keyboard and mouse to every game when the mode is on", () => {
        const forza = titleInfo('9NBLGGH4R315', ['Controller']);
        applyNativeMkbMode(forza, { mode: NativeMkbMode.ON, forcedGames: [] });
        expect(forza.details.supportedInputTypes).toEqual(['Controller', 'MKB']);
    });
});
