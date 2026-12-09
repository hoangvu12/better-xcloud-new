import { describe, expect, test } from "bun:test";
import { BlockFeature } from "@/enums/pref-values";
import { blockingFetch, blockingSendBeacon, blockList, blockXhr } from "./request-blocking";

const ONE_DS_URL = 'https://browser.events.data.microsoft.com/OneCollector/1.0/?cors=true&content-type=application/x-json-stream';

function recordingSiteFetch() {
    const sent: Array<RequestInfo | URL> = [];
    const siteFetch = (async (input: RequestInfo | URL) => {
        sent.push(input);
        return new Response('site body');
    }) as typeof fetch;

    return { sent, siteFetch };
}

describe("blockingFetch with tracking blocked", () => {
    test("a 1DS telemetry batch gets the accepted stub and never reaches the network", async () => {
        const { sent, siteFetch } = recordingSiteFetch();
        const blocked: string[] = [];
        const wrapped = blockingFetch(siteFetch, blockList({ tracking: true, features: [] }), url => blocked.push(url));

        const response = await wrapped(new Request(ONE_DS_URL, { method: 'POST', body: '{"name":"Ms.Web.PageView"}', keepalive: true }));

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ acc: 1, webResult: {} });
        expect(sent).toEqual([]);
        expect(blocked).toEqual([ONE_DS_URL]);
    });

    test.each([
        'https://o427368.ingest.us.sentry.io/api/4508179052888064/envelope/?sentry_key=f564a65b01ae604b934feb0701bcf514&sentry_version=7',
        'https://dc.services.visualstudio.com/v2/track',
        'https://weu.core.gssv-play-prod.xboxlive.com/v1/client/cte',
        'https://admin.microsoft.com/api/instrument/logclient',
        'https://fpc.msedge.net/conf/v2/edgewater-gssv-play-prod/fpconfig.min.json?monitorId=edgewater-gssv-play-prod',
    ])("%s is stubbed", async url => {
        const { sent, siteFetch } = recordingSiteFetch();
        const wrapped = blockingFetch(siteFetch, blockList({ tracking: true, features: [] }), () => {});

        const response = await wrapped(url, { method: 'POST', body: '{}' });

        expect(response.ok).toBe(true);
        expect(sent).toEqual([]);
    });

    test.each<RequestInfo | URL>([
        'https://cloudgaming.gssv-play-prod.xboxlive.com/v2/login/user',
        'https://weu.core.gssv-play-prod.xboxlive.com/v5/sessions/cloud/ABC/configuration',
        'https://emerald.xboxservices.com/xboxcomfd/experimentation?appId=XboxWeb',
        'https://catalog.gamepass.com/sigls/v3?id=1bf84c2b-0643-4591-893f-d9edb703f692&market=US&language=en-US',
        'https://admin.microsoft.com/api/feedback',
        new URL('https://play.xbox.com/__manifest?paths=/'),
        '/assets/locales/en-US.json',
    ])("%s passes through", async input => {
        const { sent, siteFetch } = recordingSiteFetch();
        const blocked: string[] = [];
        const wrapped = blockingFetch(siteFetch, blockList({ tracking: true, features: [] }), url => blocked.push(url));

        const response = await wrapped(input);

        expect(await response.text()).toBe('site body');
        expect(sent).toEqual([input]);
        expect(blocked).toEqual([]);
    });

    test("Iris ad content fails like a request an ad blocker stopped", async () => {
        const { sent, siteFetch } = recordingSiteFetch();
        const wrapped = blockingFetch(siteFetch, blockList({ tracking: true, features: [] }), () => {});

        await expect(wrapped('https://arc.msn.com/v4/api/selection?placement=88000000')).rejects.toThrow(TypeError);
        expect(sent).toEqual([]);
    });

    test("telemetry passes through when tracking isn't blocked", async () => {
        const { sent, siteFetch } = recordingSiteFetch();
        const wrapped = blockingFetch(siteFetch, blockList({ tracking: false, features: [] }), () => {});

        await wrapped(ONE_DS_URL);

        expect(sent).toEqual([ONE_DS_URL]);
    });
});

