import { describe, expect, test } from "bun:test";
import { watchStreamVideo } from "./stream-video";

function mediaStream(...kinds: Array<'audio' | 'video'>) {
    return { getVideoTracks: () => kinds.filter(kind => kind === 'video').map(kind => ({ kind })) };
}

function setup() {
    class FakeMedia extends EventTarget {
        #srcObject: unknown = null;
        videoWidth = 0;
        videoHeight = 0;

        constructor(readonly inStreamContainer: boolean) {
            super();
        }

        get srcObject() {
            return this.#srcObject;
        }

        set srcObject(source: unknown) {
            this.#srcObject = source;
        }

        closest() {
            return this.inStreamContainer ? {} : null;
        }

        receiveFrames(width = 1920, height = 1080) {
            this.videoWidth = width;
            this.videoHeight = height;
            this.dispatchEvent(new Event('loadedmetadata'));
            this.dispatchEvent(new Event('resize'));
        }
    }

    const events: Array<['playing', unknown] | ['stopped']> = [];
    watchStreamVideo(FakeMedia.prototype as unknown as HTMLMediaElement, {
        playing: video => events.push(['playing', video]),
        stopped: () => events.push(['stopped']),
    });

    return { events, streamVideo: () => new FakeMedia(true), otherVideo: () => new FakeMedia(false) };
}

describe("watchStreamVideo", () => {
    test("fires playing once with the stream video when its frames arrive", () => {
        const { events, streamVideo } = setup();
        const video = streamVideo();
        const source = mediaStream('video', 'audio');
        video.srcObject = source;
        expect(video.srcObject).toBe(source);
        expect(events).toEqual([]);

        video.receiveFrames();
        video.dispatchEvent(new Event('loadedmetadata'));
        video.receiveFrames(1280, 720);

        expect(events).toEqual([['playing', video]]);
    });

    test("waits for the stream video to have dimensions", () => {
        const { events, streamVideo } = setup();
        const video = streamVideo();
        video.srcObject = mediaStream('video');
        video.dispatchEvent(new Event('loadedmetadata'));
        expect(events).toEqual([]);

        video.videoWidth = 1920;
        video.dispatchEvent(new Event('resize'));

        expect(events).toEqual([['playing', video]]);
    });

    test("ignores videos outside the stream container and audio-only streams", () => {
        const { events, streamVideo, otherVideo } = setup();
        const camera = otherVideo();
        camera.srcObject = mediaStream('video');
        camera.receiveFrames();

        const audio = streamVideo();
        audio.srcObject = mediaStream('audio');
        audio.receiveFrames();

        expect(events).toEqual([]);
    });

    test("fires stopped when the stream video's source is cleared, then playing again for the next stream", () => {
        const { events, streamVideo } = setup();
        const first = streamVideo();
        first.srcObject = mediaStream('video');
        first.receiveFrames();
        first.srcObject = null;
        first.srcObject = null;
        expect(events).toEqual([['playing', first], ['stopped']]);

        const second = streamVideo();
        second.srcObject = mediaStream('video');
        second.receiveFrames();

        expect(events).toEqual([['playing', first], ['stopped'], ['playing', second]]);
    });

    test("a new stream video replaces one whose source was never cleared", () => {
        const { events, streamVideo } = setup();
        const first = streamVideo();
        first.srcObject = mediaStream('video');
        first.receiveFrames();

        const second = streamVideo();
        second.srcObject = mediaStream('video');
        second.receiveFrames();
        first.srcObject = null;

        expect(events).toEqual([['playing', first], ['stopped'], ['playing', second]]);
    });
});
