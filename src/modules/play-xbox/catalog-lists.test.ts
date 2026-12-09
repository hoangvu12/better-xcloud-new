import { describe, expect, test } from "bun:test";
import { siglFetch } from "./catalog-lists";

const TOUCH = '9c86f07a-f3e8-45ad-82a0-a1f759597059';
const MOUSE_AND_KEYBOARD = '3aa7a358-f15b-476b-af7e-134a250c08a0';
const SIGL_METADATA = { siglId: TOUCH, title: 'Play with touch', description: '', requiresShuffling: 'False', imageUrl: '' };

function siglUrl(id: string) {
    return `https://catalog.gamepass.com/sigls/v3?id=${id}&market=US&language=en-US&subscriptionContext=none&platformContext=cloud`;
}

function catalog(body: unknown) {
    return (async () => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })) as unknown as typeof fetch;
}

describe("siglFetch", () => {
    test("a gallery's response ends with the added products it didn't already list", async () => {
        const wrapped = siglFetch(catalog([SIGL_METADATA, { id: '9NBLGGH4R315' }, { id: '9P4D0K92BM7V' }]), {
            [TOUCH]: Promise.resolve(['9P4D0K92BM7V', '9MZ11KT5KLP6']),
        });

        const response = await wrapped(new Request(siglUrl(TOUCH)));

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual([SIGL_METADATA, { id: '9NBLGGH4R315' }, { id: '9P4D0K92BM7V' }, { id: '9MZ11KT5KLP6' }]);
    });

    test("other galleries come back unchanged", async () => {
        const wrapped = siglFetch(catalog([SIGL_METADATA, { id: '9NBLGGH4R315' }]), {
            [TOUCH]: Promise.resolve(['9MZ11KT5KLP6']),
        });

        const response = await wrapped(siglUrl(MOUSE_AND_KEYBOARD));

        expect(await response.json()).toEqual([SIGL_METADATA, { id: '9NBLGGH4R315' }]);
    });

    test("a gallery whose list couldn't be loaded comes back unchanged", async () => {
        const wrapped = siglFetch(catalog([SIGL_METADATA, { id: '9NBLGGH4R315' }]), {
            [TOUCH]: Promise.reject(new TypeError('Failed to fetch')),
        });

        const response = await wrapped(siglUrl(TOUCH));

        expect(await response.json()).toEqual([SIGL_METADATA, { id: '9NBLGGH4R315' }]);
    });

    test("an error response comes back unchanged", async () => {
        const wrapped = siglFetch((async () => new Response('busy', { status: 503 })) as unknown as typeof fetch, {
            [TOUCH]: Promise.resolve(['9MZ11KT5KLP6']),
        });

        const response = await wrapped(siglUrl(TOUCH));

        expect(response.status).toBe(503);
        expect(await response.text()).toBe('busy');
    });
});
