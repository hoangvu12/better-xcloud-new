import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { boostStreamAudio, gestureTriggers } from "./stream-audio";

let userActivated = false;

class FakeAudioContext extends EventTarget {
    state: AudioContextState = userActivated ? 'running' : 'suspended';
    readonly destination = {};

    resume() {
        if (userActivated && this.state === 'suspended') {
            this.state = 'running';
            this.dispatchEvent(new Event('statechange'));
        }

        return Promise.resolve();
    }

    close() {
        this.state = 'closed';
        return Promise.resolve();
    }

    createGain() {
        return { gain: { value: 1 }, connect: (node: unknown) => node };
    }

    createMediaStreamSource() {
        return { connect: (node: unknown) => node };
    }
}

class FakeMediaStream {
    getAudioTracks = () => [{ kind: 'audio' }];
}

const globals = globalThis as any;
const originals = { AudioContext: globals.AudioContext, MediaStream: globals.MediaStream };

beforeEach(() => {
    userActivated = false;
    globals.AudioContext = FakeAudioContext;
    globals.MediaStream = FakeMediaStream;
});

afterEach(() => Object.assign(globals, originals));

function siteAudioElement() {
    const $audio = { srcObject: new FakeMediaStream(), muted: false };
    const $container = { querySelectorAll: () => [$audio] } as unknown as Element;
    return { $audio, $container };
}

function userGesture(target: EventTarget, type = 'pointerdown') {
    userActivated = true;
    target.dispatchEvent(new Event(type));
}

describe("boostStreamAudio", () => {
    test("mutes the site's audio element and boosts it when the page already has a user gesture", () => {
        userActivated = true;
        const { $audio, $container } = siteAudioElement();

        const boosted = boostStreamAudio($container, 200, gestureTriggers(new EventTarget()))!;

        expect(boosted.gainNode.gain.value).toBe(2);
        expect($audio.muted).toBe(true);
    });

    test.each(['pointerdown', 'keydown', 'touchend'])("keeps the site's audio playing until a %s resumes the boosted audio", type => {
        const page = new EventTarget();
        const { $audio, $container } = siteAudioElement();

        const boosted = boostStreamAudio($container, 200, gestureTriggers(page))!;
        expect(boosted.audioContext.state).toBe('suspended');
        expect($audio.muted).toBe(false);

        userGesture(page, type);

        expect(boosted.audioContext.state).toBe('running');
        expect($audio.muted).toBe(true);
    });

    test("resumes when the site's own audio context starts running", () => {
        const siteAudioContext = new FakeAudioContext();
        const { $audio, $container } = siteAudioElement();
        boostStreamAudio($container, 150, [[siteAudioContext, 'statechange']]);

        userGesture(new EventTarget());
        siteAudioContext.resume();

        expect($audio.muted).toBe(true);
    });

    test("stopping closes the boosted audio and unmutes the site's audio", () => {
        userActivated = true;
        const { $audio, $container } = siteAudioElement();
        const boosted = boostStreamAudio($container, 200, [])!;
        expect($audio.muted).toBe(true);

        boosted.stop();

        expect(boosted.audioContext.state).toBe('closed');
        expect($audio.muted).toBe(false);
    });

    test("returns nothing when the container has no element carrying audio", () => {
        const $container = { querySelectorAll: () => [{ srcObject: null, muted: false }] } as unknown as Element;

        expect(boostStreamAudio($container, 200, [])).toBeNull();
    });
});
