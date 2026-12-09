import { BlockFeature } from "@/enums/pref-values";

export type BlockPrefs = { tracking: boolean, features: BlockFeature[] };

type Rule = string | RegExp;
export type Block = 'stub' | 'fail';
export type BlockList = (url: string) => Block | null;

export const TRACKING_ENDPOINTS: Rule[] = [
    'browser.events.data.microsoft.com/',
    'dc.services.visualstudio.com',
    'o427368.ingest.us.sentry.io/',
    'admin.microsoft.com/api/instrument/logclient',
    'fpc.msedge.net/',
    /^[^/]+\.xboxlive\.com\/v1\/client\/cte$/,
];

export const AD_ENDPOINTS: Rule[] = ['arc.msn.com/'];

export const CHAT_ENDPOINTS: Rule[] = [
    'chat.xboxlive.com/',
    'xblmessaging.xboxlive.com/network/',
];

export const FRIENDS_ENDPOINTS: Rule[] = [
    /^peoplehub\.xboxlive\.com\/users\/me\/people\/(social|friends|followers|friendrequests|recommendations)\b/,
];

export const NOTIFICATIONS_ENDPOINTS: Rule[] = ['notificationinbox.xboxlive.com/'];

const ALL_NOTIFICATIONS = [BlockFeature.FRIENDS, BlockFeature.NOTIFICATIONS_INVITES, BlockFeature.NOTIFICATIONS_ACHIEVEMENTS];

function matches(rule: Rule, hostAndPath: string) {
    return typeof rule === 'string' ? hostAndPath.startsWith(rule) : rule.test(hostAndPath);
}

export function blockList({ tracking, features }: BlockPrefs): BlockList {
    const stubbed = tracking ? TRACKING_ENDPOINTS : [];
    const failed = [
        ...(tracking ? AD_ENDPOINTS : []),
        ...(features.includes(BlockFeature.CHAT) ? CHAT_ENDPOINTS : []),
        ...(features.includes(BlockFeature.FRIENDS) ? FRIENDS_ENDPOINTS : []),
        ...(ALL_NOTIFICATIONS.every(feature => features.includes(feature)) ? NOTIFICATIONS_ENDPOINTS : []),
    ];

    return url => {
        const { host, pathname } = new URL(url, 'https://play.xbox.com');
        const hostAndPath = host + pathname;
        if (stubbed.some(rule => matches(rule, hostAndPath))) {
            return 'stub';
        }

        return failed.some(rule => matches(rule, hostAndPath)) ? 'fail' : null;
    };
}

const ACCEPTED_STUB = '{"acc":1,"webResult":{}}';

export function blockingFetch(nativeFetch: typeof fetch, blockOf: BlockList, onBlocked: (url: string) => void): typeof fetch {
    return async function (input: RequestInfo | URL, init?: RequestInit) {
        const url = input instanceof Request ? input.url : String(input);
        const block = blockOf(url);
        if (!block) {
            return nativeFetch(input, init);
        }

        onBlocked(url);
        if (block === 'fail') {
            throw new TypeError('Failed to fetch');
        }

        return new Response(ACCEPTED_STUB, { status: 200, headers: { 'Content-Type': 'application/json' } });
    } as typeof fetch;
}

export function blockXhr(xhrPrototype: XMLHttpRequest, blockOf: BlockList, onBlocked: (url: string) => void) {
    const nativeOpen = xhrPrototype.open;
    const nativeSend = xhrPrototype.send;
    const urls = new WeakMap<XMLHttpRequest, string>();

    xhrPrototype.open = function (this: XMLHttpRequest, ...args: Parameters<XMLHttpRequest['open']>) {
        urls.set(this, String(args[1]));
        return (nativeOpen as Function).apply(this, args);
    } as XMLHttpRequest['open'];

    xhrPrototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
        const url = urls.get(this);
        if (url && blockOf(url)) {
            onBlocked(url);
            return;
        }

        return nativeSend.call(this, body);
    };
}

export function blockingSendBeacon(nativeSendBeacon: Navigator['sendBeacon'], blockOf: BlockList, onBlocked: (url: string) => void): Navigator['sendBeacon'] {
    return (url, data) => {
        if (!blockOf(String(url))) {
            return nativeSendBeacon(url, data);
        }

        onBlocked(String(url));
        return true;
    };
}
