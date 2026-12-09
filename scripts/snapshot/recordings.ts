import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Exchange, Recording } from "../../src/modules/play-xbox/recorder";
import { scrub } from "../../src/modules/play-xbox/scrub";

export const RECORDINGS_DIR = join(import.meta.dir, '../../src/modules/play-xbox/recordings');

export async function importRecording(exportFile: string, recordingsDir: string): Promise<string[]> {
    const recording: Recording = JSON.parse(scrub(await readFile(exportFile, 'utf8')));
    await mkdir(recordingsDir, { recursive: true });
    const byEndpoint = Map.groupBy(recording.exchanges, (exchange: Exchange) => exchange.endpoint);

    await Promise.all([...byEndpoint].map(([endpoint, exchanges]) => writeFile(
        join(recordingsDir, `${endpoint}.json`),
        JSON.stringify({ site: recording.site, exchanges } satisfies Recording, null, 2) + '\n',
    )));

    return [...byEndpoint.keys()].sort();
}
