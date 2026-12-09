export type BoostedAudio = {
    audioContext: AudioContext,
    gainNode: GainNode,
    stop(): void,
};

export type ResumeTrigger = [target: EventTarget, type: string];

const GESTURES = ['pointerdown', 'keydown', 'touchend'];

export function gestureTriggers(target: EventTarget): ResumeTrigger[] {
    return GESTURES.map(type => [target, type]);
}

export function resumeOnTriggers(audioContext: AudioContext, triggers: ResumeTrigger[]): () => void {
    const resume = () => {
        audioContext.state !== 'running' && audioContext.resume().catch(() => {});
    };

    triggers.forEach(([target, type]) => target.addEventListener(type, resume, true));
    resume();
    return () => triggers.forEach(([target, type]) => target.removeEventListener(type, resume, true));
}

function carriesAudio($media: HTMLMediaElement): $media is HTMLMediaElement & { srcObject: MediaStream } {
    return $media.srcObject instanceof MediaStream && $media.srcObject.getAudioTracks().length > 0;
}

export function boostStreamAudio($mediaContainer: Element, volume: number, resumeTriggers: ResumeTrigger[]): BoostedAudio | null {
    const $media = Array.from($mediaContainer.querySelectorAll<HTMLMediaElement>('audio, video')).find(carriesAudio);
    if (!$media) {
        return null;
    }

    const audioContext = new AudioContext({ latencyHint: 0 });
    const gainNode = audioContext.createGain();
    gainNode.gain.value = volume / 100;
    audioContext.createMediaStreamSource($media.srcObject).connect(gainNode).connect(audioContext.destination);

    const muteWhileRunning = () => $media.muted = audioContext.state === 'running';
    audioContext.addEventListener('statechange', muteWhileRunning);
    muteWhileRunning();
    const stopResuming = resumeOnTriggers(audioContext, resumeTriggers);

    return {
        audioContext,
        gainNode,
        stop() {
            stopResuming();
            audioContext.removeEventListener('statechange', muteWhileRunning);
            $media.muted = false;
            audioContext.close();
        },
    };
}
