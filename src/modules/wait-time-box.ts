import { CE } from "@utils/html";
import { getPreferredServerRegion } from "@utils/region";
import { t } from "@utils/translation";

function secondsToString(seconds: number) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return (m > 0 ? `${m}m` : '') + `${s}s`.padStart(3, '0');
}

export class WaitTimeBox {
    #$box: HTMLElement | null = null;
    #$estimated = CE('span');
    #$countdown = CE('span');
    #interval: number | null = null;
    #originalTitle: string | null = null;

    show(seconds: number, estimatedEnd: string) {
        this.#stopCountdown();
        this.#originalTitle ??= document.title;
        if (!this.#$box) {
            this.#$box = CE('div', { class: 'bx-wait-time-box' },
                CE('label', false, t('server')),
                CE('span', false, getPreferredServerRegion() ?? ''),
                CE('label', false, t('wait-time-estimated')),
                this.#$estimated,
                CE('label', false, t('wait-time-countdown')),
                this.#$countdown,
            );
            document.documentElement.appendChild(this.#$box);
        }

        this.#$box.classList.remove('bx-gone');
        this.#$estimated.textContent = `${estimatedEnd} (${secondsToString(seconds)})`;

        let secondsLeft = seconds;
        const render = () => {
            this.#$countdown.textContent = secondsToString(secondsLeft);
            document.title = `[${this.#$countdown.textContent}] ${this.#originalTitle}`;
        };

        render();
        this.#interval = window.setInterval(() => {
            secondsLeft--;
            render();
            secondsLeft <= 0 && this.#stopCountdown();
        }, 1000);
    }

    hide() {
        this.#stopCountdown();
        this.#$box?.classList.add('bx-gone');
        if (this.#originalTitle !== null) {
            document.title = this.#originalTitle;
            this.#originalTitle = null;
        }
    }

    #stopCountdown() {
        this.#interval !== null && window.clearInterval(this.#interval);
        this.#interval = null;
    }
}
