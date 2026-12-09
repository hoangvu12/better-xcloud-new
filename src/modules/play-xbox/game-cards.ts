import { CE, createSvgIcon, secondsToHm } from "@utils/html";
import { BxIcon } from "@utils/bx-icon";
import { XcloudApi } from "@utils/xcloud-api";
import type { AppState } from "./app-state";
import { inputIcons, productInfoIndex, type InputIcon, type ProductInfo } from "./product-info";

const TILE = '[data-product-id]';
const WAIT_TIME_DELAY_MS = 500;
const INPUT_ICONS: Record<InputIcon, string> = { touch: BxIcon.TOUCH_CONTROL_ENABLE, mkb: BxIcon.NATIVE_MKB };

type CustomInputs = { touch: Set<string>, mkb: Set<string> };

function waitTimeDuration(seconds: number) {
    return seconds >= 15 * 60 ? 'long' : seconds >= 10 * 60 ? 'medium' : seconds >= 5 * 60 ? 'short' : '';
}

function replaceBadge($tile: HTMLElement, className: string, $badge: HTMLElement | null) {
    $tile.querySelector(`:scope > .${className}`)?.remove();
    $badge && $tile.insertAdjacentElement('afterbegin', $badge);
}

function renderInputIcons($tile: HTMLElement, productId: string, product: ProductInfo | undefined, custom: CustomInputs) {
    const icons = inputIcons(product, productId, custom);
    replaceBadge($tile, 'bx-game-tile-inputs', icons.length ? CE('div', { class: 'bx-game-tile-inputs' }, ...icons.map(icon => createSvgIcon(INPUT_ICONS[icon]))) : null);
}

async function renderWaitTime($tile: HTMLElement, productId: string, cloudId: string) {
    const seconds = (await XcloudApi.getInstance().getWaitTime(cloudId))?.estimatedAllocationTimeInSeconds;
    if (typeof seconds !== 'number' || $tile.dataset.productId !== productId) {
        return;
    }

    const $badge = CE('div', { class: 'bx-game-tile-wait-time' },
        createSvgIcon(BxIcon.PLAYTIME),
        CE('span', false, seconds < 60 ? `${seconds}s` : secondsToHm(seconds)),
    );
    const duration = waitTimeDuration(seconds);
    duration && ($badge.dataset.duration = duration);
    replaceBadge($tile, 'bx-game-tile-wait-time', $badge);
}

export function installGameCards(appState: AppState, custom: CustomInputs, showWaitTime: boolean) {
    const rendered = new WeakMap<HTMLElement, string>();
    const waitTimeShown = new WeakMap<HTMLElement, string>();
    let frame: number | null = null;
    let waitTimeTimeout: number | null = null;

    const products = () => {
        const queryClient = appState.get('queryClient');
        return queryClient ? productInfoIndex(queryClient) : new Map<string, ProductInfo>();
    };

    const update = () => {
        frame = null;
        const $tiles = Array.from(document.querySelectorAll<HTMLElement>(TILE)).filter($tile => rendered.get($tile) !== $tile.dataset.productId);
        if (!$tiles.length) {
            return;
        }

        const index = products();
        for (const $tile of $tiles) {
            const productId = $tile.dataset.productId!;
            rendered.set($tile, productId);
            renderInputIcons($tile, productId, index.get(productId.toUpperCase()), custom);
        }
    };

    new MutationObserver(() => frame ??= window.requestAnimationFrame(update))
        .observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-product-id'] });

    if (!showWaitTime) {
        return;
    }

    const requestWaitTime = (e: Event) => {
        const $tile = e.target instanceof Element ? e.target.closest<HTMLElement>(TILE) : null;
        const productId = $tile?.dataset.productId;
        if (!$tile || !productId || waitTimeShown.get($tile) === productId) {
            return;
        }

        waitTimeTimeout !== null && window.clearTimeout(waitTimeTimeout);
        waitTimeTimeout = window.setTimeout(() => {
            const cloudId = products().get(productId.toUpperCase())?.xcloud?.cloudId;
            if (cloudId) {
                waitTimeShown.set($tile, productId);
                renderWaitTime($tile, productId, cloudId);
            }
        }, WAIT_TIME_DELAY_MS);
    };

    document.addEventListener('pointerover', requestWaitTime, true);
    document.addEventListener('focusin', requestWaitTime, true);
}
