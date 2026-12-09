import { describe, expect, spyOn, test } from "bun:test";
import { AppState } from "./app-state";

function fakeRouter(pathname: string) {
    const listeners = new Set<(state: any) => void>();
    const router = {
        state: { location: { pathname } },
        subscribe(listener: (state: any) => void) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        navigate(pathname: string) {
            router.state = { location: { pathname } };
            listeners.forEach(listener => listener(router.state));
        },
    };
    return router;
}

const GAME_STREAM_INSTANCE = ['system', 'game-stream', 'instance'];

function fakeQueryClient() {
    const queries = new Map<string, { queryKey: unknown[], state: { data: unknown } }>();
    const listeners = new Set<(event: { type: string }) => void>();
    return {
        getQueryData: (queryKey: unknown[]) => queries.get(JSON.stringify(queryKey))?.state.data,
        getQueryCache: () => ({
            getAll: () => [...queries.values()],
            subscribe(listener: (event: { type: string }) => void) {
                listeners.add(listener);
                return () => listeners.delete(listener);
            },
        }),
        setQueryData(queryKey: unknown[], data: unknown) {
            queries.set(JSON.stringify(queryKey), { queryKey, state: { data } });
            listeners.forEach(listener => listener({ type: 'updated' }));
        },
    };
}

function runtimeEnvironment() {
    return {
        systems: { settings: { ROOT_QUERY_KEY: ['system', 'settings'], queries: {}, mutations: {} }, gameStream: { ROOT_QUERY_KEY: ['system', 'game-stream'] } },
        queryClient: fakeQueryClient(),
    };
}

function webRtcStream() {
    return {
        peerConnection: { connectionState: 'connected' },
        inputChannel: { sendGamepadInput() {} },
        gamepadInputWorkerManager: null,
        renderTarget: {},
    };
}

function streamSession(stream = webRtcStream()) {
    return {
        sourceManagedInputSink: {},
        physicalInputSink: {},
        messageChannel: {},
        chatManager: {},
        stream,
        updateInputConfigurationAsync: async () => {},
    };
}

class GameStream extends EventTarget {
    wantsCaccs = false;
    playbackManager = {};
    _session: ReturnType<typeof streamSession> | null;
    _xboxTitleId: number | undefined;

    constructor(session: ReturnType<typeof streamSession> | null = streamSession(), xboxTitleId?: number) {
        super();
        this._session = session;
        this._xboxTitleId = xboxTitleId;
    }

    get session() {
        return this._session;
    }

    get xboxTitleId() {
        return this._xboxTitleId;
    }
}

function recorder<T>() {
    const seen: Array<[T | undefined, T | undefined]> = [];
    return { seen, listener: (value: T | undefined, previous: T | undefined) => { seen.push([value, previous]); } };
}

