import { describe, expect, test } from "bun:test";
import { IDBFactory } from "fake-indexeddb";
import { LocalDb } from "./local-db/local-db";
import { buildHandoffUrl, importHandoff, readHandoff } from "./settings-handoff";

class MemoryStorage implements Storage {
    #items = new Map<string, string>();
    get length() { return this.#items.size; }
    key(index: number) { return [...this.#items.keys()][index] ?? null; }
    getItem(key: string) { return this.#items.get(key) ?? null; }
    setItem(key: string, value: string) { this.#items.set(key, String(value)); }
    removeItem(key: string) { this.#items.delete(key); }
    clear() { this.#items.clear(); }
}

async function newOrigin() {
    (globalThis as any).window = { indexedDB: new IDBFactory() };
    return { storage: new MemoryStorage(), db: await new LocalDb().open() };
}

function readTable(db: IDBDatabase, table: string): Promise<any[]> {
    return new Promise((resolve, reject) => {
        const request = db.transaction(table).objectStore(table).getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function writeTable(db: IDBDatabase, table: string, records: object[]): Promise<void> {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(table, 'readwrite');
        records.forEach(record => transaction.objectStore(table).put(record));
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
    });
}

async function handOff(from: Awaited<ReturnType<typeof newOrigin>>, to: Awaited<ReturnType<typeof newOrigin>>) {
    return importHandoff(readHandoff(await buildHandoffUrl(from.storage, from.db))!, to.storage, to.db);
}

describe("settings handoff from www.xbox.com to play.xbox.com", () => {
    test("carries the settings over and leaves caches behind", async () => {
        const oldSite = await newOrigin();
        oldSite.storage.setItem('BetterXcloud', '{"server.region":"Japan East"}');
        oldSite.storage.setItem('BetterXcloud.Stream', '{"video.maxFps":30}');
        oldSite.storage.setItem('BetterXcloud.Stream.1234567', '{"video.ratio":"16:10"}');
        oldSite.storage.setItem('BetterXcloud.UserAgent', '{"profile":"custom","custom":"Mozilla/5.0 test"}');
        oldSite.storage.setItem('BetterXcloud.Locale', 'vi-VN');
        oldSite.storage.setItem('BetterXcloud.Locale.Translations', '{"on":"Bật"}');
        oldSite.storage.setItem('BetterXcloud.Patches.Cache', '{"abc":["patch"]}');
        oldSite.storage.setItem('BetterXcloud.GhPages.CommitHash', 'deadbeef');
        oldSite.storage.setItem('xboxcom_xbl_user_info', '{"tokens":{}}');

        const newSite = await newOrigin();
        expect(await handOff(oldSite, newSite)).toBe('imported');

        expect(newSite.storage.getItem('BetterXcloud')).toBe('{"server.region":"Japan East"}');
        expect(newSite.storage.getItem('BetterXcloud.Stream')).toBe('{"video.maxFps":30}');
        expect(newSite.storage.getItem('BetterXcloud.Stream.1234567')).toBe('{"video.ratio":"16:10"}');
        expect(newSite.storage.getItem('BetterXcloud.UserAgent')).toBe('{"profile":"custom","custom":"Mozilla/5.0 test"}');
        expect(newSite.storage.getItem('BetterXcloud.Locale')).toBe('vi-VN');
        expect(newSite.storage.getItem('BetterXcloud.Locale.Translations')).toBeNull();
        expect(newSite.storage.getItem('BetterXcloud.Patches.Cache')).toBeNull();
        expect(newSite.storage.getItem('BetterXcloud.GhPages.CommitHash')).toBeNull();
        expect(newSite.storage.getItem('xboxcom_xbl_user_info')).toBeNull();
    });

    test("carries the presets over with the ids the settings point at", async () => {
        const mkbPreset = { id: 3, name: 'FPS', data: { mapping: { 0: ['KeyW'] }, mouse: { sensitivity: 75 } } };
        const customization = { id: 1, name: 'Swap AB', data: { mapping: { 0: 1, 1: 0 }, settings: { leftStickDeadzone: [5, 95] } } };
        const controllerShortcuts = { id: 2, name: 'Mine', data: { mapping: { 3: 'stream-screenshot-capture' } } };
        const keyboardShortcuts = { id: 4, name: 'Keys', data: { mapping: { 'stream-stats-toggle': { code: 'KeyS', modifiers: 1 } } } };

        const oldSite = await newOrigin();
        await writeTable(oldSite.db, 'virtual_controllers', [mkbPreset]);
        await writeTable(oldSite.db, 'controller_customizations', [customization]);
        await writeTable(oldSite.db, 'controller_shortcuts', [controllerShortcuts]);
        await writeTable(oldSite.db, 'keyboard_shortcuts', [keyboardShortcuts]);

        const newSite = await newOrigin();
        await handOff(oldSite, newSite);

        expect(await readTable(newSite.db, 'virtual_controllers')).toEqual([mkbPreset]);
        expect(await readTable(newSite.db, 'controller_customizations')).toEqual([customization]);
        expect(await readTable(newSite.db, 'controller_shortcuts')).toEqual([controllerShortcuts]);
        expect(await readTable(newSite.db, 'keyboard_shortcuts')).toEqual([keyboardShortcuts]);
    });

    test("a second handoff leaves settings and presets changed on the new site alone", async () => {
        const oldSite = await newOrigin();
        oldSite.storage.setItem('BetterXcloud', '{"server.region":"Japan East"}');
        await writeTable(oldSite.db, 'virtual_controllers', [{ id: 1, name: 'Old', data: {} }]);
        const handoffUrl = await buildHandoffUrl(oldSite.storage, oldSite.db);

        const newSite = await newOrigin();
        expect(await importHandoff(readHandoff(handoffUrl)!, newSite.storage, newSite.db)).toBe('imported');
        newSite.storage.setItem('BetterXcloud', '{"server.region":"Korea Central"}');
        await writeTable(newSite.db, 'virtual_controllers', [{ id: 1, name: 'Renamed', data: {} }]);

        expect(await importHandoff(readHandoff(handoffUrl)!, newSite.storage, newSite.db)).toBe('already-imported');
        expect(newSite.storage.getItem('BetterXcloud')).toBe('{"server.region":"Korea Central"}');
        expect(await readTable(newSite.db, 'virtual_controllers')).toEqual([{ id: 1, name: 'Renamed', data: {} }]);
    });

    test("a URL without a handoff is not one", () => {
        expect(readHandoff('https://play.xbox.com/')).toBeNull();
        expect(readHandoff('https://play.xbox.com/stream/9NBLGGH4R315#section')).toBeNull();
    });
});
