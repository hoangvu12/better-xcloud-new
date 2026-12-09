import { describe, expect, test } from "bun:test";
import { recordingFetch, type Endpoint, type Exchange } from "./recorder";

const CONFIGURATION_URL = 'https://weu.core.gssv-play-prod.xboxlive.com/v5/sessions/cloud/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0/configuration';

function siteFetch(body: string, status = 200): typeof fetch {
    return (async () => new Response(body, { status, headers: { 'Content-Type': 'application/json' } })) as any;
}

describe("recordingFetch", () => {
    test("records a play request sent as a Request, scrubbed, and the caller still reads both bodies", async () => {
        const exchanges: Exchange[] = [];
        let sentBody = '';
        const wrapped = recordingFetch((async (request: Request) => {
            sentBody = await request.text();
            return new Response('{"sessionPath":"v5/sessions/cloud/0F1E2D3C-4B5A-6978-8796-A5B4C3D2E1F0","state":"Provisioning"}');
        }) as any, exchange => exchanges.push(exchange));

        const response = await wrapped(new Request('https://weu.core.gssv-play-prod.xboxlive.com/v5/sessions/cloud/play', {
            method: 'POST',
            headers: {
                Authorization: 'Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlLXNpZ25hdHVyZQ',
                'Content-Type': 'application/json; charset=utf-8',
                'X-MS-Device-Info': '{"appInfo":{"env":{"clientAppId":"play.xbox.com","sdkInstallId":"7c9e6679-7425-40de-944b-e07fc1f90ae7"}}}',
            },
            body: '{"titleId":"FORTNITE","clientSessionId":"5d8c1a2b-3e4f-4a5b-9c6d-7e8f9a0b1c2d","settings":{"locale":"en-US"}}',
        }));

        expect(await response.json()).toEqual({ sessionPath: 'v5/sessions/cloud/0F1E2D3C-4B5A-6978-8796-A5B4C3D2E1F0', state: 'Provisioning' });
        expect(JSON.parse(sentBody).clientSessionId).toBe('5d8c1a2b-3e4f-4a5b-9c6d-7e8f9a0b1c2d');
        expect(exchanges).toEqual([{
            endpoint: 'cloud-play',
            method: 'POST',
            url: 'https://weu.core.gssv-play-prod.xboxlive.com/v5/sessions/cloud/play',
            status: 200,
            requestHeaders: {
                'content-type': 'application/json; charset=utf-8',
                'x-ms-device-info': '{"appInfo":{"env":{"clientAppId":"play.xbox.com","sdkInstallId":"<scrubbed>"}}}',
            },
            requestBody: '{"titleId":"FORTNITE","clientSessionId":"<scrubbed>","settings":{"locale":"en-US"}}',
            responseBody: '{"sessionPath":"v5/sessions/cloud/00000000-0000-0000-0000-000000000000","state":"Provisioning"}',
        }]);
    });

    test("records a GET passed as a URL object, with no request body", async () => {
        const exchanges: Exchange[] = [];
        const wrapped = recordingFetch(siteFetch('{"keepAlivePulseInSeconds":60}'), exchange => exchanges.push(exchange));

        await wrapped(new URL(CONFIGURATION_URL));

        expect(exchanges).toEqual([{
            endpoint: 'configuration',
            method: 'GET',
            url: 'https://weu.core.gssv-play-prod.xboxlive.com/v5/sessions/cloud/00000000-0000-0000-0000-000000000000/configuration',
            status: 200,
            requestHeaders: {},
            requestBody: null,
            responseBody: '{"keepAlivePulseInSeconds":60}',
        }]);
    });

    test.each<[string, Endpoint]>([
        ['https://cloudgaming.gssv-play-prod.xboxlive.com/v2/login/user', 'login'],
        ['https://xhome.gssv-play-prod.xboxlive.com/v2/login/user', 'login'],
        ['https://weu.core.gssv-play-prod.xboxlive.com/v5/sessions/home/play', 'home-play'],
        ['https://weu.core.gssv-play-prod.xboxlive.com/v5/sessions/home/ABC/ice', 'ice'],
        ['https://weu.core.gssv-play-prod.xboxlive.com/v5/sessions/cloud/ABC/sdp', 'sdp'],
        ['https://weu.core.gssv-play-prod.xboxlive.com/v1/waittime/FORTNITE', 'waittime'],
    ])("%s is recorded as %s", async (url, endpoint) => {
        const exchanges: Exchange[] = [];
        await recordingFetch(siteFetch(''), exchange => exchanges.push(exchange))(url, { method: 'POST', body: '{}' });

        expect(exchanges.map(exchange => exchange.endpoint)).toEqual([endpoint]);
    });

    test.each([
        'https://weu.core.gssv-play-prod.xboxlive.com/v5/sessions/cloud/ABC/state',
        'https://emerald.xboxservices.com/xboxcomfd/experimentation',
        'https://play.xbox.com/__manifest?paths=/',
        '/assets/locales/en-US.json',
    ])("%s is passed through unrecorded", async url => {
        const exchanges: Exchange[] = [];
        const response = await recordingFetch(siteFetch('site body'), exchange => exchanges.push(exchange))(url);

        expect(await response.text()).toBe('site body');
        expect(exchanges).toEqual([]);
    });
});
