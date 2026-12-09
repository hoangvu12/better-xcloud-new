import { describe, expect, test } from "bun:test";
import { guideAchievementOf } from "./guide-route";

describe("guideAchievementOf", () => {
    test("reads the Xbox title id of the guide's achievements list and the achievement id of its detail page", () => {
        expect(guideAchievementOf('/dialog/guide/jump/achievements/1717113201')).toEqual({ pageId: 'guide-achievements-page', xboxTitleId: '1717113201' });
        expect(guideAchievementOf('/dialog/guide/jump/achievement-detail/1717113201/42')).toEqual({ pageId: 'guide-achievement-detail', xboxTitleId: '1717113201', achievementId: '42' });
    });

    test("ignores other guide pages and site routes", () => {
        expect(guideAchievementOf('/dialog/guide/jump')).toBeNull();
        expect(guideAchievementOf('/dialog/guide/jump/recent-achievements')).toBeNull();
        expect(guideAchievementOf('/play/launch/halo/9PP5G1F0C2B6')).toBeNull();
    });
});
