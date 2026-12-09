import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { RECORDINGS_DIR } from "../../../scripts/snapshot/recordings";
import { CodecProfile } from "@/enums/pref-values";
import { rewriteLocalDescriptions, type SdpRewrite } from "@/utils/sdp";
import type { Recording } from "./recorder";

const CHROME_OFFER = [
    'v=0',
    'o=- 4611731400430051336 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    'a=group:BUNDLE 0 1 2',
    'a=extmap-allow-mixed',
    'a=msid-semantic: WMS',
    'm=audio 9 UDP/TLS/RTP/SAVPF 111 63 9 0 8 13 110 126',
    'c=IN IP4 0.0.0.0',
    'a=rtcp:9 IN IP4 0.0.0.0',
    'a=ice-ufrag:fScT',
    'a=ice-pwd:Kq7hQm1yQpZ3fS2nVbT4LwXe',
    'a=ice-options:trickle',
    'a=fingerprint:sha-256 6B:8B:F0:65:5F:78:E2:51:3B:AC:6F:F3:3F:46:1B:35:DC:B8:5F:64:1A:24:C2:43:F0:A1:58:D0:A1:2C:19:08',
    'a=setup:actpass',
    'a=mid:0',
    'a=extmap:1 urn:ietf:params:rtp-hdrext:ssrc-audio-level',
    'a=extmap:2 http://www.webrtc.org/experiments/rtp-hdrext/abs-send-time',
    'a=sendrecv',
    'a=msid:- 00000000-0000-0000-0000-000000000000',
    'a=rtcp-mux',
    'a=rtcp-rsize',
    'a=rtpmap:111 opus/48000/2',
    'a=rtcp-fb:111 transport-cc',
    'a=fmtp:111 minptime=10;useinbandfec=1;stereo=1',
    'a=rtpmap:63 red/48000/2',
    'a=fmtp:63 111/111',
    'a=rtpmap:9 G722/8000',
    'a=rtpmap:0 PCMU/8000',
    'a=rtpmap:8 PCMA/8000',
    'a=rtpmap:13 CN/8000',
    'a=rtpmap:110 telephone-event/48000',
    'a=rtpmap:126 telephone-event/8000',
    'a=ssrc:2401537640 cname:Yz6bE1xU3sT0pPLw',
    'm=video 9 UDP/TLS/RTP/SAVPF 96 97 98 99 100 101 102 103 104 105 106 107 108 109 127 125 39 40 45 46 112 113 116 117 118',
    'c=IN IP4 0.0.0.0',
    'a=rtcp:9 IN IP4 0.0.0.0',
    'a=ice-ufrag:fScT',
    'a=ice-pwd:Kq7hQm1yQpZ3fS2nVbT4LwXe',
    'a=ice-options:trickle',
    'a=fingerprint:sha-256 6B:8B:F0:65:5F:78:E2:51:3B:AC:6F:F3:3F:46:1B:35:DC:B8:5F:64:1A:24:C2:43:F0:A1:58:D0:A1:2C:19:08',
    'a=setup:actpass',
    'a=mid:1',
    'a=extmap:14 urn:ietf:params:rtp-hdrext:toffset',
    'a=extmap:2 http://www.webrtc.org/experiments/rtp-hdrext/abs-send-time',
    'a=extmap:13 urn:3gpp:video-orientation',
    'a=recvonly',
    'a=rtcp-mux',
    'a=rtcp-rsize',
    'a=rtpmap:127 H264/90000',
    'a=rtcp-fb:127 goog-remb',
    'a=rtcp-fb:127 transport-cc',
    'a=rtcp-fb:127 ccm fir',
    'a=rtcp-fb:127 nack',
    'a=rtcp-fb:127 nack pli',
    'a=fmtp:127 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=4d001f',
    'a=rtpmap:39 H264/90000',
    'a=fmtp:39 level-asymmetry-allowed=1;packetization-mode=0;profile-level-id=4d001f',
    'a=rtpmap:96 VP8/90000',
    'a=rtpmap:97 rtx/90000',
    'a=fmtp:97 apt=96',
    'a=rtpmap:98 VP9/90000',
    'a=fmtp:98 profile-id=0',
    'a=rtpmap:99 rtx/90000',
    'a=fmtp:99 apt=98',
    'a=rtpmap:100 VP9/90000',
    'a=fmtp:100 profile-id=2',
    'a=rtpmap:101 rtx/90000',
    'a=fmtp:101 apt=100',
    'a=rtpmap:102 H264/90000',
    'a=fmtp:102 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42001f',
    'a=rtpmap:103 rtx/90000',
    'a=fmtp:103 apt=102',
    'a=rtpmap:104 H264/90000',
    'a=fmtp:104 level-asymmetry-allowed=1;packetization-mode=0;profile-level-id=42001f',
    'a=rtpmap:105 rtx/90000',
    'a=fmtp:105 apt=104',
    'a=rtpmap:106 H264/90000',
    'a=fmtp:106 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f',
    'a=rtpmap:107 rtx/90000',
    'a=fmtp:107 apt=106',
    'a=rtpmap:108 H264/90000',
    'a=fmtp:108 level-asymmetry-allowed=1;packetization-mode=0;profile-level-id=42e01f',
    'a=rtpmap:109 rtx/90000',
    'a=fmtp:109 apt=108',
    'a=rtpmap:125 rtx/90000',
    'a=fmtp:125 apt=127',
    'a=rtpmap:40 rtx/90000',
    'a=fmtp:40 apt=39',
    'a=rtpmap:45 AV1/90000',
    'a=fmtp:45 level-idx=5;profile=0;tier=0',
    'a=rtpmap:46 rtx/90000',
    'a=fmtp:46 apt=45',
    'a=rtpmap:112 H264/90000',
    'a=fmtp:112 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=64001f',
    'a=rtpmap:113 rtx/90000',
    'a=fmtp:113 apt=112',
    'a=rtpmap:116 red/90000',
    'a=rtpmap:117 rtx/90000',
    'a=fmtp:117 apt=116',
    'a=rtpmap:118 ulpfec/90000',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    'a=ice-ufrag:fScT',
    'a=ice-pwd:Kq7hQm1yQpZ3fS2nVbT4LwXe',
    'a=ice-options:trickle',
    'a=fingerprint:sha-256 6B:8B:F0:65:5F:78:E2:51:3B:AC:6F:F3:3F:46:1B:35:DC:B8:5F:64:1A:24:C2:43:F0:A1:58:D0:A1:2C:19:08',
    'a=setup:actpass',
    'a=mid:2',
    'a=sctp-port:5000',
    'a=max-message-size:262144',
    '',
].join('\r\n');

