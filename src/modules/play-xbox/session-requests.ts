import type { StreamResolution } from "@/enums/pref-values";
import { generateMsDeviceInfo, getOsNameFromResolution, updateIceCandidates } from "@utils/stream-overrides";

export type SessionKind = 'cloud' | 'home';
export type SessionEndpoint = 'play' | 'configuration' | 'ice';

const SITE_HOST = 'play.xbox.com';
const SESSION_ENDPOINTS: Array<[SessionEndpoint, string, (kind: SessionKind) => RegExp]> = [
    ['play', 'POST', kind => new RegExp(`/sessions/${kind}/play$`)],
    ['configuration', 'GET', kind => new RegExp(`/sessions/${kind}/[^/]+/configuration$`)],
    ['ice', 'GET', kind => new RegExp(`/sessions/${kind}/[^/]+/ice$`)],
];

export function sessionEndpointOf(kind: SessionKind, input: RequestInfo | URL, init?: RequestInit): SessionEndpoint | null {
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const path = (input instanceof Request ? input.url : String(input)).split('?')[0];
    return SESSION_ENDPOINTS.find(([, endpointMethod, pattern]) => method === endpointMethod && pattern(kind).test(path))?.[0] ?? null;
}

export function rebuilt(response: Response, body: object) {
    return new Response(JSON.stringify(body), { status: response.status, statusText: response.statusText, headers: response.headers });
}

export async function withPlaySettings(request: Request, { resolution, locale = 'default' }: { resolution: StreamResolution, locale?: string }) {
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

export async function withIceCandidates(response: Response, options: Parameters<typeof updateIceCandidates>[1]) {
    const text = await response.clone().text();
    if (!response.ok || !text) {
        return response;
    }

    const ice = JSON.parse(text);
    if (!ice.exchangeResponse) {
        return response;
    }

    ice.exchangeResponse = JSON.stringify(updateIceCandidates(JSON.parse(ice.exchangeResponse), options));
    return rebuilt(response, ice);
}
