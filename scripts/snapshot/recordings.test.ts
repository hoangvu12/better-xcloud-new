import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { importRecording } from "./recordings";

const tempDirs: string[] = [];

afterAll(() => Promise.all(tempDirs.map(dir => rm(dir, { recursive: true, force: true }))));

async function tempDir(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'bxc-recordings-'));
    tempDirs.push(dir);
    return dir;
}

function exchange(endpoint: string, responseBody: string) {
    return { endpoint, method: 'GET', url: `https://weu.core.gssv-play-prod.xboxlive.com/${endpoint}`, status: 200, requestHeaders: {}, requestBody: null, responseBody };
}

describe("importRecording", () => {
    test("writes one file per endpoint, rescrubbed, and leaves endpoints the export did not capture untouched", async () => {
        const exportDir = await tempDir();
        const recordingsDir = await tempDir();
        const exportFile = join(exportDir, 'bxc-recordings.json');
        await writeFile(join(recordingsDir, 'ice.json'), '{"previous":true}');
        await writeFile(exportFile, JSON.stringify({
            site: { version: 'v2', commit: 'c2' },
            exchanges: [
                exchange('login', '{"gsToken":"left-by-an-older-scrubber","market":"US"}'),
                exchange('waittime', '{"estimatedTotalWaitTimeInSeconds":12}'),
                exchange('login', '{"gsToken":"<scrubbed>","market":"GB"}'),
            ],
        }));

        expect(await importRecording(exportFile, recordingsDir)).toEqual(['login', 'waittime']);

        expect((await readdir(recordingsDir)).sort()).toEqual(['ice.json', 'login.json', 'waittime.json']);
        expect(await readFile(join(recordingsDir, 'ice.json'), 'utf8')).toBe('{"previous":true}');
        expect(JSON.parse(await readFile(join(recordingsDir, 'login.json'), 'utf8'))).toEqual({
            site: { version: 'v2', commit: 'c2' },
            exchanges: [
                exchange('login', '{"gsToken":"<scrubbed>","market":"US"}'),
                exchange('login', '{"gsToken":"<scrubbed>","market":"GB"}'),
            ],
        });
    });
});