async function recordedOffers(): Promise<string[]> {
    const recording: Recording | null = JSON.parse(await readFile(join(RECORDINGS_DIR, 'sdp.json'), 'utf8').catch(() => 'null'));
    return (recording?.exchanges ?? [])
        .filter(exchange => exchange.method === 'POST' && exchange.requestBody)
        .map(exchange => JSON.parse(exchange.requestBody!).sdp as string);
}

const offers: Array<[string, string]> = [
    ['a Chrome offer for the site\'s transceivers', CHROME_OFFER],
    ...(await recordedOffers()).map((sdp, i): [string, string] => [`recorded offer ${i + 1}`, sdp]),
];

function setLocalOffer(sdp: string, rewrite: SdpRewrite): RTCLocalSessionDescriptionInit {
    const received: RTCLocalSessionDescriptionInit[] = [];
    const rtcPrototype = {
        setLocalDescription(description: RTCLocalSessionDescriptionInit) {
            received.push(description);
            return Promise.resolve();
        },
    } as unknown as RTCPeerConnection;

    rewriteLocalDescriptions(rtcPrototype, rewrite);
    rtcPrototype.setLocalDescription({ type: 'offer', sdp });
    return received[0];
}

function mediaSection(sdp: string, media: string): string[] {
    const lines = sdp.split('\r\n');
    const start = lines.findIndex(line => line.startsWith(`m=${media} `));
    const end = lines.findIndex((line, i) => i > start && line.startsWith('m='));
    return lines.slice(start, end === -1 ? undefined : end);
}

function videoPayloadOrder(sdp: string): string[] {
    return mediaSection(sdp, 'video')[0].split(' ').slice(3);
}

function h264PayloadsWithProfile(sdp: string, prefix: string): string[] {
    return [...sdp.matchAll(/a=fmtp:(\d+).*profile-level-id=([0-9a-f]{6})/g)]
        .filter(([, , profile]) => profile.startsWith(prefix))
        .map(([, payload]) => payload);
}

describe.each(offers)("SDP rewriting of %s", (_, offer) => {
    test.each<[CodecProfile, string]>([
        [CodecProfile.HIGH, '4d'],
        [CodecProfile.NORMAL, '42e'],
        [CodecProfile.LOW, '420'],
    ])("codec profile %s puts H.264 profile-level-id %s* first in the video payload order", (codec, prefix) => {
        const original = videoPayloadOrder(offer);
        const preferred = h264PayloadsWithProfile(offer, prefix);
        expect(preferred.length).toBeGreaterThan(0);

        const { type, sdp } = setLocalOffer(offer, { codec, maxVideoBitrateKbps: null });

        expect(type).toBe('offer');
        expect(videoPayloadOrder(sdp!)).toEqual([...preferred, ...original.filter(payload => !preferred.includes(payload))]);
    });

    test("the bitrate cap becomes a b=AS line in the video section only", () => {
        const { sdp } = setLocalOffer(offer, { codec: CodecProfile.DEFAULT, maxVideoBitrateKbps: 5120 });

        expect(mediaSection(sdp!, 'video').filter(line => line.startsWith('b=AS:'))).toEqual(['b=AS:5120']);
        expect(mediaSection(sdp!, 'audio').filter(line => line.startsWith('b='))).toEqual(mediaSection(offer, 'audio').filter(line => line.startsWith('b=')));
        expect(videoPayloadOrder(sdp!)).toEqual(videoPayloadOrder(offer));
    });

    test("codec profile and bitrate cap apply together", () => {
        const { sdp } = setLocalOffer(offer, { codec: CodecProfile.LOW, maxVideoBitrateKbps: 2048 });

        expect(videoPayloadOrder(sdp!).slice(0, h264PayloadsWithProfile(offer, '420').length)).toEqual(h264PayloadsWithProfile(offer, '420'));
        expect(mediaSection(sdp!, 'video')).toContain('b=AS:2048');
    });

    test("the offer is passed through unchanged with the default codec and no cap", () => {
        expect(setLocalOffer(offer, { codec: CodecProfile.DEFAULT, maxVideoBitrateKbps: null }).sdp).toBe(offer);
    });
});