describe("blockingFetch with features blocked", () => {
    const ALL_NOTIFICATIONS = [BlockFeature.FRIENDS, BlockFeature.NOTIFICATIONS_INVITES, BlockFeature.NOTIFICATIONS_ACHIEVEMENTS];

    test.each<[string, BlockFeature[]]>([
        ['https://chat.xboxlive.com/users/xuid(2533274800000000)/chat/auth', [BlockFeature.CHAT]],
        ['https://xblmessaging.xboxlive.com/network/xbox/users/xuid(2533274800000000)/inbox', [BlockFeature.CHAT]],
        ['https://peoplehub.xboxlive.com/users/me/people/social/decoration/presencedetail', [BlockFeature.FRIENDS]],
        ['https://peoplehub.xboxlive.com/users/me/people/friends', [BlockFeature.FRIENDS]],
        ['https://peoplehub.xboxlive.com/users/me/people/followers', [BlockFeature.FRIENDS]],
        ['https://peoplehub.xboxlive.com/users/me/people/friendrequests(received)', [BlockFeature.FRIENDS]],
        ['https://peoplehub.xboxlive.com/users/me/people/recommendations', [BlockFeature.FRIENDS]],
        ['https://notificationinbox.xboxlive.com/users/xuid(2533274800000000)/inbox?maxItems=100', ALL_NOTIFICATIONS],
    ])("%s fails when %p is blocked", async (url, features) => {
        const { sent, siteFetch } = recordingSiteFetch();
        const blocked: string[] = [];
        const wrapped = blockingFetch(siteFetch, blockList({ tracking: false, features }), url => blocked.push(url));

        await expect(wrapped(url)).rejects.toThrow(TypeError);
        expect(sent).toEqual([]);
        expect(blocked).toEqual([url]);
    });

    test.each<[string, BlockFeature[]]>([
        ['https://chat.xboxlive.com/users/xuid(2533274800000000)/chat/auth', [BlockFeature.FRIENDS]],
        ['https://peoplehub.xboxlive.com/users/me/people/social', [BlockFeature.CHAT]],
        ['https://peoplehub.xboxlive.com/users/me/people/batch/decoration/presencedetail', [BlockFeature.FRIENDS]],
        ['https://notificationinbox.xboxlive.com/users/xuid(2533274800000000)/inbox', [BlockFeature.NOTIFICATIONS_INVITES]],
    ])("%s passes through when only %p is blocked", async (url, features) => {
        const { sent, siteFetch } = recordingSiteFetch();
        const wrapped = blockingFetch(siteFetch, blockList({ tracking: false, features }), () => {});

        await wrapped(url);

        expect(sent).toEqual([url]);
    });
});

describe("XHR and sendBeacon with tracking blocked", () => {
    class BrowserXhr {
        static sent: string[] = [];
        url = '';
        open(_method: string, url: string | URL) {
            this.url = String(url);
        }
        send(_body?: unknown) {
            BrowserXhr.sent.push(this.url);
        }
    }

    test("an XHR to a telemetry host is never sent, others are", () => {
        const blocked: string[] = [];
        blockXhr(BrowserXhr.prototype as unknown as XMLHttpRequest, blockList({ tracking: true, features: [] }), url => blocked.push(url));

        for (const url of [ONE_DS_URL, 'https://fpc.msedge.net/conf/v2/edgewater-gssv-play-prod/fpconfig.min.json', 'https://play.xbox.com/assets/audio.mp3']) {
            const xhr = new BrowserXhr();
            xhr.open('POST', url);
            xhr.send('{}');
        }

        expect(BrowserXhr.sent).toEqual(['https://play.xbox.com/assets/audio.mp3']);
        expect(blocked).toEqual([ONE_DS_URL, 'https://fpc.msedge.net/conf/v2/edgewater-gssv-play-prod/fpconfig.min.json']);
    });

    test("a telemetry beacon reports queued without reaching the browser, others are sent", () => {
        const beacons: string[] = [];
        const blocked: string[] = [];
        const sendBeacon = blockingSendBeacon((url: string | URL) => {
            beacons.push(String(url));
            return true;
        }, blockList({ tracking: true, features: [] }), url => blocked.push(url));

        expect(sendBeacon(ONE_DS_URL, '{}')).toBe(true);
        expect(sendBeacon('https://play.xbox.com/beacon', '{}')).toBe(true);
        expect(beacons).toEqual(['https://play.xbox.com/beacon']);
        expect(blocked).toEqual([ONE_DS_URL]);
    });
});
