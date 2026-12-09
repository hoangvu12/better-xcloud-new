import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { anchorReport, loadSnapshot, snapshotChanges } from "./snapshot";

const tempDirs: string[] = [];

afterAll(() => Promise.all(tempDirs.map(dir => rm(dir, { recursive: true, force: true }))));

async function snapshotDir(version: string, files: Record<string, string>): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'bxc-snapshot-'));
    tempDirs.push(dir);
    await writeFile(join(dir, 'index.html'), `<meta name="web-app-version" content="${version}"/><meta name="web-app-commit" content="c-${version}"/>`);
    await Promise.all(Object.entries(files).map(([name, text]) => writeFile(join(dir, name), text)));
    return dir;
}

const ANCHORS = {
    'site-version': ['<meta name="web-app-version" content="'],
    router: ['window.__reactRouterDataRouter=', /createBrowserRouter\(\w+\)/],
};

describe("anchorReport", () => {
    test("lists matched and unmatched anchors per hook across index.html and the modules", async () => {
        const snapshot = await loadSnapshot(await snapshotDir('v1', {
            'shared-cone-aaaa1111.js': 'a.initialize(),window.__reactRouterDataRouter=a,a}',
        }));

        expect(snapshot!.version).toBe('v1');
        expect(snapshot!.commit).toBe('c-v1');
        expect(anchorReport(ANCHORS, snapshot!)).toEqual([
            { hook: 'site-version', matched: ['<meta name="web-app-version" content="'], unmatched: [] },
            { hook: 'router', matched: ['window.__reactRouterDataRouter='], unmatched: ['/createBrowserRouter\\(\\w+\\)/'] },
        ]);
    });

    test("a missing snapshot folder loads as null", async () => {
        expect(await loadSnapshot(join(tmpdir(), 'bxc-no-such-snapshot'))).toBeNull();
    });
});

describe("snapshotChanges", () => {
    test("reports the version change, modules added and removed by name, and hooks whose anchors changed", async () => {
        const before = await loadSnapshot(await snapshotDir('v1', {
            'shared-cone-aaaa1111.js': 'window.__reactRouterDataRouter=a;createBrowserRouter(x)',
            'StreamPage-bbbb2222.js': '',
            'OldDialog-cccc3333.js': '',
        }));
        const after = await loadSnapshot(await snapshotDir('v2', {
            'shared-cone-dddd4444.js': 'window.__reactRouterDataRouter=a;',
            'StreamPage-eeee5555.js': '',
            'NewDialog-ffff6666.js': '',
        }));

        expect(snapshotChanges(ANCHORS, before, after!)).toEqual({
            version: { before: 'v1', after: 'v2' },
            addedModules: ['NewDialog'],
            removedModules: ['OldDialog'],
            hooks: [{ hook: 'router', before: [], after: ['/createBrowserRouter\\(\\w+\\)/'] }],
        });
    });

    test("with no previous snapshot every hook with an unmatched anchor is reported as changed", async () => {
        const after = await loadSnapshot(await snapshotDir('v2', { 'a-aaaa1111.js': '' }));

        expect(snapshotChanges(ANCHORS, null, after!)).toEqual({
            version: { before: null, after: 'v2' },
            addedModules: ['a'],
            removedModules: [],
            hooks: [{ hook: 'router', before: null, after: ['window.__reactRouterDataRouter=', '/createBrowserRouter\\(\\w+\\)/'] }],
        });
    });
});
