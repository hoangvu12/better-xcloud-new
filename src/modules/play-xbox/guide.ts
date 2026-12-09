import { STATES } from "@utils/global";
import { TrueAchievements } from "@utils/true-achievements";
import { GuideMenu } from "@/modules/ui/guide-menu";
import type { AppObjects, AppState } from "./app-state";
import { guideAchievementOf, type GuideAchievement } from "./guide-route";

const LANDING_PAGE = 'guide-jump-landing-page';
const GUIDE_BUTTONS_CLASS = 'bx-guide-home-buttons';

function openGuideAchievement(routers: AppObjects['routers']): GuideAchievement | null {
    for (const { router } of routers.routers.values()) {
        const achievement = guideAchievementOf(router.history.location.pathname);
        if (achievement) {
            return achievement;
        }
    }

    return null;
}

export function installGuide(appState: AppState) {
    const inject = () => {
        const $landing = document.getElementById(LANDING_PAGE);
        if ($landing && !$landing.nextElementSibling?.classList.contains(GUIDE_BUTTONS_CLASS)) {
            GuideMenu.getInstance().injectAfter($landing, STATES.isPlaying);
        }

        const routers = appState.get('routers');
        const achievement = routers ? openGuideAchievement(routers) : null;
        const $page = achievement ? document.getElementById(achievement.pageId) : null;
        if (achievement && $page) {
            TrueAchievements.getInstance().injectLinkAfter($page, achievement.xboxTitleId, achievement.achievementId);
        }
    };

    new MutationObserver(inject).observe(document.documentElement, { childList: true, subtree: true });
}
