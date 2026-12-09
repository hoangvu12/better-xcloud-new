#!/usr/bin/env bun
import { $ } from "bun";
import { watch } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const PORT = 4949;
const SCRIPT_PATH = '/better-xcloud.user.js';
const LOADER_PATH = '/dev-loader.user.js';

const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: { checkout: { type: 'string' } },
});

async function mainCheckout(): Promise<string> {
    const commonGitDir = await $`git rev-parse --path-format=absolute --git-common-dir`.cwd(import.meta.dir).text();
    return dirname(commonGitDir.trim());
}

const checkout = resolve(values.checkout ?? await mainCheckout());
const outdir = join(tmpdir(), 'better-xcloud-dev');
const builtScript = join(outdir, 'better-xcloud.pretty.user.js');

let building = false;
let rebuildQueued = false;

async function build() {
    if (building) {
        rebuildQueued = true;
        return;
    }

    building = true;
    console.log(`Building ${checkout}`);
    const result = await $`bun build.ts --version dev --pretty --outdir ${outdir}`.cwd(checkout).nothrow().quiet();
    console.log(result.exitCode === 0 ? `Built ${builtScript}` : `Build failed, still serving the previous build:\n${result.stderr}`);
    building = false;

    if (rebuildQueued) {
        rebuildQueued = false;
        await build();
    }
}

await build();

let debounce: Timer | undefined;
watch(join(checkout, 'src'), { recursive: true }, (_event, filename) => {
    if (filename && /patcher[\\/]patches[\\/][^\\/]+\.js$/.test(filename)) {
        return;
    }

    clearTimeout(debounce);
    debounce = setTimeout(build, 300);
});

Bun.serve({
    hostname: '127.0.0.1',
    port: PORT,
    fetch(req) {
        const file = {
            [SCRIPT_PATH]: builtScript,
            [LOADER_PATH]: join(import.meta.dir, 'dev-loader.user.js'),
        }[new URL(req.url).pathname];

        if (!file) {
            return new Response('Not found', { status: 404 });
        }

        return new Response(Bun.file(file), {
            headers: {
                'Content-Type': 'text/javascript; charset=utf-8',
                'Cache-Control': 'no-store',
            },
        });
    },
});

console.log(`Serving http://127.0.0.1:${PORT}${SCRIPT_PATH}, rebuilding on changes in ${join(checkout, 'src')}`);
console.log(`Install the loader once from http://127.0.0.1:${PORT}${LOADER_PATH}`);
