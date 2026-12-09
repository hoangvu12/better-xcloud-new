import { BxIcon, type BxIconRaw } from "@utils/bx-icon";
import { createSvgIcon } from "@utils/html";
import { t } from "@utils/translation";
import { STATES } from "@utils/global";
import { BxEventBus } from "@utils/bx-event-bus";
import { GameBar } from "@/modules/game-bar/game-bar";
import { StreamBadges } from "@/modules/stream/stream-badges";
import { StreamStats } from "@/modules/stream/stream-stats";
import { SettingsDialog } from "@/modules/ui/dialog/settings-dialog";
import { homeUrl } from "@/modules/ui/ui";
import type { MicrophoneState } from "@/modules/shortcuts/microphone-shortcut";
import type { AppState } from "./app-state";

const HUD_GUIDE_BUTTON = 'NexusId';
const HUD_BUTTONS = 'div[aria-hidden]';
const HUD_STREAM_MENU_BUTTON = 'button[aria-expanded]';
const HUD_TOGGLE = 'button[data-testid=stream-quick-actions-toggle]';
const STREAM_MENU = '[role=menubar]';
const DIALOG_STACK = 'popup-dialog';
const NO_DIALOG = '/dialog';
const MICROPHONE_STATE_CHANGED = 'microphoneStateChangedEvent';
const INTERACTION_STATE = /^data-(hovered|pressed|focused|focus-visible)$/;

function cloneIconButton($template: Element, label: string, icon: BxIconRaw, onClick: ($button: HTMLElement) => void): HTMLElement {
    const $item = $template.cloneNode(true) as HTMLElement;
    $item.removeAttribute('id');
    for (const $node of [$item, ...Array.from($item.querySelectorAll('*'))]) {
        Array.from($node.attributes).filter(({ name }) => INTERACTION_STATE.test(name)).forEach(({ name }) => $node.removeAttribute(name));
    }

    const $button = $item.matches('button') ? $item : $item.querySelector('button')!;
    $button.setAttribute('aria-label', label);
    $button.title = label;
    $button.addEventListener('click', e => {
        e.preventDefault();
        onClick($button);
    });

    const $orgSvg = $button.querySelector('svg')!;
    const $svg = createSvgIcon(icon);
    $svg.setAttribute('class', $orgSvg.getAttribute('class') ?? '');
    $svg.style.fill = 'none';
    $orgSvg.replaceWith($svg);
    return $item;
}

function markStatsButton($button: HTMLElement) {
    const stats = StreamStats.getInstance();
    $button.classList.toggle('bx-stream-menu-button-on', !stats.isHidden() && !stats.isGlancing());
}

function hudButtons() {
    const $guide = document.getElementById(HUD_GUIDE_BUTTON);
    const $container = $guide?.closest<HTMLElement>(HUD_BUTTONS);
    return $guide && $container ? { $guide, $container } : null;
}

function isCollapsed($hudButtons: HTMLElement) {
    return $hudButtons.getAttribute('aria-hidden') === 'true';
}

function showStreamMenu() {
    const hud = hudButtons();
    if (!hud) {
        return;
    }

    const open = () => (hud.$container.querySelector<HTMLElement>(HUD_STREAM_MENU_BUTTON) ?? hud.$guide).click();
    if (!isCollapsed(hud.$container)) {
        open();
        return;
    }

    const expanded = new MutationObserver(() => {
        if (!isCollapsed(hud.$container)) {
            expanded.disconnect();
            open();
        }
    });
    expanded.observe(hud.$container, { attributes: true, attributeFilter: ['aria-hidden'] });
    document.querySelector<HTMLElement>(HUD_TOGGLE)!.click();
}

export function installStreamUi(appState: AppState) {
    let $hudButtons: HTMLElement[] | undefined;
    let $menuButtons: HTMLElement[] | undefined;
    let hudExpanded: boolean | undefined;
    let dialogOpen = false;
    let siteUiOpen = false;

    const injectHud = () => {
        const hud = hudButtons();
        if (!hud) {
            return;
        }

        $hudButtons ??= [
            cloneIconButton(hud.$guide, t('better-xcloud'), BxIcon.BETTER_XCLOUD, () => SettingsDialog.getInstance().show()),
            cloneIconButton(hud.$guide, t('stream-stats'), BxIcon.STREAM_STATS, async $button => {
                await StreamStats.getInstance().toggle();
                markStatsButton($button);
            }),
        ];

        if (!$hudButtons[0].isConnected) {
            markStatsButton($hudButtons[1]);
            Array.from(hud.$container.children).find($child => $child.contains(hud.$guide))!.before(...$hudButtons);
        }

        const expanded = !isCollapsed(hud.$container);
        if (expanded !== hudExpanded) {
            hudExpanded = expanded;
            BxEventBus.Stream.emit('ui.streamHud.rendered', { expanded });
        }
    };

    const injectStreamMenu = () => {
        const $menubar = document.querySelector(STREAM_MENU);
        if (!$menubar) {
            return;
        }

        const $close = $menubar.parentElement!.firstElementChild!;
        $menuButtons ??= [
            cloneIconButton($close, t('reload-page'), BxIcon.REFRESH, () => confirm(t('confirm-reload-stream')) && window.location.reload()),
            cloneIconButton($close, t('back-to-home'), BxIcon.HOME, () => confirm(t('back-to-home-confirm')) && (window.location.href = homeUrl())),
        ];

        if (!$menuButtons[0].isConnected) {
            $close.after(...$menuButtons);
            STATES.currentStream.peerConnection && StreamBadges.getInstance().render().then($badges => $menubar.after($badges));
        }
    };

    const syncSiteUi = () => {
        const dialogStack = appState.get('routers')?.routers.get(DIALOG_STACK)?.router.history;
        const isDialogOpen = !!dialogStack && dialogStack.location.pathname !== NO_DIALOG;
        if (isDialogOpen !== dialogOpen) {
            dialogOpen = isDialogOpen;
            BxEventBus.Script.emit(isDialogOpen ? 'dialog.shown' : 'dialog.dismissed', {});
        }

        const isSiteUiOpen = isDialogOpen || !!document.querySelector(STREAM_MENU);
        if (STATES.isPlaying && isSiteUiOpen !== siteUiOpen) {
            siteUiOpen = isSiteUiOpen;
            isSiteUiOpen ? GameBar.getInstance()?.disable() : GameBar.getInstance()?.enable();
        }
    };

    BxEventBus.Stream.on('state.playing', () => {
        const gameBar = GameBar.getInstance();
        if (gameBar) {
            gameBar.reset();
            gameBar.enable();
            gameBar.showBar();
        }
    });

    BxEventBus.Stream.on('state.stopped', () => {
        GameBar.getInstance()?.disable();
        StreamBadges.getInstance().destroy();
        hudExpanded = undefined;
        siteUiOpen = false;
    });

    const emitMicrophoneState = () => {
        const state = appState.get('streamSession')?.microphoneState;
        state && BxEventBus.Stream.emit('microphone.state.changed', { state: state as MicrophoneState });
    };

    appState.subscribe('streamSession', (session, previous) => {
        previous?.removeEventListener(MICROPHONE_STATE_CHANGED, emitMicrophoneState);
        session?.addEventListener(MICROPHONE_STATE_CHANGED, emitMicrophoneState);
    });

    window.BX_EXPOSED.showStreamMenu = showStreamMenu;

    new MutationObserver(() => {
        injectHud();
        injectStreamMenu();
        syncSiteUi();
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-hidden'] });
}
