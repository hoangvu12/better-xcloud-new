import { describe, expect, test } from "bun:test";
import { gameArtUrl, inputIcons, productInfoIndex, type ProductInfo } from "./product-info";

const KeyArt = { BoxArt: 2, Hero: 4, SuperHeroArt: 8, Tile: 9 };
const SupportedInput = { Controller: 1, NativeTouch: 2, MKB: 8 };

function queryClient(queries: Array<{ queryKey: unknown[], data: unknown }>) {
    return {
        getQueryData: () => undefined,
        getQueryCache: () => ({
            getAll: () => queries.map(({ queryKey, data }) => ({ queryKey, state: { data } })),
            subscribe: () => () => {},
        }),
    };
}

describe("productInfoIndex", () => {
    test("finds the catalog's basic product info by product ID in any letter case", () => {
        const product: ProductInfo = { xcloud: { cloudId: 'ALBIONONLINE', supportedInputs: SupportedInput.Controller } };
        const client = queryClient([
            { queryKey: ['system', 'catalog', 'productInfo', 'detailed', ['9NBLGGH4R315']], data: { ProductTitle: 'Detailed' } },
            { queryKey: ['system', 'catalog', 'productInfo', 'basic', ['9nblggh4r315']], data: product },
        ]);

        expect(productInfoIndex(client).get('9NBLGGH4R315')).toBe(product);
    });
});

describe("gameArtUrl", () => {
    test("prefers hero art, capped at 1920 px wide", () => {
        const product = { keyArts: [{ imagePurpose: KeyArt.Tile, uri: 'https://store-images.s-microsoft.com/image/tile' }, { imagePurpose: KeyArt.Hero, uri: '//store-images.s-microsoft.com/image/hero' }] };

        expect(gameArtUrl(product, 90)).toBe('https://store-images.s-microsoft.com/image/hero?w=1920');
    });

    test("falls back to the tile and applies a non-default image quality", () => {
        const product = { keyArts: [{ imagePurpose: KeyArt.BoxArt, uri: 'https://store-images.s-microsoft.com/image/box' }, { imagePurpose: KeyArt.Tile, uri: 'https://store-images.s-microsoft.com/image/tile' }] };

        expect(gameArtUrl(product, 50)).toBe('https://store-images.s-microsoft.com/image/tile?w=1920&q=50');
    });

    test("has no art for a product without key art", () => {
        expect(gameArtUrl({}, 90)).toBeNull();
    });
});

describe("inputIcons", () => {
    const noCustom = { touch: new Set<string>(), mkb: new Set<string>() };

    test("shows touch and mouse-and-keyboard icons from the catalog's supported inputs, not the controller", () => {
        expect(inputIcons({ xcloud: { supportedInputs: SupportedInput.Controller | SupportedInput.NativeTouch | SupportedInput.MKB } }, '9ABC', noCustom)).toEqual(['touch', 'mkb']);
        expect(inputIcons({ xcloud: { supportedInputs: SupportedInput.Controller } }, '9ABC', noCustom)).toEqual([]);
    });

    test("adds icons for games with a custom touch layout or forced native mouse and keyboard", () => {
        const custom = { touch: new Set(['9ABC']), mkb: new Set(['9ABC']) };

        expect(inputIcons({ xcloud: { supportedInputs: SupportedInput.Controller } }, '9abc', custom)).toEqual(['touch', 'mkb']);
        expect(inputIcons(undefined, '9ABC', custom)).toEqual(['touch', 'mkb']);
    });
});
