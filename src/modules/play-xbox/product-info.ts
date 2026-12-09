import type { QueryClient } from "./app-state";
import { DEFAULT_IMAGE_QUALITY } from "./image-quality";

export type ProductInfo = {
    keyArts?: Array<{ imagePurpose: number, uri: string }>,
    xcloud?: { cloudId?: string, supportedInputs: number },
};

export type InputIcon = 'touch' | 'mkb';

const KeyArt = { Hero: 4, SuperHeroArt: 8, Tile: 9, TitledHeroArt: 10 };
const GAME_ART_ORDER = [KeyArt.Hero, KeyArt.SuperHeroArt, KeyArt.TitledHeroArt, KeyArt.Tile];
const GAME_ART_WIDTH = 1920;

const SupportedInput = { NativeTouch: 2, CustomTouchOverlay: 4, MKB: 8, SimulateMKB: 16, GenericTouch: 32, NativeTouchOrCustomTouchOverlay: 64 };
const TOUCH_INPUTS = SupportedInput.NativeTouch | SupportedInput.CustomTouchOverlay | SupportedInput.GenericTouch | SupportedInput.NativeTouchOrCustomTouchOverlay;
const MKB_INPUTS = SupportedInput.MKB | SupportedInput.SimulateMKB;

function isBasicProductInfoQuery(queryKey: unknown[]): boolean {
    return queryKey.at(-3) === 'productInfo' && queryKey.at(-2) === 'basic' && Array.isArray(queryKey.at(-1));
}

export function productInfoIndex(queryClient: QueryClient): Map<string, ProductInfo> {
    const index = new Map<string, ProductInfo>();
    for (const { queryKey, state } of queryClient.getQueryCache().getAll()) {
        if (state.data && isBasicProductInfoQuery(queryKey)) {
            const [productId] = queryKey.at(-1) as [string];
            index.set(productId.toUpperCase(), state.data as ProductInfo);
        }
    }

    return index;
}

export function gameArtUrl(product: ProductInfo, imageQuality: number): string | null {
    const uri = GAME_ART_ORDER.map(purpose => product.keyArts?.find(art => art.imagePurpose === purpose)?.uri).find(Boolean);
    if (!uri) {
        return null;
    }

    const url = new URL(uri, 'https://store-images.s-microsoft.com');
    url.searchParams.set('w', String(GAME_ART_WIDTH));
    imageQuality !== DEFAULT_IMAGE_QUALITY && url.searchParams.set('q', String(imageQuality));
    return url.href;
}

export function inputIcons(product: ProductInfo | undefined, productId: string, custom: { touch: Set<string>, mkb: Set<string> }): InputIcon[] {
    const supportedInputs = product?.xcloud?.supportedInputs ?? 0;
    const id = productId.toUpperCase();
    const icons: InputIcon[] = [];
    ((supportedInputs & TOUCH_INPUTS) || custom.touch.has(id)) && icons.push('touch');
    ((supportedInputs & MKB_INPUTS) || custom.mkb.has(id)) && icons.push('mkb');
    return icons;
}
