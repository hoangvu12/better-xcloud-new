const STREAM_MEDIA_CONTAINER = '#game-stream [data-testid=media-container]';

type StreamVideoListener = {
    playing(video: HTMLVideoElement): void,
    stopped(): void,
};

function hasVideoTrack(source: unknown): boolean {
    return typeof (source as MediaStream | null)?.getVideoTracks === 'function' && (source as MediaStream).getVideoTracks().length > 0;
}

export function watchStreamVideo(mediaPrototype: HTMLMediaElement, listener: StreamVideoListener) {
    const srcObject = Object.getOwnPropertyDescriptor(mediaPrototype, 'srcObject');
    if (!srcObject?.set) {
        throw new Error('HTMLMediaElement.prototype.srcObject has no setter');
    }

    let current: HTMLVideoElement | null = null;

    const stop = () => {
        if (current) {
            current = null;
            listener.stopped();
        }
    };

    const start = (e: Event) => {
        const video = e.target as HTMLVideoElement;
        if (video === current || !video.videoWidth || !hasVideoTrack(video.srcObject)) {
            return;
        }

        stop();
        current = video;
        listener.playing(video);
    };

    Object.defineProperty(mediaPrototype, 'srcObject', {
        ...srcObject,
        set(this: HTMLMediaElement, source: MediaProvider | null) {
            srcObject.set!.call(this, source);
            if (!hasVideoTrack(source)) {
                this === current && stop();
            } else if (this.closest(STREAM_MEDIA_CONTAINER)) {
                this.addEventListener('loadedmetadata', start);
                this.addEventListener('resize', start);
            }
        },
    });
}
