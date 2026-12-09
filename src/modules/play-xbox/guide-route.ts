const ACHIEVEMENTS_PATH = /\/guide\/jump\/achievements\/(\d+)$/;
const ACHIEVEMENT_DETAIL_PATH = /\/guide\/jump\/achievement-detail\/(\d+)\/([^/]+)$/;

export type GuideAchievement = { pageId: string, xboxTitleId: string, achievementId?: string };

export function guideAchievementOf(pathname: string): GuideAchievement | null {
    const detail = ACHIEVEMENT_DETAIL_PATH.exec(pathname);
    if (detail) {
        return { pageId: 'guide-achievement-detail', xboxTitleId: detail[1], achievementId: decodeURIComponent(detail[2]) };
    }

    const list = ACHIEVEMENTS_PATH.exec(pathname);
    return list && { pageId: 'guide-achievements-page', xboxTitleId: list[1] };
}
