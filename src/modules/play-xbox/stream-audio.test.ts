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

    readonly sources: Array<FakeAudioNode & { stream: FakeMediaStream }> = [];

    createGain() {
        return Object.assign(new FakeAudioNode(), { gain: { value: 1 } });
    }

    createMediaStreamSource(stream: FakeMediaStream) {
        const source = Object.assign(new FakeAudioNode(), { stream });
        this.sources.push(source);
        return source;
    }

    streamsReachingSpeakers() {
        return this.sources.map(({ stream, output }) => {
            const gainNode = output as { gain: { value: number }, output?: unknown } | undefined;
            return { stream, gain: gainNode?.output === this.destination ? gainNode.gain.value : null };
        });
    }
}

class FakeAudioNode {
    output?: unknown;

    connect<T>(node: T): T {
        this.output = node;
        return node;
    }
}

class FakeMediaStream {
    constructor(readonly kinds: string[] = ['audio']) {}

    getAudioTracks = () => this.kinds.filter(kind => kind === 'audio').map(kind => ({ kind }));
}

const globals = globalThis as any;
const originals = { AudioContext: globals.AudioContext, MediaStream: globals.MediaStream };

beforeEach(() => {
    userActivated = false;
    globals.AudioContext = FakeAudioContext;
    globals.MediaStream = FakeMediaStream;
});

afterEach(() => Object.assign(globals, originals));

function mediaContainer(...$media: Array<{ srcObject: FakeMediaStream | null, muted: boolean }>) {
    return { querySelectorAll: () => $media } as unknown as Element;
}

function siteAudioElement() {
    const $video = { srcObject: new FakeMediaStream(['video']), muted: false };
    const $audio = { srcObject: new FakeMediaStream(['audio']), muted: false };
    return { $audio, $container: mediaContainer($video, $audio) };
}

function userGesture(target: EventTarget, type = 'pointerdown') {
    userActivated = true;
    target.dispatchEvent(new Event(type));
}

describe("boostStreamAudio", () => {
    test("mutes the site's audio element and plays its stream boosted when the page already has a user gesture", () => {
        userActivated = true;
        const { $audio, $container } = siteAudioElement();

        const boosted = boostStreamAudio($container, 200, gestureTriggers(new EventTarget()))!;

        const [played, ...others] = (boosted.audioContext as unknown as FakeAudioContext).streamsReachingSpeakers();
        expect(played.stream).toBe($audio.srcObject);
        expect(played.gain).toBe(2);
        expect(others).toEqual([]);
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
        const $container = mediaContainer({ srcObject: null, muted: false }, { srcObject: new FakeMediaStream(['video']), muted: false });

        expect(boostStreamAudio($container, 200, [])).toBeNull();
    });
});
