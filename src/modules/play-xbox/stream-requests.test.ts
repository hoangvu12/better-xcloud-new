import { describe, expect, test } from "bun:test";
import type { StreamResolution } from "@/enums/pref-values";
import type { Exchange } from "./recorder";
import { streamRequestFetch, type StreamRequestSettings } from "./stream-requests";
import cloudPlay from "./recordings/cloud-play.json";
import configuration from "./recordings/configuration.json";
import ice from "./recordings/ice.json";

const PLAY = cloudPlay.exchanges[0] as Exchange;
const CONFIGURATION = configuration.exchanges[0] as Exchange;
const ICE_CANDIDATES = ice.exchanges.find(exchange => exchange.method === 'GET' && exchange.status === 200) as Exchange;
const ICE_PENDING = ice.exchanges.find(exchange => exchange.status === 204) as Exchange;
const ICE_OFFER = ice.exchanges.find(exchange => exchange.method === 'POST') as Exchange;

const SITE_DEFAULTS: StreamRequestSettings = {
    resolution: 'auto' as StreamResolution,
    locale: 'default',
    preferIpv6: false,
    pollGamepadsIntervalMs: 4,
    nativeMkb: null,
    touch: false,
    mic: false,
    localCoOp: false,
};

function replaying(exchange: Exchange) {
    const received: Request[] = [];
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        received.push(new Request(input, init));
        return new Response(exchange.responseBody || null, { status: exchange.status, statusText: 'Recorded', headers: { 'Content-Type': 'application/json', 'MS-CV': 'cv.1' } });
    }) as typeof globalThis.fetch;

    return { fetch, received };
}

function send(exchange: Exchange, settings: Partial<StreamRequestSettings>) {
    const server = replaying(exchange);
    const response = streamRequestFetch(server.fetch, () => ({ ...SITE_DEFAULTS, ...settings }), () => {})(exchange.url, {
        method: exchange.method,
        headers: exchange.requestHeaders,
        body: exchange.requestBody,
    });

    return { response, received: server.received };
}

describe("play request", () => {
    test.each([
        ['720p', 'android'],
        ['1080p', 'windows'],
        ['1080p-hq', 'tizen'],
    ])("forced %s reaches the server as %s device info in the header and body, with the locale override", async (resolution, osName) => {
        const { response, received } = send(PLAY, { resolution: resolution as StreamResolution, locale: 'vi-VN' });
        await response;

        const recorded = JSON.parse(PLAY.requestBody!);
        expect(await received[0].json()).toEqual({ ...recorded, settings: { ...recorded.settings, osName, locale: 'vi-VN' } });
        expect(JSON.parse(received[0].headers.get('x-ms-device-info')!)).toMatchObject({
            appInfo: { env: { clientAppId: 'play.xbox.com', clientAppType: 'browser' } },
            dev: { os: { name: osName }, displayInfo: { dimensions: { widthInPixels: 4096, heightInPixels: 2160 } } },
        });
        expect(received[0].headers.get('content-type')).toBe('application/json; charset=utf-8');
        expect(received[0].method).toBe('POST');
    });

    test("with no resolution or locale set, the server gets the site's request as recorded", async () => {
        const { response, received } = send(PLAY, {});

        expect((await response).status).toBe(202);
        expect(await received[0].text()).toBe(PLAY.requestBody!);
        expect(received[0].headers.get('x-ms-device-info')).toBe(PLAY.requestHeaders['x-ms-device-info']);
    });
});

