import { describe, expect, test } from "bun:test";
import { syncTerritory } from "./territory";

class MemoryStorage implements Storage {
    #items = new Map<string, string>();
    get length() { return this.#items.size; }
    key(index: number) { return [...this.#items.keys()][index] ?? null; }
    getItem(key: string) { return this.#items.get(key) ?? null; }
    setItem(key: string, value: string) { this.#items.set(key, String(value)); }
    removeItem(key: string) { this.#items.delete(key); }
    clear() { this.#items.clear(); }
}

class CookieJar {
    #cookies = new Map<string, string>();
    readonly writes: string[] = [];
    readOnly = false;

    constructor(cookies: Record<string, string> = {}) {
        Object.entries(cookies).forEach(([name, value]) => this.#cookies.set(name, value));
    }

    get cookie() {
        return [...this.#cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    }

    set cookie(line: string) {
        this.writes.push(line);
        if (this.readOnly) {
            return;
        }

        const [pair, ...attributes] = line.split(';').map(part => part.trim());
        const [name, value] = pair.split('=');
        if (attributes.some(attribute => /^max-age=0$/i.test(attribute))) {
            this.#cookies.delete(name);
        } else {
            this.#cookies.set(name, value);
        }
    }

    get(name: string) {
        return this.#cookies.get(name);
    }
}

function browser(cookies: Record<string, string> = {}) {
    return { jar: new CookieJar(cookies), local: new MemoryStorage(), session: new MemoryStorage() };
}

function load({ jar, local, session }: ReturnType<typeof browser>, bypass: string) {
    return syncTerritory(jar, local, session, bypass);
}

describe("syncTerritory", () => {
    test("with bypass on, sets the territory cookie for the whole site and reloads so the server renders that territory", () => {
        const tab = browser({ locale: 'en-US' });

        expect(load(tab, 'us')).toBe('reload');
        expect(tab.jar.get('territory')).toBe('US');
        expect(tab.jar.writes[0]).toMatch(/^territory=US;.*domain=\.play\.xbox\.com/);
        expect(tab.jar.writes[0]).toMatch(/path=\//);
    });

    test("loads normally once the request carried the bypass territory", () => {
        const tab = browser();

        load(tab, 'jp');

        expect(load(tab, 'jp')).toBe('ok');
        expect(load(tab, 'jp')).toBe('ok');
    });

    test("reloads only once when the browser won't keep the cookie", () => {
        const tab = browser({ territory: 'VN' });
        tab.jar.readOnly = true;

        expect(load(tab, 'us')).toBe('reload');
        expect(load(tab, 'us')).toBe('stuck');
        expect(load(tab, 'us')).toBe('stuck');
    });

    test("with bypass turned off again, removes the cookie it set and reloads once into the real territory", () => {
        const tab = browser();
        load(tab, 'us');
        load(tab, 'us');

        expect(load(tab, 'off')).toBe('reload');
        expect(tab.jar.get('territory')).toBeUndefined();
        expect(tab.jar.writes.at(-1)).toMatch(/^territory=;.*domain=\.play\.xbox\.com/);
        expect(load(tab, 'off')).toBe('ok');
    });

    test.each<[string, Record<string, string>]>([
        ['a territory cookie set by hand', { territory: 'US' }],
        ['no territory cookie', {}],
    ])("with bypass off, leaves %s alone", (_, cookies) => {
        const tab = browser(cookies);

        expect(load(tab, 'off')).toBe('ok');
        expect(tab.jar.writes).toEqual([]);
        expect(tab.jar.get('territory')).toBe(cookies.territory);
    });
});
