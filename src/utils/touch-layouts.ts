import { gzippedTouchLayouts } from "@macros/touch-layouts" with { type: "macro" };

export type TouchLayout = {
    name: string,
    author?: string,
    content: object,
};

export type TitleTouchLayouts = {
    name: string,
    defaultLayout: string,
    layouts: Record<string, TouchLayout>,
};

type Bundle = {
    titles: Record<string, { name: string, default_layout: string, layouts: string[] }>,
    layouts: Record<string, Record<string, TouchLayout>>,
};

let bundle: Promise<Bundle> | undefined;

function decompressBundle(): Promise<Bundle> {
    const gzipped = Uint8Array.from(atob(gzippedTouchLayouts()), char => char.charCodeAt(0));
    return new Response(new Blob([gzipped]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}

export async function titleTouchLayouts(xboxTitleId: string): Promise<TitleTouchLayouts | null> {
    const { titles, layouts } = await (bundle ??= decompressBundle());
    const title = titles[xboxTitleId];
    if (!title) {
        return null;
    }

    return {
        name: title.name,
        defaultLayout: title.default_layout,
        layouts: Object.assign({}, ...title.layouts.map(name => layouts[name])),
    };
}
