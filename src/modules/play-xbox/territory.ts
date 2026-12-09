const COOKIE = 'territory';
const COOKIE_SCOPE = 'path=/; domain=.play.xbox.com; secure; samesite=lax';
const MAX_AGE_SECONDS = 400 * 24 * 60 * 60;
const WRITTEN = 'BetterXcloud.Territory.Written';
const RELOADED_FOR = 'BetterXcloud.Territory.ReloadedFor';

export type TerritorySync = 'ok' | 'reload' | 'stuck';

function readCookie(jar: { cookie: string }) {
    return jar.cookie.split(';').map(pair => pair.trim().split('=')).find(([name]) => name === COOKIE)?.[1] ?? null;
}

export function syncTerritory(jar: { cookie: string }, local: Storage, session: Storage, bypass: string): TerritorySync {
    const current = readCookie(jar);

    if (bypass === 'off') {
        const written = local.getItem(WRITTEN);
        local.removeItem(WRITTEN);
        if (written === null || current !== written) {
            return 'ok';
        }

        jar.cookie = `${COOKIE}=; max-age=0; ${COOKIE_SCOPE}`;
        return 'reload';
    }

    const wanted = bypass.toUpperCase();
    if (current === wanted) {
        session.removeItem(RELOADED_FOR);
        return 'ok';
    }

    if (session.getItem(RELOADED_FOR) === wanted) {
        return 'stuck';
    }

    jar.cookie = `${COOKIE}=${wanted}; max-age=${MAX_AGE_SECONDS}; ${COOKIE_SCOPE}`;
    local.setItem(WRITTEN, wanted);
    session.setItem(RELOADED_FOR, wanted);
    return 'reload';
}

const IP_DERIVED_TERRITORY_HASH = JSON.stringify(['system', 'experimentation', 'ipDerivedTerritory']);

export function withIpTerritory(json: string, territory: string): string {
    return JSON.stringify(JSON.parse(json, (key, value) => {
        if (key === 'trafficFilters') {
            return { ...value, territory };
        }

        if (value?.queryHash === IP_DERIVED_TERRITORY_HASH) {
            return { ...value, state: { ...value.state, data: territory } };
        }

        return value;
    }));
}

export function rewriteStoredTerritory(local: Storage, territory: string) {
    const keys = Array.from({ length: local.length }, (_, index) => local.key(index)!);
    for (const key of keys.filter(key => key.endsWith('experimentationInfo_user') || key.endsWith('experimentationInfo_anonymous'))) {
        const stored = JSON.parse(local.getItem(key)!);
        local.setItem(key, JSON.stringify({ ...stored, data: withIpTerritory(stored.data, territory) }));
    }
}

function rewriteCompleteJson(script: HTMLElement, territory: string): boolean {
    try {
        script.textContent = withIpTerritory(script.textContent ?? '', territory);
        return true;
    } catch {
        return false;
    }
}

export function rewriteSsrTerritory(doc: Document, territory: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const observer = new MutationObserver(() => {
            const ssr = doc.getElementById('__SSR_LOADER_DATA__');
            if (ssr && rewriteCompleteJson(ssr, territory)) {
                observer.disconnect();
                resolve();
            }
        });
        observer.observe(doc, { childList: true, subtree: true });

        doc.addEventListener('DOMContentLoaded', () => {
            observer.disconnect();
            reject(new Error('__SSR_LOADER_DATA__ not rewritten before DOMContentLoaded'));
        }, { once: true });
    });
}
