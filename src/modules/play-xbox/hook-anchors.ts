export const HOOK_ANCHORS: Record<string, Array<string | RegExp>> = {
    'site-version': [/<meta name="web-app-version" content="[^"]+"/, /<meta name="web-app-commit" content="[^"]+"/],
    router: ['window.__reactRouterDataRouter='],
};
