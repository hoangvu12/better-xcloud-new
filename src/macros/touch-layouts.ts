import { readdirSync, readFileSync } from "node:fs";

const DIR = './src/assets/gh-pages/touch-layouts';

function readJsonDir(dir: string, exclude: string[] = []): Record<string, any> {
    const entries: Record<string, any> = {};
    for (const file of readdirSync(dir)) {
        if (file.endsWith('.json') && !exclude.includes(file)) {
            entries[file.slice(0, -'.json'.length)] = JSON.parse(readFileSync(`${dir}/${file}`, 'utf8'));
        }
    }

    return entries;
}

export function gzippedTouchLayouts(): string {
    const layouts = readJsonDir(`${DIR}/layouts`);
    const titles = readJsonDir(DIR, ['ids.json']);
    for (const [xboxTitleId, title] of Object.entries(titles)) {
        const missing = title.layouts.filter((name: string) => !(name in layouts));
        if (missing.length) {
            throw new Error(`touch layouts for ${xboxTitleId} reference missing layout files: ${missing.join(', ')}`);
        }
    }

    const json = JSON.stringify({ titles, layouts: Object.fromEntries(Object.entries(layouts).map(([name, file]) => [name, file.layouts])) });
    return Buffer.from(Bun.gzipSync(json)).toString('base64');
}
