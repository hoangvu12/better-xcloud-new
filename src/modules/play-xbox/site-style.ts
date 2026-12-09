import { CE } from "@utils/html";
import { getGlobalPref } from "@utils/pref-utils";
import { GlobalPref } from "@/enums/pref-keys";
import { BlockFeature, UiSection, UiTheme } from "@/enums/pref-values";
import { GamePassCloudGallery } from "@/enums/game-pass-gallery";

const HomeSigl = {
    CLOUD_MOST_POPULAR: '6a589fa0-d493-472b-8e20-3813699d7056',
    RECENTLY_ADDED: '06323672-b8c8-43cc-b0de-32d5a9834749',
    LEAVING_SOON: '31ff2361-2772-4622-849b-f4f1abb4ad1b',
    ALL_GAME_PASS_GAMES: 'af206485-e87d-4624-9007-cb7f6d0cc42e',
};

const sigl = (id: string) => `[data-sigl-id="${id}"]`;
const innermostSectionWith = (selector: string) => `section:has(${selector}):not(:has(section ${selector}))`;

const SECTION_SELECTORS: Record<UiSection, string[]> = {
    [UiSection.NEWS]: ['[data-home-iris-container]'],
    [UiSection.FRIENDS]: ['[data-dynamic-layout-module-type=PlayWithFriends]'],
    [UiSection.NATIVE_MKB]: [sigl(GamePassCloudGallery.CLOUD_MOUSE_AND_KEYBOARD)],
    [UiSection.TOUCH]: [sigl(GamePassCloudGallery.TOUCH)],
    [UiSection.MOST_POPULAR]: [sigl(HomeSigl.CLOUD_MOST_POPULAR)],
    [UiSection.BOYG]: [sigl(GamePassCloudGallery.ALL_BYOG_V3), sigl(GamePassCloudGallery.FRESNO_SYOG)],
    [UiSection.RECENTLY_ADDED]: [sigl(HomeSigl.RECENTLY_ADDED)],
    [UiSection.LEAVING_SOON]: [sigl(HomeSigl.LEAVING_SOON)],
    [UiSection.GENRES]: [innermostSectionWith('[data-testid=home-genres-row-header]')],
    [UiSection.ALL_GAMES]: [sigl(HomeSigl.ALL_GAME_PASS_GAMES), '[data-testid=home-see-all-games-button]'],
};

const OLED_CSS = 'html[data-xds-theme=dark] body{background-color:#000 !important;}html[data-xds-theme=dark] [data-background-fallback-color=default]{display:none !important;}';
const HIDE_SCROLLBAR_CSS = 'html{scrollbar-width:none !important;}';

function hiddenSections(): UiSection[] {
    const sections = getGlobalPref(GlobalPref.UI_HIDE_SECTIONS);
    const friendsBlocked = getGlobalPref(GlobalPref.BLOCK_FEATURES).includes(BlockFeature.FRIENDS);
    return friendsBlocked ? [...sections, UiSection.FRIENDS] : sections;
}

function siteCss(): string {
    const hidden = hiddenSections().flatMap(section => SECTION_SELECTORS[section]);
    return [
        hidden.length ? `${hidden.join(',')}{display:none !important;}` : '',
        getGlobalPref(GlobalPref.UI_THEME) === UiTheme.DARK_OLED ? OLED_CSS : '',
        getGlobalPref(GlobalPref.UI_SCROLLBAR_HIDE) ? HIDE_SCROLLBAR_CSS : '',
    ].join('');
}

function forceAttribute($element: Element, name: string, value: string) {
    const apply = () => $element.getAttribute(name) !== value && $element.setAttribute(name, value);
    apply();
    new MutationObserver(apply).observe($element, { attributeFilter: [name] });
}

export function installSiteStyle() {
    document.documentElement.appendChild(CE('style', false, siteCss()));
    getGlobalPref(GlobalPref.UI_REDUCE_ANIMATIONS) && forceAttribute(document.documentElement, 'data-xds-animation-level', 'off');
}
