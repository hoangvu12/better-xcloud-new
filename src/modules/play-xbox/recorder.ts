import { scrub } from "./scrub";

export type Endpoint = 'login' | 'cloud-play' | 'home-play' | 'configuration' | 'sdp' | 'ice' | 'waittime';

export type Exchange = {
    endpoint: Endpoint,
    method: string,
    url: string,
    status: number,
    requestHeaders: Record<string, string>,
    requestBody: string | null,
    responseBody: string,
};

export type Recording = {
    site: { version: string, commit: string },
    exchanges: Exchange[],
};

const RECORDED_REQUEST_HEADERS = ['content-type', 'x-ms-device-info', 'x-gssv-client', 'x-gssv-routing'];

const ENDPOINT_PATHS: Array<[Endpoint, RegExp]> = [
    ['login', /\/v2\/login\/user$/],
    ['cloud-play', /\/sessions\/cloud\/play$/],
    ['home-play', /\/sessions\/home\/play$/],
    ['configuration', /\/sessions\/.+\/configuration$/],
    ['sdp', /\/sessions\/.+\/sdp$/],
    ['ice', /\/sessions\/.+\/ice$/],
    ['waittime', /\/v1\/waittime\/[^/]+$/],
];

function endpointOf(url: string): Endpoint | null {
    const withoutQuery = url.split('?')[0];
    return ENDPOINT_PATHS.find(([, pattern]) => pattern.test(withoutQuery))?.[0] ?? null;
}

export function recordingFetch(nativeFetch: typeof fetch, onExchange: (exchange: Exchange) => void): typeof fetch {
    return async function (input: RequestInfo | URL, init?: RequestInit) {
        const url = input instanceof Request ? input.url : String(input);
        const endpoint = endpointOf(url);
        if (!endpoint) {
            return nativeFetch(input, init);
        }

        const request = input instanceof Request ? input.clone() : new Request(input, init);
        const requestBody = await request.text() || null;
        const response = await nativeFetch(input, init);

        onExchange({
            endpoint,
            method: request.method,
            url: scrub(url),
            status: response.status,
            requestHeaders: Object.fromEntries(RECORDED_REQUEST_HEADERS
                .filter(name => request.headers.has(name))
                .map(name => [name, scrub(request.headers.get(name)!)])),
            requestBody: requestBody === null ? null : scrub(requestBody),
            responseBody: scrub(await response.clone().text()),
        });

        return response;
    } as typeof fetch;
}
