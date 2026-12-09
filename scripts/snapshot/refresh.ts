#!/usr/bin/env bun
import { mkdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { HOOK_ANCHORS } from "../../src/modules/play-xbox/hook-anchors";
import { downloadModuleGraph } from "./module-graph";
import { importRecording, RECORDINGS_DIR } from "./recordings";
import { anchorReport, loadSnapshot, SNAPSHOT_DIR, snapshotChanges } from "./snapshot";

const SITE_ORIGIN = 'https://play.xbox.com';
const nextDir = join(dirname(SNAPSHOT_DIR), 'next');

const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: { recordings: { type: 'string', multiple: true } },
});

for (const exportFile of values.recordings ?? []) {
    const endpoints = await importRecording(exportFile, RECORDINGS_DIR);
    console.log(`Imported ${exportFile} into ${RECORDINGS_DIR}: ${endpoints.join(', ') || 'no exchanges'}`);
}

await rm(nextDir, { recursive: true, force: true });
await mkdir(nextDir, { recursive: true });

console.log(`Downloading the ${SITE_ORIGIN} module graph into ${nextDir}`);
const { modules, failed } = await downloadModuleGraph(SITE_ORIGIN, nextDir);

const before = await loadSnapshot(SNAPSHOT_DIR);
const after = (await loadSnapshot(nextDir))!;
const changes = snapshotChanges(HOOK_ANCHORS, before, after);

await rm(SNAPSHOT_DIR, { recursive: true, force: true });
await rename(nextDir, SNAPSHOT_DIR);

console.log(`Snapshot ${after.version} (commit ${after.commit}): ${modules.length} modules in ${SNAPSHOT_DIR}`);
if (failed.length) {
    console.log(`Failed to download ${failed.length}: ${failed.join(', ')}`);
}

console.log(`\nSince the previous snapshot (${changes.version.before ?? 'none'}):`);
console.log(`  modules added (${changes.addedModules.length}): ${changes.addedModules.join(', ')}`);
console.log(`  modules removed (${changes.removedModules.length}): ${changes.removedModules.join(', ')}`);
for (const { hook, before, after } of changes.hooks) {
    console.log(`  ${hook}: unmatched ${before === null ? '?' : before.length} -> ${after.length}${after.length ? ` (${after.join(' | ')})` : ''}`);
}
if (!changes.hooks.length) {
    console.log('  no hook anchor changes');
}

console.log('\nHook anchors:');
for (const { hook, matched, unmatched } of anchorReport(HOOK_ANCHORS, after)) {
    console.log(`  ${unmatched.length ? 'UNMATCHED' : 'matched  '} ${hook}: ${matched.length}/${matched.length + unmatched.length}`);
}
