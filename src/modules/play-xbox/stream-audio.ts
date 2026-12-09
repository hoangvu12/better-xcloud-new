export type BoostedAudio = {
    audioContext: AudioContext,
    gainNode: GainNode,
    stop(): void,
};

function carriesAudio($media: HTMLMediaElement): $media is HTMLMediaElement & { srcObject: MediaStream } {
    return $media.srcObject instanceof MediaStream && $media.srcObject.getAudioTracks().length > 0;
}

export function boostStreamAudio($mediaContainer: Element, volume: number): BoostedAudio | null {
    const $media = Array.from($mediaContainer.querySelectorAll<HTMLMediaElement>('audio, video')).find(carriesAudio);
    if (!$media) {
        return null;
    }

    const audioContext = new AudioContext({ latencyHint: 0 });
    const gainNode = audioContext.createGain();
    gainNode.gain.value = volume / 100;
    audioContext.createMediaStreamSource($media.srcObject).connect(gainNode).connect(audioContext.destination);

    let playing = true;
    audioContext.resume().then(() => $media.muted = playing);

    return {
        audioContext,
        gainNode,
        stop() {
            playing = false;
            $media.muted = false;
            audioContext.close();
        },
    };
}
