import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { StreamResolution } from "@/enums/pref-values";
import { RECORDINGS_DIR } from "../../../scripts/snapshot/recordings";
import type { Exchange, Recording } from "./recorder";
import { remotePlayFetch, type RemotePlaySettings } from "./remote-play";

const HOME = 'https://uks.core.gssv-play-prodxhome.xboxlive.com/v5/sessions/home';
const SESSION = `${HOME}/00000000-0000-0000-0000-000000000000`;
const CONSOLE_ID = 'F4000000000000AB';

async function recorded(endpoint: string, method: string): Promise<Exchange> {
    const recording: Recording = JSON.parse(await readFile(join(RECORDINGS_DIR, `${endpoint}.json`), 'utf8'));
    return recording.exchanges.find(exchange => exchange.method === method && exchange.responseBody)!;
}

async function homePlayRequest() {
    const cloudPlay = await recorded('cloud-play', 'POST');
    const body = JSON.parse(cloudPlay.requestBody!);
    return new Request(`${HOME}/play`, {
        method: 'POST',
        headers: cloudPlay.requestHeaders,
        body: JSON.stringify({ ...body, titleId: '', serverId: CONSOLE_ID }),
    });
}

function server(responses: Record<string, string>) {
    const received: Request[] = [];
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        received.push(request);
        return new Response(responses[request.url] ?? '{}', { status: request.url in responses ? 200 : 202 });
    }) as typeof globalThis.fetch;

    return { fetch, received };
}

function remotePlay(responses: Record<string, string>, settings: RemotePlaySettings) {
    const { fetch, received } = server(responses);
    return { fetch: remotePlayFetch(fetch, () => settings, () => {}), received };
}

async function iceCandidates(response: Response): Promise<string[]> {
    return JSON.parse((await response.json()).exchangeResponse).map((item: { candidate: string }) => item.candidate);
}

describe("remotePlayFetch", () => {
    test.each([
        [StreamResolution.DIM_720P, 'android'],
        [StreamResolution.DIM_1080P, 'windows'],
        [StreamResolution.DIM_1080P_HQ, 'tizen'],
    ])("the home play request carries the %s Remote Play resolution as os %s", async (resolution, osName) => {
        const { fetch, received } = remotePlay({}, { resolution, preferIpv6: false });
        const original = await homePlayRequest();
        const originalBody = await original.clone().json();

        await fetch(original);

        const sent = received[0];
        const body = await sent.json();
        expect(sent.url).toBe(`${HOME}/play`);
        expect(sent.method).toBe('POST');
        expect(body).toEqual({ ...originalBody, settings: { ...originalBody.settings, osName } });
        expect(JSON.parse(sent.headers.get('x-ms-device-info')!).dev.os.name).toBe(osName);
        expect(JSON.parse(sent.headers.get('x-ms-device-info')!).appInfo.env.clientAppId).toBe('play.xbox.com');
        expect(sent.headers.get('content-type')).toBe('application/json; charset=utf-8');
    });

    test("cloud stream requests reach the server untouched", async () => {
        const cloudPlay = await recorded('cloud-play', 'POST');
        const { fetch, received } = remotePlay({}, { resolution: StreamResolution.DIM_720P, preferIpv6: true });

        await fetch(cloudPlay.url, { method: 'POST', headers: cloudPlay.requestHeaders, body: cloudPlay.requestBody });

        expect(await received[0].text()).toBe(cloudPlay.requestBody!);
        expect(received[0].headers.get('x-ms-device-info')).toBe(cloudPlay.requestHeaders['x-ms-device-info']);
    });

    test.each([
        [false, ['13.104.109.72 1063', '2603:1040:C04:12::C0A8:29 9002']],
        [true, ['2603:1040:C04:12::C0A8:29 9002', '13.104.109.72 1063']],
    ])("with IPv6 preferred %p the site receives the ICE candidates in that order plus the console's own addresses", async (preferIpv6, order) => {
        const configuration = await recorded('configuration', 'GET');
        const ice = await recorded('ice', 'GET');
        const { fetch } = remotePlay({
            [`${SESSION}/configuration`]: configuration.responseBody,
            [`${SESSION}/ice`]: ice.responseBody,
        }, { resolution: StreamResolution.DIM_1080P, preferIpv6 });

        const configurationResponse = await fetch(`${SESSION}/configuration`, { method: 'GET' });
        expect(await configurationResponse.text()).toBe(configuration.responseBody);

        const candidates = await iceCandidates(await fetch(`${SESSION}/ice`, { method: 'GET' }));
        expect(candidates.slice(0, 2).map(candidate => candidate.split(' ').slice(4, 6).join(' '))).toEqual(order);
        expect(candidates.slice(2)).toEqual([
            'a=candidate:3 1 UDP 1 13.104.109.72 1063 typ host',
            'a=candidate:4 1 UDP 1 13.104.109.72 9002 typ host',
            'a=candidate:5 1 UDP 1 2603:1040:C04:12::C0A8:29 9002 typ host',
            'a=end-of-candidates',
        ]);
    });

    test("an empty ICE poll reaches the site unchanged", async () => {
        const emptyPoll = (async () => new Response(null, { status: 204 })) as unknown as typeof globalThis.fetch;

        const response = await remotePlayFetch(emptyPoll, () => ({ resolution: StreamResolution.DIM_1080P, preferIpv6: true }), () => {})(`${SESSION}/ice`);

        expect(response.status).toBe(204);
        expect(await response.text()).toBe('');
    });
});
