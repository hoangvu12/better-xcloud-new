import type { StreamResolution } from "@/enums/pref-values";
import { sessionEndpointOf, withIceCandidates, withPlaySettings, type SessionEndpoint } from "./session-requests";

export type RemotePlaySettings = {
    resolution: StreamResolution,
    preferIpv6: boolean,
};

const CONSOLE_EXTRA_PORT = 9002;
const CONSOLE_ADDRESS_FIELDS = [['ipAddress', 'port'], ['ipV4Address', 'ipV4Port'], ['ipV6Address', 'ipV6Port']];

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

export function remotePlayFetch(nativeFetch: typeof fetch, settingsNow: () => RemotePlaySettings, onRewrite: (endpoint: SessionEndpoint, rewritten: object) => void): typeof fetch {
    let consoleAddrs: RemotePlayConsoleAddresses = {};

    return async function (input: RequestInfo | URL, init?: RequestInit) {
        const endpoint = sessionEndpointOf('home', input, init);
        if (!endpoint) {
            return nativeFetch(input, init);
        }

        if (endpoint === 'play') {
            const request = await withPlaySettings(new Request(input, init), settingsNow());
            onRewrite(endpoint, (await request.clone().json()).settings);
            return nativeFetch(request);
        }

        const response = await nativeFetch(input, init);
        if (endpoint === 'configuration') {
            const text = await response.clone().text();
            if (response.ok && text) {
                consoleAddrs = consoleAddressesOf(JSON.parse(text).serverDetails);
                onRewrite(endpoint, consoleAddrs);
            }

            return response;
        }

        const rewritten = await withIceCandidates(response, { preferIpv6Server: settingsNow().preferIpv6, consoleAddrs });
        rewritten !== response && onRewrite(endpoint, JSON.parse((await rewritten.clone().json()).exchangeResponse));
        return rewritten;
    } as typeof fetch;
}
