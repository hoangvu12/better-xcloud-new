import type { AppObjects, DialogOpenRequest } from "./app-state";

export function skipPostStreamFeedback(dialogs: AppObjects['dialogs'], onSkipped: (request: DialogOpenRequest) => void) {
    dialogs.openBridges.push({
        shouldIntercept: request => request.props?.feedbackType === 'PostStream',
        open: onSkipped,
    });
}
