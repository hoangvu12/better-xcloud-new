export type PageKind = 'home' | 'stream' | 'remote-play-stream' | 'product-detail';

const LOCALE_PREFIX = /^\/[a-z]{2}-[a-z0-9]{2,4}(?=\/|$)/i;

const PAGE_KIND_PATTERNS: Array<[PageKind, RegExp]> = [
    ['home', /^\/?$/],
    ['stream', /^\/stream\/[^/]+(?:\/[^/]+)?\/?$/],
    ['remote-play-stream', /^\/remoteplay\/[^/]+\/?$/],
    ['product-detail', /^\/products\/[^/]+(?:\/[^/]+)?\/?$/],
];

function withoutLocale(pathname: string): string {
    return pathname.replace(LOCALE_PREFIX, '');
}

export function pageKindOf(pathname: string): PageKind | null {
    const route = withoutLocale(pathname);
    return PAGE_KIND_PATTERNS.find(([, pattern]) => pattern.test(route))?.[0] ?? null;
}

export function productIdOf(pathname: string): string | null {
    return withoutLocale(pathname).match(/^\/(?:stream|products)\/([^/]+)/)?.[1] ?? null;
}