describe("configuration response", () => {
    const RECORDED = JSON.parse(CONFIGURATION.responseBody);
    const RECORDED_OVERRIDES = JSON.parse(RECORDED.clientStreamingConfigOverrides);

    async function siteReceives(settings: Partial<StreamRequestSettings>) {
        const response = await send(CONFIGURATION, settings).response;
        const body = JSON.parse(await response.text());
        return { response, body, overrides: JSON.parse(body.clientStreamingConfigOverrides) };
    }

    test("keeps gamepad input on the main thread at the set polling interval, with vibration, native keyboard-and-mouse, touch and mic on", async () => {
        const { response, body, overrides } = await siteReceives({ pollGamepadsIntervalMs: 8, nativeMkb: true, touch: true, mic: true });

        expect(response.status).toBe(200);
        expect(response.headers.get('MS-CV')).toBe('cv.1');
        expect({ ...body, clientStreamingConfigOverrides: undefined }).toEqual({ ...RECORDED, clientStreamingConfigOverrides: undefined });
        expect(overrides).toEqual({
            ...RECORDED_OVERRIDES,
            inputConfiguration: {
                ...RECORDED_OVERRIDES.inputConfiguration,
                enableVibration: true,
                offloadGamepadInputToWorker: false,
                pollGamepadsIntervalMs: 8,
                enableMouseInput: true,
                enableKeyboardInput: true,
                enableTouchInput: true,
                maxTouchPoints: 10,
            },
            audioConfiguration: { enableMicrophone: true },
        });
    });

    test("native keyboard-and-mouse forced off, touch and mic left to the site", async () => {
        const { overrides } = await siteReceives({ nativeMkb: false });

        expect(overrides).toEqual({
            ...RECORDED_OVERRIDES,
            inputConfiguration: {
                ...RECORDED_OVERRIDES.inputConfiguration,
                enableVibration: true,
                offloadGamepadInputToWorker: false,
                pollGamepadsIntervalMs: 4,
                enableMouseInput: false,
                enableKeyboardInput: false,
            },
        });
    });

    test("with local co-op on, the site's unreliable input is switched off", async () => {
        const { overrides } = await siteReceives({ localCoOp: true });

        expect(RECORDED_OVERRIDES.inputConfiguration.useUnreliableInput).toBe(true);
        expect(overrides).toEqual({
            ...RECORDED_OVERRIDES,
            inputConfiguration: {
                ...RECORDED_OVERRIDES.inputConfiguration,
                enableVibration: true,
                offloadGamepadInputToWorker: false,
                pollGamepadsIntervalMs: 4,
                useUnreliableInput: false,
            },
        });
    });

    test("native keyboard-and-mouse left to the site leaves its input flags out", async () => {
        const { overrides } = await siteReceives({ nativeMkb: null });

        expect(overrides.inputConfiguration).not.toHaveProperty('enableMouseInput');
        expect(overrides.inputConfiguration).not.toHaveProperty('enableKeyboardInput');
    });

    test("a Remote Play session's configuration keeps gamepad input on the main thread at the set polling interval, with vibration", async () => {
        const homeConfiguration = { ...CONFIGURATION, url: 'https://uks.core.gssv-play-prodxhome.xboxlive.com/v5/sessions/home/00000000-0000-0000-0000-000000000000/configuration' };
        const response = await send(homeConfiguration, { pollGamepadsIntervalMs: 8 }).response;
        const body = JSON.parse(await response.text());

        expect({ ...body, clientStreamingConfigOverrides: undefined }).toEqual({ ...RECORDED, clientStreamingConfigOverrides: undefined });
        expect(JSON.parse(body.clientStreamingConfigOverrides)).toEqual({
            ...RECORDED_OVERRIDES,
            inputConfiguration: {
                ...RECORDED_OVERRIDES.inputConfiguration,
                enableVibration: true,
                offloadGamepadInputToWorker: false,
                pollGamepadsIntervalMs: 8,
            },
        });
    });

    test("a failed configuration request reaches the site untouched", async () => {
        const response = await send({ ...CONFIGURATION, status: 503, responseBody: '{"code":"Unavailable"}' }, { mic: true }).response;

        expect(response.status).toBe(503);
        expect(await response.text()).toBe('{"code":"Unavailable"}');
    });
});

describe("ICE candidates", () => {
    test("with IPv6 preferred, the server's IPv6 candidate comes first at top priority", async () => {
        const response = await send(ICE_CANDIDATES, { preferIpv6: true }).response;
        const body = JSON.parse(await response.text());

        expect(body.errorDetails).toBeNull();
        expect(JSON.parse(body.exchangeResponse).map((candidate: { candidate: string }) => candidate.candidate)).toEqual([
            'a=candidate:1 1 UDP 2130706431 2603:1040:C04:12::C0A8:29 9002 typ host ',
            'a=candidate:2 1 UDP 1 13.104.109.72 1063 typ host ',
            'a=end-of-candidates',
        ]);
    });

    test("without the IPv6 preference, the candidates reach the site as the server sent them", async () => {
        const response = await send(ICE_CANDIDATES, {}).response;

        expect(await response.text()).toBe(ICE_CANDIDATES.responseBody);
    });

    test.each([
        ['no candidates yet', ICE_PENDING],
        ['an exchange still in progress', { ...ICE_CANDIDATES, responseBody: '{"exchangeResponse":null,"errorDetails":{"code":"ConnectionExchangeInProgress"}}' }],
    ])("with IPv6 preferred, %s reaches the site untouched", async (_, exchange) => {
        const response = await send(exchange, { preferIpv6: true }).response;

        expect(response.status).toBe(exchange.status);
        expect(await response.text()).toBe(exchange.responseBody);
    });
});

describe("other requests", () => {
    test.each<[string, string, string]>([
        ["the site's own ICE candidates", ICE_OFFER.url, 'POST'],
        ['a Remote Play session', 'https://uks.core.gssv-play-prod.xboxlive.com/v5/sessions/home/play', 'POST'],
        ['a wait time', 'https://sia.core.gssv-play-prod.xboxlive.com/v1/waittime/ALBIONONLINE', 'GET'],
    ])("%s passes through untouched", async (_, url, method) => {
        const passed: Array<[RequestInfo | URL, RequestInit | undefined]> = [];
        const native = (async (input: RequestInfo | URL, init?: RequestInit) => {
            passed.push([input, init]);
            return new Response('{"exchangeResponse":"[]"}');
        }) as typeof fetch;
        const request = new Request(url, { method, body: method === 'POST' ? '{"settings":{}}' : null });
        const rewrites: string[] = [];

        const response = await streamRequestFetch(native, () => ({ ...SITE_DEFAULTS, resolution: '1080p' as StreamResolution, preferIpv6: true, mic: true }), endpoint => rewrites.push(endpoint))(request);

        expect(passed).toEqual([[request, undefined]]);
        expect(request.bodyUsed).toBe(false);
        expect(await response.text()).toBe('{"exchangeResponse":"[]"}');
        expect(rewrites).toEqual([]);
    });
});
