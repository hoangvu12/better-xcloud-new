import { describe, expect, test } from "bun:test";
import { pageKindOf, productIdOf } from "./page-kind";

describe("pageKindOf", () => {
    test.each([
        ["/", "home"],
        ["/stream/9NBLGGH4PNC7", "stream"],
        ["/stream/9NBLGGH4PNC7/halo-infinite", "stream"],
        ["/stream/9NBLGGH4PNC7/halo-infinite/", "stream"],
        ["/remoteplay/F4001A2B3C4D5E6F", "remote-play-stream"],
        ["/products/9NBLGGH4PNC7", "product-detail"],
        ["/products/9NBLGGH4PNC7/halo-infinite", "product-detail"],
        ["/en-us", "home"],
        ["/en-us/", "home"],
        ["/en-us/stream/9PDC9X7BKZR3/albion-online", "stream"],
        ["/es-419/stream/9PDC9X7BKZR3", "stream"],
        ["/en-us/remoteplay/F4001A2B3C4D5E6F", "remote-play-stream"],
        ["/en-GB/products/9NBLGGH4PNC7/halo-infinite", "product-detail"],
    ])("%s is %s", (pathname, kind) => {
        expect(pageKindOf(pathname)).toBe(kind as any);
    });

    test.each([
        "/remoteplay",
        "/remoteplay/",
        "/game-hub/9NBLGGH4PNC7/halo-infinite",
        "/search",
        "/en-US/play",
        "/stream",
        "/stream/9NBLGGH4PNC7/halo-infinite/extra",
        "/en-us/remoteplay",
        "/en-us/search",
        "/en-us/en-us/stream/9PDC9X7BKZR3",
    ])("%s has no page kind", pathname => {
        expect(pageKindOf(pathname)).toBeNull();
    });
});

describe("productIdOf", () => {
    test.each([
        ["/en-us/stream/9PDC9X7BKZR3/albion-online", "9PDC9X7BKZR3"],
        ["/stream/9PDC9X7BKZR3", "9PDC9X7BKZR3"],
        ["/en-us/products/9NBLGGH4PNC7/halo-infinite", "9NBLGGH4PNC7"],
    ])("%s is product %s", (pathname, productId) => {
        expect(productIdOf(pathname)).toBe(productId);
    });

    test.each([
        "/en-us/remoteplay/F4001A2B3C4D5E6F",
        "/en-us",
        "/en-us/game-hub/9NBLGGH4PNC7/halo-infinite",
    ])("%s has no product", pathname => {
        expect(productIdOf(pathname)).toBeNull();
    });
});
