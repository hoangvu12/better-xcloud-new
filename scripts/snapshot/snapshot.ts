import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

export const SNAPSHOT_DIR = join(import.meta.dir, '../../snapshot/current');

export type Anchor = string | RegExp;
export type HookAnchors = Record<string, Anchor[]>;

export type Snapshot = {
    version: string,
    commit: string,
    modules: string[],
    texts: string[],
};

export type HookAnchorResult = { hook: string, matched: string[], unmatched: string[] };

function metaContent(html: string, name: string): string {
    return html.match(new RegExp(`<meta name="${name}" content="([^"]*)"`))?.[1] ?? 'unknown';
}

export async function loadSnapshot(dir: string): Promise<Snapshot | null> {
    let html: string;
    try {
        html = await readFile(join(dir, 'index.html'), 'utf8');
    } catch {
        return null;
    }

    const modules = (await readdir(dir)).filter(name => name.endsWith('.js') || name.endsWith('.mjs')).sort();
    const texts = await Promise.all(modules.map(name => readFile(join(dir, name), 'utf8')));

    return {
        version: metaContent(html, 'web-app-version'),
        commit: metaContent(html, 'web-app-commit'),
        modules,
        texts: [html, ...texts],
    };
}

function found(snapshot: Snapshot, anchor: Anchor): boolean {
    return snapshot.texts.some(text => typeof anchor === 'string' ? text.includes(anchor) : anchor.test(text));
}

export function anchorReport(anchors: HookAnchors, snapshot: Snapshot): HookAnchorResult[] {
    return Object.entries(anchors).map(([hook, list]) => ({
        hook,
        matched: list.filter(anchor => found(snapshot, anchor)).map(String),
        unmatched: list.filter(anchor => !found(snapshot, anchor)).map(String),
    }));
}

function moduleNames(snapshot: Snapshot | null): Set<string> {
    return new Set(snapshot?.modules.map(file => file.replace(/-\w+\.m?js$/, '')));
}

export function snapshotChanges(anchors: HookAnchors, before: Snapshot | null, after: Snapshot) {
    const beforeNames = moduleNames(before);
    const afterNames = moduleNames(after);
    const unmatchedBefore = before && new Map(anchorReport(anchors, before).map(result => [result.hook, result.unmatched]));

    return {
        version: { before: before?.version ?? null, after: after.version },
        addedModules: [...afterNames].filter(name => !beforeNames.has(name)).sort(),
        removedModules: [...beforeNames].filter(name => !afterNames.has(name)).sort(),
        hooks: anchorReport(anchors, after)
            .map(result => ({ hook: result.hook, before: unmatchedBefore?.get(result.hook) ?? null, after: result.unmatched }))
            .filter(change => change.before === null ? change.after.length > 0 : change.before.join('\n') !== change.after.join('\n')),
    };
}
