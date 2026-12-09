import { BxLogger } from "@utils/bx-logger";
import { HookRegistry } from "./hook-registry";
import { pageKindOf } from "./page-kind";
import { injectSettingsEntry } from "./settings-entry";
import { BxExposed } from "@utils/bx-exposed";
import { GhPagesUtils } from "@utils/gh-pages";
import { GlobalPref } from "@/enums/pref-keys";
import { SettingsDialog } from "@/modules/ui/dialog/settings-dialog";

const ROUTER_TIMEOUT_AFTER_LOAD_MS = 10_000;

type DataRouter = {
    state: { location: { pathname: string } },
    subscribe(listener: (state: DataRouter['state']) => void): () => void,
};

function domContentLoaded(): Promise<void> {
    if (document.readyState !== 'loading') {
        return Promise.resolve();
    }

    return new Promise(resolve => document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }));
}

function readMeta(name: string): string {
    const content = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content;
    if (!content) {
        throw new Error(`meta ${name} not found`);
    }

    return content;
}

async function readSiteVersion() {
    await domContentLoaded();
    BxLogger.notice('site', 'version', readMeta('web-app-version'), 'commit', readMeta('web-app-commit'));
}

function captureDataRouter(): Promise<DataRouter> {
    const KEY = '__reactRouterDataRouter';
    const existing = (window as any)[KEY];
    if (existing) {
        return Promise.resolve(existing);
    }

    return new Promise((resolve, reject) => {
        Object.defineProperty(window, KEY, {
            configurable: true,
            set(router: DataRouter) {
                Object.defineProperty(window, KEY, { value: router, writable: true, configurable: true, enumerable: true });
                resolve(router);
            },
        });

        window.addEventListener('load', () => {
            window.setTimeout(() => reject(new Error(`window.${KEY} not set ${ROUTER_TIMEOUT_AFTER_LOAD_MS} ms after load`)), ROUTER_TIMEOUT_AFTER_LOAD_MS);
        }, { once: true });
    });
}

async function trackPageKind() {
    const router = await captureDataRouter();
    let lastPathname: string | null = null;
    const onState = ({ location: { pathname } }: DataRouter['state']) => {
        if (pathname !== lastPathname) {
            lastPathname = pathname;
            BxLogger.notice('page', pageKindOf(pathname) ?? 'other', pathname);
        }
    };

    onState(router.state);
    router.subscribe(onState);
}

export function startPlayXbox() {
    window.BX_EXPOSED = BxExposed;

    const hooks = new HookRegistry();
    hooks.register('site-version', ['site-version'], readSiteVersion);
    hooks.register('router', ['page-kind'], trackPageKind);
    hooks.register('settings-entry', ['settings-entry'], injectSettingsEntry);
    hooks.register('gh-pages', [GlobalPref.SCRIPT_LOCALE, GlobalPref.NATIVE_MKB_FORCED_GAMES], GhPagesUtils.fetchLatestCommit);
    SettingsDialog.unavailableReason = pref => hooks.unavailableReason(pref);

    hooks.attachAll().then(statuses => {
        for (const status of statuses) {
            if (status.state === 'attached') {
                BxLogger.notice('hook', 'attached', status.name);
            } else {
                BxLogger.error('hook', 'failed', status.name, status.reason);
            }
        }
    });
}
