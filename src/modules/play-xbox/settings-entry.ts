import { ButtonStyle, createButton } from "@utils/html";
import { addCss } from "@utils/css";
import { STATES } from "@utils/global";
import { t } from "@utils/translation";
import { SettingsDialog } from "@/modules/ui/dialog/settings-dialog";
import { findAncestorProp, hydrationCommitted } from "./react-internals";

const TITLE_BAR_CONTROLS = '#title-bar [role=toolbar] > :last-child';

function openSettings($button: HTMLElement) {
    STATES.isSignedIn = findAncestorProp($button.closest('[role=toolbar]')!, 'isFullySignedIn') === true;
    SettingsDialog.getInstance().show();
}

export async function injectSettingsEntry() {
    const $button: HTMLButtonElement = createButton({
        classes: ['bx-header-settings-button'],
        label: t('better-xcloud'),
        style: ButtonStyle.FROSTED | ButtonStyle.DROP_SHADOW | ButtonStyle.FOCUSABLE,
        onClick: () => openSettings($button),
    });

    const inject = () => {
        const $controls = $button.isConnected ? null : document.querySelector(TITLE_BAR_CONTROLS);
        $controls?.prepend($button);
    };

    await hydrationCommitted();
    addCss();
    inject();
    new MutationObserver(inject).observe(document, { childList: true, subtree: true });
}
