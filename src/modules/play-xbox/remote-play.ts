import type { StreamResolution } from "@/enums/pref-values";
import { generateMsDeviceInfo, getOsNameFromResolution, updateIceCandidates } from "@utils/stream-overrides";

export type RemotePlaySettings = {
    resolution: StreamResolution,
    preferIpv6: boolean,
};

type HomeEndpoint = 'play' | 'configuration' | 'ice';

const SITE_HOST = 'play.xbox.com';
const CONSOLE_EXTRA_PORT = 9002;
const CONSOLE_ADDRESS_FIELDS = [['ipAddress', 'port'], ['ipV4Address', 'ipV4Port'], ['ipV6Address', 'ipV6Port']];
const HOME_ENDPOINTS: Array<[HomeEndpoint, string, RegExp]> = [
    ['play', 'POST', /\/sessions\/home\/play$/],
    ['configuration', 'GET', /\/sessions\/home\/[^/]+\/configuration$/],
    ['ice', 'GET', /\/sessions\/home\/[^/]+\/ice$/],
];

function homeEndpointOf(method: string, url: string): HomeEndpoint | null {
    const path = url.split('?')[0];
    return HOME_ENDPOINTS.find(([, endpointMethod, pattern]) => method.toUpperCase() === endpointMethod && pattern.test(path))?.[0] ?? null;
}

async function withResolution(request: Request, resolution: StreamResolution) {
    const osName = getOsNameFromResolution(resolution);
    const body = await request.clone().json();
    body.settings.osName = osName;

    const headers = new Headers(request.headers);
    headers.set('x-ms-device-info', JSON.stringify(generateMsDeviceInfo(osName, SITE_HOST)));

    return new Request(request, { body: JSON.stringify(body), headers });
}

function consoleAddressesOf(serverDetails: Record<string, any>): RemotePlayConsoleAddresses {
    const addresses: RemotePlayConsoleAddresses = {};
    for (const [addressField, portField] of CONSOLE_ADDRESS_FIELDS) {
        const address = serverDetails[addressField]?.replace(/^\[(.*)\]$/, '$1');
        if (address) {
            addresses[address] = Array.from(new Set([serverDetails[portField], CONSOLE_EXTRA_PORT].filter(Boolean)));
        }
    }

    return addresses;
}

export function remotePlayFetch(nativeFetch: typeof fetch, settingsNow: () => RemotePlaySettings, onRewrite: (endpoint: HomeEndpoint, rewritten: object) => void): typeof fetch {
    let consoleAddrs: RemotePlayConsoleAddresses = {};

    return async function (input: RequestInfo | URL, init?: RequestInit) {
        const url = input instanceof Request ? input.url : String(input);
        const endpoint = homeEndpointOf(init?.method ?? (input instanceof Request ? input.method : 'GET'), url);
        if (!endpoint) {
            return nativeFetch(input, init);
        }

        if (endpoint === 'play') {
            const request = await withResolution(new Request(input, init), settingsNow().resolution);
            onRewrite(endpoint, (await request.clone().json()).settings);
            return nativeFetch(request);
        }

        const response = await nativeFetch(input, init);
        const text = await response.clone().text();
        if (!response.ok || !text) {
            return response;
        }

        const body = JSON.parse(text);
        if (endpoint === 'configuration') {
            consoleAddrs = consoleAddressesOf(body.serverDetails);
            onRewrite(endpoint, consoleAddrs);
            return response;
        }

        if (!body.exchangeResponse) {
            return response;
        }

        const candidates = updateIceCandidates(JSON.parse(body.exchangeResponse), { preferIpv6Server: settingsNow().preferIpv6, consoleAddrs });
        body.exchangeResponse = JSON.stringify(candidates);
        onRewrite(endpoint, candidates);
        return new Response(JSON.stringify(body), { status: response.status, statusText: response.statusText, headers: response.headers });
    } as typeof fetch;
}
