import { ButtonStyle, createButton } from "@utils/html";
import { addCss } from "@utils/css";
import { STATES } from "@utils/global";
import { t } from "@utils/translation";
import { SettingsDialog } from "@/modules/ui/dialog/settings-dialog";
import { findAncestorProp, isHydrationCommitted } from "./react-internals";

const TITLE_BAR_CONTROLS = '#title-bar [role=toolbar] > :last-child';
const HYDRATION_POLL_MS = 100;
const TIMEOUT_AFTER_LOAD_MS = 10_000;

function openSettings($button: HTMLElement) {
    STATES.isSignedIn = findAncestorProp($button.closest('[role=toolbar]')!, 'isFullySignedIn') === true;
    SettingsDialog.getInstance().show();
}

export function injectSettingsEntry(): Promise<void> {
    return new Promise((resolve, reject) => {
        const $button: HTMLButtonElement = createButton({
            classes: ['bx-header-settings-button'],
            label: t('better-xcloud'),
            style: ButtonStyle.FROSTED | ButtonStyle.DROP_SHADOW | ButtonStyle.FOCUSABLE,
            onClick: () => openSettings($button),
        });

        const inject = () => {
            const $controls = $button.isConnected ? null : document.querySelector(TITLE_BAR_CONTROLS);
            if ($controls) {
                $controls.prepend($button);
                resolve();
            }
        };

        const hydrationPoll = window.setInterval(() => {
            if (!isHydrationCommitted(document.documentElement)) {
                return;
            }

            window.clearInterval(hydrationPoll);
            addCss();
            inject();
            new MutationObserver(inject).observe(document.documentElement, { childList: true, subtree: true });
        }, HYDRATION_POLL_MS);

        window.addEventListener('load', () => {
            window.setTimeout(() => {
                window.clearInterval(hydrationPoll);
                reject(new Error(isHydrationCommitted(document.documentElement)
                    ? `${TITLE_BAR_CONTROLS} not found ${TIMEOUT_AFTER_LOAD_MS} ms after load`
                    : `React hydration not committed ${TIMEOUT_AFTER_LOAD_MS} ms after load`));
            }, TIMEOUT_AFTER_LOAD_MS);
        }, { once: true });
    });
}
