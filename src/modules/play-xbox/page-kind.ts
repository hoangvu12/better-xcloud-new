export type PageKind = 'home' | 'stream' | 'remote-play-stream' | 'product-detail';

const PAGE_KIND_PATTERNS: Array<[PageKind, RegExp]> = [
    ['home', /^\/$/],
    ['stream', /^\/stream\/[^/]+(?:\/[^/]+)?\/?$/],
    ['remote-play-stream', /^\/remoteplay\/[^/]+\/?$/],
    ['product-detail', /^\/products\/[^/]+(?:\/[^/]+)?\/?$/],
];

export function pageKindOf(pathname: string): PageKind | null {
    return PAGE_KIND_PATTERNS.find(([, pattern]) => pattern.test(pathname))?.[0] ?? null;
}

export function productIdOf(pathname: string): string | null {
    return pathname.match(/^\/(?:stream|products)\/([^/]+)/)?.[1] ?? null;
}
