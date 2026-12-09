import { writeFile } from "node:fs/promises";
import { join } from "node:path";

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const ASSET_REFERENCE = /["'(`]((?:\/|\.\/|\.\.\/)?(?:assets\/)?[\w.\-]+-\w{6,10}\.(?:js|mjs|wasm|css))["'`)]/g;
const CONCURRENCY = 16;

async function getText(url: string): Promise<string> {
    const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (!response.ok) {
        throw new Error(`${response.status} ${url}`);
    }

    return response.text();
}

function referencedModules(text: string): string[] {
    return [...text.matchAll(ASSET_REFERENCE)]
        .map(match => match[1].split('/').pop()!)
        .filter(name => name.endsWith('.js') || name.endsWith('.mjs'));
}

export async function downloadModuleGraph(origin: string, outDir: string): Promise<{ modules: string[], failed: string[] }> {
    const html = await getText(`${origin}/`);
    await writeFile(join(outDir, 'index.html'), html);

    const seen = new Set<string>();
    const modules: string[] = [];
    const failed: string[] = [];
    let queue = referencedModules(html);

    while (queue.length) {
        const batch = [...new Set(queue)].filter(name => !seen.has(name));
        batch.forEach(name => seen.add(name));
        queue = [];

        for (let i = 0; i < batch.length; i += CONCURRENCY) {
            await Promise.all(batch.slice(i, i + CONCURRENCY).map(async name => {
                let text: string;
                try {
                    text = await getText(`${origin}/assets/${name}`);
                } catch {
                    failed.push(name);
                    return;
                }

                await writeFile(join(outDir, name), text);
                modules.push(name);
                queue.push(...referencedModules(text));
            }));
        }
    }

    return { modules: modules.sort(), failed: failed.sort() };
}
