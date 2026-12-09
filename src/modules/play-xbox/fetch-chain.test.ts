import { describe, expect, test } from "bun:test";
import { blockingFetch, blockList } from "./request-blocking";
import { wrapFetch } from "./fetch-chain";

const SENTRY_IS_NATIVE = /^function\s+\w+\(\)\s+\{\s+\[native code\]\s+\}$/;
const SENTRY_ENVELOPE = 'https://o427368.ingest.us.sentry.io/api/4508179052888064/envelope/?sentry_key=f564a65b01ae604b934feb0701bcf514&sentry_version=7';

describe("wrapFetch", () => {
    test("after several wrappers, Sentry's native check still accepts window.fetch, and its envelope goes through the wrappers", async () => {
        const sent: string[] = [];
        const win = {
            fetch: (async (input: RequestInfo | URL) => {
                sent.push(String(input));
                return new Response('sent');
            }) as typeof fetch,
        };
        const seenByOuter: string[] = [];

        wrapFetch(win, inner => blockingFetch(inner, blockList({ tracking: true, features: [] }), () => {}));
        wrapFetch(win, inner => (async (input: RequestInfo | URL, init?: RequestInit) => {
            seenByOuter.push(String(input));
            return inner(input, init);
        }) as typeof fetch);

        expect(SENTRY_IS_NATIVE.test(win.fetch.toString())).toBe(true);
        expect(await (await win.fetch(SENTRY_ENVELOPE, { method: 'POST' })).json()).toEqual({ acc: 1, webResult: {} });
        expect(seenByOuter).toEqual([SENTRY_ENVELOPE]);
        expect(sent).toEqual([]);
    });
});
