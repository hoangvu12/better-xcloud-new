import { productIdOf } from "./page-kind";
import type { KeepAliveSession, MetadataStream, PlaybackManager, SourceManagedInputSink } from "./stream-engine";
import type { TouchGameStream } from "./touch-input";

export type DataRouter = {
    state: { location: { pathname: string } },
    subscribe(listener: (state: DataRouter['state']) => void): () => void,
    navigate(to: string): Promise<void> | void,
};

export type QueryClient = {
    getQueryData(queryKey: unknown[]): unknown,
    getQueryCache(): {
        getAll(): Array<{ queryKey: unknown[], state: { data: unknown } }>,
        subscribe(listener: () => void): () => void,
    },
};

type WebRtcStream = {
    peerConnection: RTCPeerConnection | null,
    inputChannel: XcloudInputChannel | null,
};

export type StreamSession = Pick<EventTarget, 'addEventListener' | 'removeEventListener'> & KeepAliveSession & {
    microphoneState: string,
    stream: (WebRtcStream & MetadataStream) | null,
    sourceManagedInputSink: SourceManagedInputSink | null,
    configuration: { inputConfiguration: { enableMouseInput?: boolean } },
    paused: boolean,
    pause(): void,
    resume(): void,
    audioContext: AudioContext,
    updateInputConfigurationAsync(inputConfiguration: object): Promise<void>,
};

type SettingsSystem = {
    queries: Record<string, { getOptions(): { queryKey: unknown[] } }>,
    mutations: Record<string, { execute(args: { settingValue: unknown }): Promise<unknown> }>,
};

export type GameStream = EventTarget & TouchGameStream & {
    session: StreamSession | null | undefined,
    xboxTitleId: number | undefined,
    playbackManager: PlaybackManager,
    inputModality: { tryShowGamepadDisconnectModal(force: boolean): void },
    navigationManager: object | undefined,
};

export type DialogOpenRequest = { key: string, props?: Record<string, unknown> };

type DialogSystem = {
    openBridges: Array<{ shouldIntercept(request: DialogOpenRequest): boolean | Promise<boolean>, open(request: DialogOpenRequest): void | Promise<void> }>,
    mutations: { closeAll: { execute(): Promise<unknown> } },
};

type RouterSystem = {
    routers: Map<string, { router: { history: { location: { pathname: string } } } }>,
};

export type RuntimeEnvironment = {
    systems: { settings: SettingsSystem, router?: RouterSystem },
    queryClient: QueryClient,
    descriptorLoader?: { peek(descriptor: { name: string }): unknown },
};

export type AppObjects = {
    router: DataRouter,
    queryClient: QueryClient,
    settings: SettingsSystem,
    routers: RouterSystem,
    dialogs: DialogSystem,
    gameStream: GameStream,
    streamSession: StreamSession,
    inputChannel: XcloudInputChannel,
    peerConnection: RTCPeerConnection,
    xboxTitleId: number,
    titleInfo: XcloudTitleInfo,
};

type Sources = Partial<{ router: DataRouter, environment: RuntimeEnvironment }>;
type Listener<K extends keyof AppObjects> = (value: AppObjects[K] | undefined, previous: AppObjects[K] | undefined) => void;

const GAME_STREAM_INSTANCE = ['system', 'game-stream', 'instance'];
const XBOX_TITLE_ID_CHANGED = 'xboxTitleIdChanged';
const DIALOG_SYSTEM = { name: 'dialog' };

function isTitleInfoQueryFor(productId: string, queryKey: unknown[]): boolean {
    if (queryKey.at(-3) !== 'play' || queryKey.at(-2) !== 'titleInfo') {
        return false;
    }

    const [id] = queryKey.at(-1) as [string];
    return id.toUpperCase() === productId.toUpperCase();
}

function findTitleInfo(queryClient: QueryClient, productId: string): XcloudTitleInfo | undefined {
    const query = queryClient.getQueryCache().getAll().find(({ queryKey, state }) => state.data && isTitleInfoQueryFor(productId, queryKey));
    return query?.state.data as XcloudTitleInfo | undefined;
}

function resolve({ router, environment }: Sources): Partial<AppObjects> {
    const queryClient = environment?.queryClient;
    const gameStream = (queryClient?.getQueryData(GAME_STREAM_INSTANCE) ?? undefined) as GameStream | undefined;
    const streamSession = gameStream?.session ?? undefined;
    const stream = streamSession?.stream;
    const productId = router && productIdOf(router.state.location.pathname);

    return {
        router,
        queryClient,
        settings: environment?.systems.settings,
        routers: environment?.systems.router,
        dialogs: environment?.descriptorLoader?.peek(DIALOG_SYSTEM) as DialogSystem | undefined,
        gameStream,
        streamSession,
        inputChannel: stream?.inputChannel ?? undefined,
        peerConnection: stream?.peerConnection ?? undefined,
        xboxTitleId: gameStream?.xboxTitleId,
        titleInfo: queryClient && productId ? findTitleInfo(queryClient, productId) : undefined,
    };
}

export class AppState {
    #sources: Sources = {};
    #values: Partial<AppObjects> = {};
    #listeners = new Map<keyof AppObjects, Set<Listener<any>>>();
    #notifying = false;
    #stale = false;

    constructor() {
        this.subscribe('gameStream', (gameStream, previous) => {
            previous?.removeEventListener(XBOX_TITLE_ID_CHANGED, this.refresh);
            gameStream?.addEventListener(XBOX_TITLE_ID_CHANGED, this.refresh);
        });
    }

    get<K extends keyof AppObjects>(name: K): AppObjects[K] | undefined {
        return this.#values[name];
    }

    subscribe<K extends keyof AppObjects>(name: K, listener: Listener<K>): () => void {
        const listeners = this.#listeners.get(name) ?? new Set();
        this.#listeners.set(name, listeners.add(listener));
        const value = this.#values[name];
        value !== undefined && listener(value, undefined);
        return () => listeners.delete(listener);
    }

    attach(sources: Sources) {
        this.#sources = { ...this.#sources, ...sources };
        sources.router?.subscribe(this.refresh);
        sources.environment?.queryClient.getQueryCache().subscribe(this.refresh);
        this.refresh();
    }

    refresh = () => {
        if (this.#notifying) {
            this.#stale = true;
            return;
        }

        this.#notifying = true;
        try {
            do {
                this.#stale = false;
                const previous = this.#values;
                const values = this.#values = resolve(this.#sources);
                for (const name of Object.keys(values) as Array<keyof AppObjects>) {
                    if (values[name] !== previous[name]) {
                        this.#listeners.get(name)?.forEach(listener => this.#notify(name, listener, values[name], previous[name]));
                    }
                }
            } while (this.#stale);
        } finally {
            this.#notifying = false;
        }
    };

    #notify<K extends keyof AppObjects>(name: K, listener: Listener<K>, value: AppObjects[K] | undefined, previous: AppObjects[K] | undefined) {
        try {
            listener(value, previous);
        } catch (e) {
            console.error('[BxC] app-state //', name, 'listener failed', e);
        }
    }
}
