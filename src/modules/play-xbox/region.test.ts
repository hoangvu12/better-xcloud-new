import { describe, expect, test } from "bun:test";
import { regionFetch } from "./region";

const CLOUD_LOGIN = 'https://cloudgaming.gssv-play-prod.xboxlive.com/v2/login/user';

function loginRequest(url = CLOUD_LOGIN) {
    return new Request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-GSSV-Client': 'XboxComBrowser', 'X-GSSV-Routing': 'AFD' },
        body: '{"token":"user-token","offeringId":"cloudgaming"}',
    });
}

function server(body: object, status = 200) {
    const received: Request[] = [];
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        received.push(new Request(input, init));
        return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    }) as typeof globalThis.fetch;

    return { fetch, received };
}

function region(name: string, host: string, isDefault: boolean, fallbackPriority: number) {
    return {
        name,
        baseUri: `https://${host}.core.gssv-play-prod.xboxlive.com`,
        networkTestHostname: `${host}.network.gssv-play-prod.xboxlive.com`,
        isDefault,
        systemUpdateGroups: ['Prod'],
        fallbackPriority,
    };
}

const LOGIN_RESPONSE = {
    offeringSettings: {
        allowRegionSelection: false,
        regions: [
            region('WestUS', 'wus', true, -1),
            region('NewRegion', 'nrg', false, 3),
            region('JapanEast', 'jpe', false, 2),
            region('EastUS', 'eus', false, 1),
        ],
    },
    market: 'US',
    gsToken: 'gs-token',
    durationInSeconds: 14400,
};

describe("regionFetch", () => {
    test("hands the settings UI every region with its flag, name and continent, in the old order", async () => {
        const serverLists: Array<Record<string, ServerRegion>> = [];

        await regionFetch(server(LOGIN_RESPONSE).fetch, { bypassIp: null, preferredRegion: 'default', ipTerritory: null }, list => serverLists.push(list))(loginRequest());

        expect(serverLists.map(list => Object.entries(list).map(([key, { shortName, displayName, contintent, isDefault }]) => ({ key, shortName, displayName, contintent, isDefault }))))
            .toEqual([[
                { key: 'EastUS', shortName: '🇺🇸 EUS', displayName: 'East US', contintent: 'america-north', isDefault: false },
                { key: 'WestUS', shortName: '🇺🇸 WUS', displayName: 'West US', contintent: 'america-north', isDefault: true },
                { key: 'JapanEast', shortName: '🇯🇵 JPE', displayName: 'Japan East', contintent: 'asia', isDefault: false },
                { key: 'NewRegion', shortName: 'NRG', displayName: undefined, contintent: 'other', isDefault: false },
            ]]);
    });

    test("sends the bypass IP as X-Forwarded-For on the cloud login, keeping the site's headers and body", async () => {
        const { fetch, received } = server(LOGIN_RESPONSE);

        await regionFetch(fetch, { bypassIp: '143.244.47.65', preferredRegion: 'default', ipTerritory: null }, () => {})(loginRequest());

        expect(received[0].headers.get('X-Forwarded-For')).toBe('143.244.47.65');
        expect(received[0].headers.get('X-GSSV-Client')).toBe('XboxComBrowser');
        expect(await received[0].json()).toEqual({ token: 'user-token', offeringId: 'cloudgaming' });
    });

    test("makes the preferred region the site's only and default region, while the settings UI keeps the server's default", async () => {
        const serverLists: Array<Record<string, ServerRegion>> = [];

        const response = await regionFetch(server(LOGIN_RESPONSE).fetch, { bypassIp: null, preferredRegion: 'JapanEast', ipTerritory: null }, list => serverLists.push(list))(loginRequest());
        const login = await response.clone().json();

        expect(login.offeringSettings.regions).toEqual([{ ...region('JapanEast', 'jpe', true, 2) }]);
        expect(login.gsToken).toBe('gs-token');
        expect(await response.json()).toEqual(login);
        expect(serverLists[0].WestUS.isDefault).toBe(true);
        expect(serverLists[0].JapanEast.isDefault).toBe(false);
    });

    test.each(['default', 'RegionThatIsGone'])("leaves the site's regions alone when the preferred region is %s", async preferredRegion => {
        const response = await regionFetch(server(LOGIN_RESPONSE).fetch, { bypassIp: null, preferredRegion, ipTerritory: null }, () => {})(loginRequest());

        expect(await response.json()).toEqual(LOGIN_RESPONSE);
    });

    test("passes a refused login back to the site without a server list", async () => {
        const serverLists: object[] = [];

        const response = await regionFetch(server({ code: 'Forbidden' }, 403).fetch, { bypassIp: '143.244.47.65', preferredRegion: 'JapanEast', ipTerritory: null }, list => serverLists.push(list))(loginRequest());

        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ code: 'Forbidden' });
        expect(serverLists).toEqual([]);
    });

    test.each<[string, RequestInfo | URL]>([
        ['the Remote Play login', 'https://xhome.gssv-play-prod.xboxlive.com/v2/login/user'],
        ['a URL object', new URL('https://play.xbox.com/__manifest?paths=/')],
        ['a relative path', '/assets/locales/en-US.json'],
    ])("passes %s through untouched", async (_, input) => {
        const passed: Array<[RequestInfo | URL, RequestInit | undefined]> = [];
        const native = (async (input: RequestInfo | URL, init?: RequestInit) => {
            passed.push([input, init]);
            return new Response('{"offeringSettings":{"regions":[]},"trafficFilters":{"territory":"VN"}}');
        }) as typeof fetch;
        const init = { method: 'POST', body: '{}' };
        const serverLists: object[] = [];

        const response = await regionFetch(native, { bypassIp: '143.244.47.65', preferredRegion: 'WestUS', ipTerritory: 'US' }, list => serverLists.push(list))(input, init);

        expect(passed).toEqual([[input, init]]);
        expect(await response.text()).toBe('{"offeringSettings":{"regions":[]},"trafficFilters":{"territory":"VN"}}');
        expect(serverLists).toEqual([]);
    });
});

