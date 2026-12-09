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
