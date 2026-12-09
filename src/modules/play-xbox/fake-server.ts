export function fakeServer(respond: (request: Request) => Response) {
    const received: Request[] = [];
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        received.push(request);
        return respond(request);
    }) as typeof globalThis.fetch;

    return { fetch, received };
}
