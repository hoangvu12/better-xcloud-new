import { describe, expect, test } from "bun:test";
import type { AppObjects, DialogOpenRequest } from "./app-state";
import { skipPostStreamFeedback } from "./feedback-dialog";

function dialogSystem() {
    const opened: string[] = [];
    const dialogs = {
        openBridges: [] as AppObjects['dialogs']['openBridges'],
        mutations: { closeAll: { execute: async () => {} } },
        async open(request: DialogOpenRequest) {
            for (const bridge of dialogs.openBridges) {
                if (await bridge.shouldIntercept(request)) {
                    return bridge.open(request);
                }
            }

            opened.push(`${request.key} ${request.props?.feedbackType}`);
        },
    };

    return { dialogs, opened };
}

describe("skipPostStreamFeedback", () => {
    test("the post-stream feedback dialog never opens, other feedback and dialogs still do", async () => {
        const { dialogs, opened } = dialogSystem();
        const skipped: DialogOpenRequest[] = [];
        skipPostStreamFeedback(dialogs, request => { skipped.push(request); });

        const postStream = { key: '/dialog/feedback', props: { feedbackType: 'PostStream', feedbackTag: 'PostStream' } };
        await dialogs.open(postStream);
        await dialogs.open({ key: '/dialog/feedback', props: { feedbackType: 'InStream' } });
        await dialogs.open({ key: '/dialog/guide' });

        expect(opened).toEqual(['/dialog/feedback InStream', '/dialog/guide undefined']);
        expect(skipped).toEqual([postStream]);
    });
});