describe("AppState", () => {
    test("reports the router appearing once it is attached", () => {
        const appState = new AppState();
        const seen: unknown[][] = [];
        appState.subscribe('router', (value, previous) => seen.push([value, previous]));

        const router = fakeRouter('/');
        appState.attach({ router });

        expect(seen).toEqual([[router, undefined]]);
        expect<unknown>(appState.get('router')).toBe(router);
    });

    test("resolves the stream session, its input channel and peer connection when a game stream starts, and reports them gone when it ends", () => {
        const appState = new AppState();
        const environment = runtimeEnvironment();
        appState.attach({ environment });
        const sessions = recorder<unknown>();
        const channels = recorder<unknown>();
        appState.subscribe('streamSession', sessions.listener);
        appState.subscribe('inputChannel', channels.listener);

        const gameStream = new GameStream();
        environment.queryClient.setQueryData(GAME_STREAM_INSTANCE, gameStream);

        expect<unknown>(appState.get('gameStream')).toBe(gameStream);
        expect<unknown>(appState.get('streamSession')).toBe(gameStream.session!);
        expect<unknown>(appState.get('inputChannel')).toBe(gameStream.session!.stream.inputChannel);
        expect<unknown>(appState.get('peerConnection')).toBe(gameStream.session!.stream.peerConnection);

        environment.queryClient.setQueryData(GAME_STREAM_INSTANCE, null);

        expect(sessions.seen).toEqual([[gameStream.session!, undefined], [undefined, gameStream.session!]]);
        expect(channels.seen).toEqual([[gameStream.session!.stream.inputChannel, undefined], [undefined, gameStream.session!.stream.inputChannel]]);
        expect<unknown>(appState.get('gameStream')).toBeUndefined();
    });

    test("picks up an input channel created after the stream started, and a new session after a reconnect", () => {
        const appState = new AppState();
        const environment = runtimeEnvironment();
        appState.attach({ environment });
        const sessions = recorder<unknown>();
        appState.subscribe('streamSession', sessions.listener);

        const stream = webRtcStream();
        const channel = stream.inputChannel;
        (stream as any).inputChannel = null;
        const gameStream = new GameStream(streamSession(stream));
        environment.queryClient.setQueryData(GAME_STREAM_INSTANCE, gameStream);
        expect<unknown>(appState.get('inputChannel')).toBeUndefined();

        stream.inputChannel = channel;
        environment.queryClient.setQueryData(['system', 'game-stream', 'streamState'], 'Started');
        expect<unknown>(appState.get('inputChannel')).toBe(channel);

        const firstSession = gameStream.session;
        gameStream._session = streamSession();
        environment.queryClient.setQueryData(['system', 'game-stream', 'streamState'], 'Reconnecting');

        expect(sessions.seen).toEqual([[firstSession!, undefined], [gameStream.session!, firstSession!]]);
        expect<unknown>(appState.get('inputChannel')).toBe(gameStream.session!.stream.inputChannel);
    });

    test("follows the Xbox title id when the game changes during a stream", () => {
        const appState = new AppState();
        const environment = runtimeEnvironment();
        appState.attach({ environment });
        const titleIds = recorder<number>();
        appState.subscribe('xboxTitleId', titleIds.listener);

        const gameStream = new GameStream(streamSession(), 1717113201);
        environment.queryClient.setQueryData(GAME_STREAM_INSTANCE, gameStream);
        gameStream._xboxTitleId = 0;
        gameStream.dispatchEvent(new Event('xboxTitleIdChanged'));
        environment.queryClient.setQueryData(GAME_STREAM_INSTANCE, null);
        gameStream._xboxTitleId = 1234;
        gameStream.dispatchEvent(new Event('xboxTitleIdChanged'));

        expect(titleIds.seen).toEqual([[1717113201, undefined], [0, 1717113201], [undefined, 0]]);
    });

    test("resolves the title info of the game on the product and stream pages", () => {
        const appState = new AppState();
        const environment = runtimeEnvironment();
        const router = fakeRouter('/products/9NBLGGH4R315/forza-horizon-5');
        appState.attach({ router, environment });
        const titleInfos = recorder<unknown>();
        appState.subscribe('titleInfo', titleInfos.listener);

        const forza = { titleId: 'FORZAHORIZON5', details: { productId: '9NBLGGH4R315', xboxTitleId: 2030093255, supportedInputTypes: ['Controller'] } };
        const halo = { titleId: 'HALOINFINITE', details: { productId: '9PP5G1F0C2B6', xboxTitleId: 1717113201, supportedInputTypes: ['Controller', 'MKB'] } };
        const titleInfoKey = (productId: string) => ['user', 'active', 'system', 'service', 'game-stream', 'play', 'titleInfo', [productId, 'productId']];
        environment.queryClient.setQueryData(['system', 'catalog', 'productInfo', 'basic', { productId: '9NBLGGH4R315' }], { title: 'Forza Horizon 5' });
        environment.queryClient.setQueryData(['system', 'catalog', 'productInfo', ['9NBLGGH4R315', 'Detailed']], { title: 'Forza Horizon 5' });
        environment.queryClient.setQueryData(['user', 'active', 'system', 'title', 'titleInfo', { xboxTitleId: 2030093255, decoratorTypes: [] }], { name: 'Forza Horizon 5' });
        environment.queryClient.setQueryData(titleInfoKey('9PP5G1F0C2B6'), halo);
        environment.queryClient.setQueryData(titleInfoKey('9NBLGGH4R315'), forza);
        expect<unknown>(appState.get('titleInfo')).toBe(forza);

        router.navigate('/');
        router.navigate('/stream/9pp5g1f0c2b6');

        expect(titleInfos.seen).toEqual([[forza, undefined], [undefined, forza], [halo, undefined]]);
    });

    test("resolves the title info of the game on a localized stream page", () => {
        const appState = new AppState();
        const environment = runtimeEnvironment();
        appState.attach({ router: fakeRouter('/en-us/stream/9PDC9X7BKZR3/albion-online'), environment });
        const albion = { titleId: 'ALBIONONLINE', details: { productId: '9PDC9X7BKZR3', xboxTitleId: 1855519013, supportedInputTypes: ['Controller', 'MKB'] } };
        environment.queryClient.setQueryData(['user', 'active', 'system', 'service', 'game-stream', 'play', 'titleInfo', ['9PDC9X7BKZR3', 'productId']], albion);

        expect<unknown>(appState.get('titleInfo')).toBe(albion);
    });

    test("a late subscriber hears about an object that is already there, and nothing after it unsubscribes", () => {
        const appState = new AppState();
        const environment = runtimeEnvironment();
        appState.attach({ environment });
        const gameStream = new GameStream();
        environment.queryClient.setQueryData(GAME_STREAM_INSTANCE, gameStream);

        const sessions = recorder<unknown>();
        const unsubscribe = appState.subscribe('streamSession', sessions.listener);
        unsubscribe();
        environment.queryClient.setQueryData(GAME_STREAM_INSTANCE, null);

        expect(sessions.seen).toEqual([[gameStream.session!, undefined]]);
    });

    test("a failing listener is logged without breaking the site's query update or the other listeners", () => {
        const consoleError = spyOn(console, 'error').mockImplementation(() => {});
        const appState = new AppState();
        const environment = runtimeEnvironment();
        appState.attach({ environment });
        const failure = new Error('feature bug');
        appState.subscribe('streamSession', () => { throw failure; });
        const sessions = recorder<unknown>();
        appState.subscribe('streamSession', sessions.listener);

        const gameStream = new GameStream();
        expect(() => environment.queryClient.setQueryData(GAME_STREAM_INSTANCE, gameStream)).not.toThrow();

        expect(sessions.seen).toEqual([[gameStream.session!, undefined]]);
        expect(consoleError.mock.calls.some(args => args.includes(failure))).toBe(true);
        consoleError.mockRestore();
    });

    test("listeners that update the site's state during a notification see every change once, in order", () => {
        const appState = new AppState();
        const environment = runtimeEnvironment();
        appState.attach({ environment });
        const first = new GameStream();
        const second = new GameStream();
        appState.subscribe('gameStream', gameStream => {
            Object.is(gameStream, first) && environment.queryClient.setQueryData(GAME_STREAM_INSTANCE, second);
        });
        const gameStreams = recorder<unknown>();
        appState.subscribe('gameStream', gameStreams.listener);

        environment.queryClient.setQueryData(GAME_STREAM_INSTANCE, first);

        expect(gameStreams.seen).toEqual([[first, undefined], [second, first]]);
        expect<unknown>(appState.get('gameStream')).toBe(second);
    });

    test("resolves the dialog system once the site has created it", () => {
        const appState = new AppState();
        const dialogs = { openBridges: [], mutations: { closeAll: { execute: async () => {} } } };
        const created = new Map<string, unknown>();
        const environment = { ...runtimeEnvironment(), descriptorLoader: { peek: ({ name }: { name: string }) => created.get(name) } };
        appState.attach({ environment });
        const seen = recorder<unknown>();
        appState.subscribe('dialogs', seen.listener);

        created.set('dialog', dialogs);
        environment.queryClient.setQueryData(['system', 'dialog', 'isAnyDialogOpen'], false);

        expect(seen.seen).toEqual([[dialogs, undefined]]);
    });

    test("resolves the query client and the site's settings store from the runtime environment", () => {
        const appState = new AppState();
        const environment = runtimeEnvironment();
        appState.attach({ environment });

        expect<unknown>(appState.get('queryClient')).toBe(environment.queryClient);
        expect<unknown>(appState.get('settings')).toBe(environment.systems.settings);
    });
});