const GEARS_EXPERIMENTATION = 'https://gears.xboxservices.com/Assignments/experimentation';
const FD_EXPERIMENTATION = 'https://emerald.xboxservices.com/xboxcomfd/experimentation?locale=en-US&deviceId=device&platform=windows&appId=PlayXbox&appVersion=1.0.2612.0720&env=prod';

const TRAFFIC_FILTERS = { appId: 'PlayXbox', appVersion: '1.0.2612.0720', environment: 'prod', locale: 'en-US', market: 'US', platform: 'windows', territory: 'VN' };

const EXPERIMENTATION_RESPONSE = {
    exp: {
        deviceId: 'device',
        flights: ['enable-fresno'],
        assignmentContext: 'enable-fresno:31616051;',
        impressionGuid: '66D09E59359B41B3BB8F011CC72A8CB3',
        trafficFilters: TRAFFIC_FILTERS,
        treatments: { PlayXbox: { enableGearsRollout: { value: true, variant: '044dd609' } } },
        version: '53553686',
    },
};

function experimentationServer(body: string, status = 200) {
    return (async () => new Response(body, { status, statusText: 'Status', headers: { 'Content-Type': 'application/json', 'MS-CV': 'cv.1' } })) as unknown as typeof fetch;
}

describe("regionFetch experimentation", () => {
    test.each([['Gears', GEARS_EXPERIMENTATION], ['xboxcom-fd', FD_EXPERIMENTATION]])("with bypass on, the %s experimentation response reports the bypass territory as the IP-derived one", async (_, url) => {
        const native = experimentationServer(JSON.stringify(EXPERIMENTATION_RESPONSE));

        const response = await regionFetch(native, { bypassIp: '143.244.47.65', preferredRegion: 'default', ipTerritory: 'US' }, () => {})(url, { method: 'POST', body: '{}' });

        expect(response.status).toBe(200);
        expect(response.statusText).toBe('Status');
        expect(response.headers.get('MS-CV')).toBe('cv.1');
        expect(await response.json()).toEqual({ exp: { ...EXPERIMENTATION_RESPONSE.exp, trafficFilters: { ...TRAFFIC_FILTERS, territory: 'US' } } });
    });

    test("with bypass off, the experimentation response reaches the site untouched", async () => {
        const body = JSON.stringify(EXPERIMENTATION_RESPONSE);

        const response = await regionFetch(experimentationServer(body), { bypassIp: null, preferredRegion: 'default', ipTerritory: null }, () => {})(GEARS_EXPERIMENTATION, { method: 'POST', body: '{}' });

        expect(await response.text()).toBe(body);
    });

    test("passes a failed experimentation response back to the site untouched", async () => {
        const response = await regionFetch(experimentationServer('Service Unavailable', 503), { bypassIp: '143.244.47.65', preferredRegion: 'default', ipTerritory: 'US' }, () => {})(GEARS_EXPERIMENTATION, { method: 'POST', body: '{}' });

        expect(response.status).toBe(503);
        expect(await response.text()).toBe('Service Unavailable');
    });
});
