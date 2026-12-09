import { SERVER_EXTRA_INFO } from "@/enums/server-regions";
import { withIpTerritory } from "./territory";

export type RegionSettings = {
    bypassIp: string | null,
    preferredRegion: string,
    ipTerritory: string | null,
};

const EXPERIMENTATION_URLS = ['https://gears.xboxservices.com/Assignments/experimentation', 'https://emerald.xboxservices.com/xboxcomfd/experimentation'];

type LoginRegion = Pick<ServerRegion, 'name' | 'baseUri' | 'isDefault'>;

export function isCloudLogin(url: string) {
    return url.split('?')[0].endsWith('/v2/login/user') && !url.startsWith('https://xhome.');
}

function serverList(regions: LoginRegion[]): Record<string, ServerRegion> {
    const order = Object.keys(SERVER_EXTRA_INFO);
    const described = regions.map(region => {
        const key = region.name.toUpperCase();
        const host = /\/\/(\w+)\./.exec(region.baseUri)?.[1] ?? region.name;
        const extra = SERVER_EXTRA_INFO[key];
        const rank = order.indexOf(key);

        return {
            rank: rank === -1 ? order.length : rank,
            region: {
                ...region,
                shortName: (extra ? `${extra[0]} ${host}` : host).toUpperCase(),
                displayName: extra?.[1],
                contintent: extra?.[2] ?? 'other',
            } satisfies ServerRegion,
        };
    });

    return Object.fromEntries(described
        .sort((a, b) => a.rank - b.rank)
        .map(({ region }) => [region.name, region]));
}

export function regionFetch(nativeFetch: typeof fetch, settings: RegionSettings, onServerList: (regions: Record<string, ServerRegion>) => void): typeof fetch {
    return async function (input: RequestInfo | URL, init?: RequestInit) {
        const url = input instanceof Request ? input.url : String(input);
        if (settings.ipTerritory && EXPERIMENTATION_URLS.includes(url.split('?')[0])) {
            const response = await nativeFetch(input, init);
            if (!response.ok) {
                return response;
            }

            const body = withIpTerritory(await response.text(), settings.ipTerritory);
            return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
        }

        if (!isCloudLogin(url)) {
            return nativeFetch(input, init);
        }

        const request = new Request(input, init);
        settings.bypassIp && request.headers.set('X-Forwarded-For', settings.bypassIp);
        const response = await nativeFetch(request);
        if (!response.ok) {
            return response;
        }

        const login = await response.clone().json();
        const regions: LoginRegion[] = login.offeringSettings.regions;
        onServerList(serverList(regions));

        const preferred = regions.find(region => region.name === settings.preferredRegion);
        if (!preferred) {
            return response;
        }

        login.offeringSettings.regions = [{ ...preferred, isDefault: true }];
        return new Response(JSON.stringify(login), { status: response.status, statusText: response.statusText, headers: response.headers });
    } as typeof fetch;
}
