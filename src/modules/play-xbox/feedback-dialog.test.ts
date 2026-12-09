import { describe, expect, test } from "bun:test";
import type { AppObjects, DialogOpenRequest } from "./app-state";
import { skipPostStreamFeedback } from "./feedback-dialog";

function dialogSystem() {
    const opened: string[] = [];
    const gameBarGuide = {
        shouldIntercept: (request: DialogOpenRequest) => request.key === '/dialog/guide',
        open: (request: DialogOpenRequest) => { opened.push(`game bar ${request.key}`); },
    };
    const dialogs = {
        openBridges: [gameBarGuide] as AppObjects['dialogs']['openBridges'],
        mutations: { closeAll: { execute: async () => {} } },
        async open(request: DialogOpenRequest) {
            for (const bridge of dialogs.openBridges) {
                if (await bridge.shouldIntercept(request)) {
                    return bridge.open(request);
                }
            }

            opened.push(`${request.key} ${request.props?.feedbackTag}`);
        },
    };

    return { dialogs, opened };
}

describe("skipPostStreamFeedback", () => {
    test("the automatic post-stream feedback dialog never opens, feedback the player asks for and other dialogs still do", async () => {
        const { dialogs, opened } = dialogSystem();
        const skipped: DialogOpenRequest[] = [];
        skipPostStreamFeedback(dialogs, request => { skipped.push(request); });

        const postStream = { key: '/dialog/feedback', props: { feedbackType: 'PostStream', feedbackTag: 'PostStream' } };
        await dialogs.open(postStream);
        await dialogs.open({ key: '/dialog/feedback', props: { feedbackType: 'PostStream', feedbackTag: 'ErrorDialog' } });
        await dialogs.open({ key: '/dialog/feedback', props: { feedbackType: 'InStream', feedbackTag: 'GuideInStream' } });
        await dialogs.open({ key: '/dialog/feedback', props: { feedbackType: 'OutOfStream', feedbackTag: 'GuideOutOfStream' } });
        await dialogs.open({ key: '/dialog/guide' });

        expect(opened).toEqual(['/dialog/feedback ErrorDialog', '/dialog/feedback GuideInStream', '/dialog/feedback GuideOutOfStream', 'game bar /dialog/guide']);
        expect(skipped).toEqual([postStream]);
    });
});
