export type SiglAdditions = Record<string, Promise<string[]>>;

function siglIdOf(url: string): string | null {
    const { host, pathname, searchParams } = new URL(url, 'https://play.xbox.com');
    return host === 'catalog.gamepass.com' && pathname.startsWith('/sigls/') ? searchParams.get('id') : null;
}

export function siglFetch(nativeFetch: typeof fetch, additions: SiglAdditions): typeof fetch {
    const loaded = new Map(Object.entries(additions).map(([id, list]) => [id, list.catch((): string[] => [])]));

    return async function (input: RequestInfo | URL, init?: RequestInit) {
        const added = loaded.get(siglIdOf(input instanceof Request ? input.url : String(input)) ?? '');
        const response = await nativeFetch(input, init);
        if (!added || !response.ok) {
            return response;
        }

        const [metadata, ...products]: Array<{ id: string }> = await response.json();
        const listed = new Set(products.map(product => product.id));
        const extra = (await added).filter(id => !listed.has(id)).map(id => ({ id }));

        return new Response(JSON.stringify([metadata, ...products, ...extra]), {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
        });
    } as typeof fetch;
}
