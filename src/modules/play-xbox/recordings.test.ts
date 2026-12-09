import { describe, expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { RECORDINGS_DIR } from "../../../scripts/snapshot/recordings";
import { sensitiveValues } from "./scrub";

const files = (await readdir(RECORDINGS_DIR).catch(() => [])).filter(name => name.endsWith('.json'));

if (!files.length) {
    console.log(`No API recordings in ${RECORDINGS_DIR} yet; import one with \`bun run snapshot --recordings <export.json>\`.`);
}

describe.skipIf(!files.length)("committed API recordings", () => {
    test.each(files)("%s contains no token-like values or account identifiers", async name => {
        expect(sensitiveValues(JSON.parse(await readFile(join(RECORDINGS_DIR, name), 'utf8')))).toEqual([]);
    });
});
