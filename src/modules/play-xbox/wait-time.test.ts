import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { RECORDINGS_DIR } from "../../../scripts/snapshot/recordings";
import { waitTimeFetch, type CloudLogin } from "./wait-time";

const recording = JSON.parse(await readFile(join(RECORDINGS_DIR, 'waittime.json'), 'utf8'));
const [waitTimeExchange] = recording.exchanges;

function server(body: string) {
    return (async () => new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } })) as unknown as typeof fetch;
}

function observer() {
    const logins: CloudLogin[] = [];
    const waitTimes: XcloudWaitTimeInfo[] = [];
    return { logins, waitTimes, handlers: { onLogin: (login: CloudLogin) => logins.push(login), onWaitTime: (waitTime: XcloudWaitTimeInfo) => waitTimes.push(waitTime) } };
}

describe("waitTimeFetch", () => {
    test("hands over the recorded wait time and passes the site the unchanged body", async () => {
        const { waitTimes, handlers } = observer();

        const response = await waitTimeFetch(server(waitTimeExchange.responseBody), handlers)(waitTimeExchange.url);

        expect(waitTimes).toEqual([{ estimatedProvisioningTimeInSeconds: 10, estimatedAllocationTimeInSeconds: 0, estimatedTotalWaitTimeInSeconds: 10 }]);
        expect(await response.text()).toBe(waitTimeExchange.responseBody);
    });

    test("hands over the cloud login's default region and token for wait-time requests", async () => {
        const { logins, handlers } = observer();
        const region = { name: 'WestUS', baseUri: 'https://wus.core.gssv-play-prod.xboxlive.com', isDefault: true };
        const body = JSON.stringify({ offeringSettings: { regions: [{ name: 'EastUS', baseUri: 'https://eus.core.gssv-play-prod.xboxlive.com', isDefault: false }, region] }, gsToken: 'gs-token' });

        await waitTimeFetch(server(body), handlers)('https://cloudgaming.gssv-play-prod.xboxlive.com/v2/login/user');

        expect(logins).toEqual([{ region: region as ServerRegion, gsToken: 'gs-token' }]);
    });

    test("ignores Remote Play logins and wait times", async () => {
        const { logins, waitTimes, handlers } = observer();
        const body = JSON.stringify({ gsToken: 'xhome-token', offeringSettings: { regions: [{ name: 'WestUS', baseUri: 'https://wus.core.gssv-play-prod.xboxlive.com', isDefault: true }] } });
        const fetch = waitTimeFetch(server(body), handlers);

        await fetch('https://xhome.gssv-play-prod.xboxlive.com/v2/login/user');
        await fetch('https://xhome.gssv-play-prod.xboxlive.com/v1/waittime/CONSOLE');

        expect(logins).toEqual([]);
        expect(waitTimes).toEqual([]);
    });
});
