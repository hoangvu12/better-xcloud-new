import { StorageKey } from "@/enums/pref-keys";
import { LocalDb } from "./local-db/local-db";

const HASH_PREFIX = '#bx-handoff=';

const SETTINGS_KEYS: string[] = [StorageKey.GLOBAL, StorageKey.STREAM, StorageKey.USER_AGENT, StorageKey.LOCALE];
const GAME_SETTINGS_KEY_PREFIX = `${StorageKey.STREAM}.`;

const PRESET_TABLES = [
    LocalDb.TABLE_VIRTUAL_CONTROLLERS,
    LocalDb.TABLE_CONTROLLER_CUSTOMIZATIONS,
    LocalDb.TABLE_CONTROLLER_SHORTCUTS,
    LocalDb.TABLE_KEYBOARD_SHORTCUTS,
];

export type Handoff = {
    localStorage: Record<string, string>,
    presets: Record<string, object[]>,
};

function isSettingsKey(key: string) {
    return SETTINGS_KEYS.includes(key)
        || (key.startsWith(GAME_SETTINGS_KEY_PREFIX) && /^\d+$/.test(key.substring(GAME_SETTINGS_KEY_PREFIX.length)));
}

function completed(transaction: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
    });
}

async function readPresets(db: IDBDatabase): Promise<Handoff['presets']> {
    const transaction = db.transaction(PRESET_TABLES);
    const presets: Handoff['presets'] = {};
    for (const table of PRESET_TABLES) {
        const request = transaction.objectStore(table).getAll();
        request.onsuccess = () => presets[table] = request.result;
    }

    await completed(transaction);
    return presets;
}

export async function buildHandoffUrl(storage: Storage, db: IDBDatabase): Promise<string> {
    const handoff: Handoff = { localStorage: {}, presets: await readPresets(db) };
    for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i)!;
        if (isSettingsKey(key)) {
            handoff.localStorage[key] = storage.getItem(key)!;
        }
    }

    return 'https://play.xbox.com/' + HASH_PREFIX + encodeURIComponent(JSON.stringify(handoff));
}

export function readHandoff(url: string): Handoff | null {
    const hash = new URL(url).hash;
    return hash.startsWith(HASH_PREFIX) ? JSON.parse(decodeURIComponent(hash.substring(HASH_PREFIX.length))) : null;
}

export async function importHandoff(handoff: Handoff, storage: Storage, db: IDBDatabase): Promise<'imported' | 'already-imported'> {
    if (storage.getItem(StorageKey.HANDOFF_IMPORTED)) {
        return 'already-imported';
    }

    const transaction = db.transaction(PRESET_TABLES, 'readwrite');
    for (const table of PRESET_TABLES) {
        handoff.presets[table]?.forEach(record => transaction.objectStore(table).put(record));
    }
    await completed(transaction);

    for (const [key, value] of Object.entries(handoff.localStorage)) {
        storage.setItem(key, value);
    }
    storage.setItem(StorageKey.HANDOFF_IMPORTED, new Date().toISOString());

    return 'imported';
}
