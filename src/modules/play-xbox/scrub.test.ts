import { describe, expect, test } from "bun:test";
import { scrub, sensitiveValues } from "./scrub";

const JWT = 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4ifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
const OPAQUE_TOKEN = 'xMOPgqK3TnCxg8vPq2RkWb5Yz7Jd9Lf4Hs6Na1Uc0Ei8Ro3Tw';

const SYNTHETIC_LOGIN = JSON.stringify({
    offeringSettings: {
        allowRegionSelection: false,
        regions: [
            { name: 'WestEurope', baseUri: 'https://weu.core.gssv-play-prod.xboxlive.com', networkTestHostname: 'weu.gssv-fastlane-prod.xboxlive.com', isDefault: true, systemUpdateGroups: ['Default'], fallbackPriority: -1 },
        ],
    },
    market: 'VN',
    gsToken: OPAQUE_TOKEN,
    tokenType: 'bearer',
    durationInSeconds: 14400,
    userHash: '1234567890123456789',
});

const SYNTHETIC_CONFIGURATION = JSON.stringify({
    keepAlivePulseInSeconds: 60,
    serverDetails: { ipV4Address: '20.61.120.5', ipV4Port: 1096, ipV6Address: null, ipV6Port: 0 },
    clientStreamingConfigOverrides: JSON.stringify({ inputConfiguration: { enableVibration: true, pollGamepadsIntervalMs: 4 }, sessionToken: JWT }),
});

describe("sensitiveValues", () => {
    test("finds tokens and account identifiers by key name, JWTs and opaque token runs anywhere, including nested JSON strings", () => {
        expect(sensitiveValues({
            url: `https://example.xboxlive.com/download?sig=${OPAQUE_TOKEN}`,
            requestHeaders: { authorization: `Bearer ${JWT}` },
            responseBody: SYNTHETIC_LOGIN,
            configuration: SYNTHETIC_CONFIGURATION,
            deviceInfo: JSON.stringify({ appInfo: { env: { sdkInstallId: 'abc' } } }),
            list: [{ xuid: 2535412345678901 }],
        })).toEqual([
            '$.url',
            '$.requestHeaders.authorization',
            '$.responseBody.gsToken',
            '$.responseBody.userHash',
            '$.configuration.clientStreamingConfigOverrides.sessionToken',
            '$.deviceInfo.appInfo.env.sdkInstallId',
            '$.list[0].xuid',
        ]);
    });

    test("leaves region lists, hosts, titles, settings and empty or placeholder values alone", () => {
        expect(sensitiveValues({
            responseBody: SYNTHETIC_LOGIN.replace(OPAQUE_TOKEN, '<scrubbed>').replace('1234567890123456789', '<scrubbed>'),
            requestBody: JSON.stringify({ titleId: '9NBLGGH4PNC7', serverId: '', clientSessionId: '<scrubbed>', settings: { locale: 'en-US', osName: 'windows' } }),
            path: '/v5/sessions/home/F4001A2B3C4D5E6F00112233/configuration',
            continuationToken: null,
            tokenType: 'bearer',
        })).toEqual([]);
    });
});

describe("scrub", () => {
    test("a scrubbed login keeps the region list and loses the token and user hash", () => {
        const scrubbed = JSON.parse(scrub(SYNTHETIC_LOGIN));

        expect(scrubbed.gsToken).toBe('<scrubbed>');
        expect(scrubbed.userHash).toBe('<scrubbed>');
        expect(scrubbed.offeringSettings).toEqual(JSON.parse(SYNTHETIC_LOGIN).offeringSettings);
        expect(sensitiveValues(scrubbed)).toEqual([]);
    });

    test("a scrubbed configuration keeps clientStreamingConfigOverrides as a JSON string with its settings", () => {
        const scrubbed = JSON.parse(scrub(SYNTHETIC_CONFIGURATION));

        expect(JSON.parse(scrubbed.clientStreamingConfigOverrides)).toEqual({
            inputConfiguration: { enableVibration: true, pollGamepadsIntervalMs: 4 },
            sessionToken: '<scrubbed>',
        });
        expect(scrubbed.serverDetails).toEqual(JSON.parse(SYNTHETIC_CONFIGURATION).serverDetails);
    });

    test("session GUIDs become the zero GUID and opaque runs in URLs are replaced", () => {
        expect(scrub('https://weu.core.gssv-play-prod.xboxlive.com/v5/sessions/cloud/0F1E2D3C-4B5A-6978-8796-A5B4C3D2E1F0/ice'))
            .toBe('https://weu.core.gssv-play-prod.xboxlive.com/v5/sessions/cloud/00000000-0000-0000-0000-000000000000/ice');
        expect(scrub(`https://example.xboxlive.com/download?sig=${OPAQUE_TOKEN}&noRedirect=true`))
            .toBe('https://example.xboxlive.com/download?sig=<scrubbed>&noRedirect=true');
    });

    test("an ICE response keeps its candidates", () => {
        const ice = JSON.stringify({ exchangeResponse: JSON.stringify([{ candidate: 'a=candidate:1 1 UDP 100 20.61.120.5 1096 typ host', messageType: 'iceCandidate', sdpMLineIndex: '0', sdpMid: '0' }]) });

        expect(scrub(ice)).toBe(ice);
    });
});
