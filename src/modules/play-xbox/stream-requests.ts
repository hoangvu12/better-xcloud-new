import type { StreamResolution } from "@/enums/pref-values";
import { overrideInputAndAudio, type InputAndAudioOverrides } from "@utils/stream-overrides";
import { rebuilt, sessionEndpointOf, withIceCandidates, withPlaySettings, type SessionEndpoint } from "./session-requests";

export type StreamRequestSettings = InputAndAudioOverrides & {
    resolution: StreamResolution,
    locale: string,
    preferIpv6: boolean,
    pollGamepadsIntervalMs: number,
};

const REWRITTEN_PART: Record<SessionEndpoint, (body: any) => object> = {
    play: body => body.settings,
    configuration: body => JSON.parse(body.clientStreamingConfigOverrides),
    ice: body => JSON.parse(body.exchangeResponse),
};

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

export function streamRequestFetch(nativeFetch: typeof fetch, settingsNow: () => StreamRequestSettings, onRewrite: (endpoint: SessionEndpoint, rewritten: object) => void): typeof fetch {
    return async function (input: RequestInfo | URL, init?: RequestInit) {
        const endpoint = sessionEndpointOf('cloud', input, init) ?? (sessionEndpointOf('home', input, init) === 'configuration' ? 'configuration' : null);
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

        const rewritten = await (endpoint === 'configuration' ? withConfigurationOverrides(response, settings) : withIceCandidates(response, { preferIpv6Server: true }));
        rewritten !== response && onRewrite(endpoint, REWRITTEN_PART[endpoint](await rewritten.clone().json()));
        return rewritten;
    } as typeof fetch;
}
