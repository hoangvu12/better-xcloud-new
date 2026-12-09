import { describe, expect, test } from "bun:test";
import { pageKindOf } from "./page-kind";

describe("pageKindOf", () => {
    test.each([
        ["/", "home"],
        ["/stream/9NBLGGH4PNC7", "stream"],
        ["/stream/9NBLGGH4PNC7/halo-infinite", "stream"],
        ["/stream/9NBLGGH4PNC7/halo-infinite/", "stream"],
        ["/remoteplay/F4001A2B3C4D5E6F", "remote-play-stream"],
        ["/products/9NBLGGH4PNC7", "product-detail"],
        ["/products/9NBLGGH4PNC7/halo-infinite", "product-detail"],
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
    ])("%s has no page kind", pathname => {
        expect(pageKindOf(pathname)).toBeNull();
    });
});
