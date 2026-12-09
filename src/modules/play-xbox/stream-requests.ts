import type { StreamResolution } from "@/enums/pref-values";
import { generateMsDeviceInfo, getOsNameFromResolution, overrideInputAndAudio, updateIceCandidates, type InputAndAudioOverrides } from "@utils/stream-overrides";

export type StreamRequestSettings = InputAndAudioOverrides & {
    resolution: StreamResolution,
    locale: string,
    preferIpv6: boolean,
    pollGamepadsIntervalMs: number,
};

type CloudEndpoint = 'play' | 'configuration' | 'ice';

const SITE_HOST = 'play.xbox.com';
const CLOUD_ENDPOINTS: Array<[CloudEndpoint, string, RegExp]> = [
    ['play', 'POST', /\/sessions\/cloud\/play$/],
    ['configuration', 'GET', /\/sessions\/(?:cloud|home)\/[^/]+\/configuration$/],
    ['ice', 'GET', /\/sessions\/cloud\/[^/]+\/ice$/],
];

const REWRITTEN_PART: Record<CloudEndpoint, (body: any) => object> = {
    play: body => body.settings,
    configuration: body => JSON.parse(body.clientStreamingConfigOverrides),
    ice: body => JSON.parse(body.exchangeResponse),
};

function cloudEndpointOf(method: string, url: string): CloudEndpoint | null {
    const path = url.split('?')[0];
    return CLOUD_ENDPOINTS.find(([, endpointMethod, pattern]) => method.toUpperCase() === endpointMethod && pattern.test(path))?.[0] ?? null;
}

function rebuilt(response: Response, body: object) {
    return new Response(JSON.stringify(body), { status: response.status, statusText: response.statusText, headers: response.headers });
}

async function withPlaySettings(request: Request, { resolution, locale }: StreamRequestSettings) {
    const body = await request.clone().json();
    const headers = new Headers(request.headers);

    if (resolution !== 'auto') {
        const osName = getOsNameFromResolution(resolution);
        headers.set('x-ms-device-info', JSON.stringify(generateMsDeviceInfo(osName, SITE_HOST)));
        body.settings.osName = osName;
    }

    if (locale !== 'default') {
        body.settings.locale = locale;
    }

    return new Request(request, { body: JSON.stringify(body), headers });
}

async function withConfigurationOverrides(response: Response, settings: StreamRequestSettings) {
    const text = await response.clone().text();
    if (!response.ok || !text) {
        return response;
    }

    const configuration = JSON.parse(text);
    const overrides = JSON.parse(configuration.clientStreamingConfigOverrides || '{}') || {};
    overrideInputAndAudio(overrides, settings);
    overrides.inputConfiguration.offloadGamepadInputToWorker = false;
    overrides.inputConfiguration.pollGamepadsIntervalMs = settings.pollGamepadsIntervalMs;
    configuration.clientStreamingConfigOverrides = JSON.stringify(overrides);

    return rebuilt(response, configuration);
}

async function withIpv6First(response: Response) {
    const text = await response.clone().text();
    if (!response.ok || !text) {
        return response;
    }

    const ice = JSON.parse(text);
    if (!ice.exchangeResponse) {
        return response;
    }

    ice.exchangeResponse = JSON.stringify(updateIceCandidates(JSON.parse(ice.exchangeResponse), { preferIpv6Server: true }));
    return rebuilt(response, ice);
}

export function streamRequestFetch(nativeFetch: typeof fetch, settingsNow: () => StreamRequestSettings, onRewrite: (endpoint: CloudEndpoint, rewritten: object) => void): typeof fetch {
    return async function (input: RequestInfo | URL, init?: RequestInit) {
        const url = input instanceof Request ? input.url : String(input);
        const endpoint = cloudEndpointOf(init?.method ?? (input instanceof Request ? input.method : 'GET'), url);
        if (!endpoint) {
            return nativeFetch(input, init);
        }

        const settings = settingsNow();
        if (endpoint === 'play') {
            const request = await withPlaySettings(new Request(input, init), settings);
            onRewrite(endpoint, REWRITTEN_PART[endpoint](await request.clone().json()));
            return nativeFetch(request);
        }

        const response = await nativeFetch(input, init);
        if (endpoint === 'ice' && !settings.preferIpv6) {
            return response;
        }

        const rewritten = await (endpoint === 'configuration' ? withConfigurationOverrides(response, settings) : withIpv6First(response));
        rewritten !== response && onRewrite(endpoint, REWRITTEN_PART[endpoint](await rewritten.clone().json()));
        return rewritten;
    } as typeof fetch;
}
