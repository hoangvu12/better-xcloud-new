import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { downloadModuleGraph } from "./module-graph";

const SITE: Record<string, string> = {
    '/': '<html><head><meta name="web-app-version" content="v1"/>'
        + '<link rel="modulepreload" href="/assets/entry.client-ab12cd34.js"/>'
        + '<link rel="stylesheet" href="/assets/root-zz99yy88.css"/></head></html>',
    '/assets/entry.client-ab12cd34.js': 'import{a}from"./shared-cone-ef56gh78.js";import(`./StreamPage-ij90kl12.js`)',
    '/assets/shared-cone-ef56gh78.js': 'export const a=1;const m=["assets/StreamPage-ij90kl12.js","./Gone-mn34op56.js"]',
    '/assets/StreamPage-ij90kl12.js': 'import"./shared-cone-ef56gh78.js";',
};

const server = Bun.serve({
    port: 0,
    fetch(request) {
        const body = SITE[new URL(request.url).pathname];
        return body === undefined ? new Response('not found', { status: 404 }) : new Response(body);
    },
});
const outDirs: string[] = [];

afterAll(async () => {
    server.stop(true);
    await Promise.all(outDirs.map(dir => rm(dir, { recursive: true, force: true })));
});

describe("downloadModuleGraph", () => {
    test("downloads index.html and every JS module reachable from it, and reports the ones that failed", async () => {
        const outDir = await mkdtemp(join(tmpdir(), 'bxc-graph-'));
        outDirs.push(outDir);

        const result = await downloadModuleGraph(server.url.origin, outDir);

        expect((await readdir(outDir)).sort()).toEqual([
            'StreamPage-ij90kl12.js',
            'entry.client-ab12cd34.js',
            'index.html',
            'shared-cone-ef56gh78.js',
        ]);
        expect(await readFile(join(outDir, 'StreamPage-ij90kl12.js'), 'utf8')).toBe(SITE['/assets/StreamPage-ij90kl12.js']);
        expect(result.failed).toEqual(['Gone-mn34op56.js']);
    });
});
