export const HOOK_ANCHORS: Record<string, Array<string | RegExp>> = {
    'site-version': [/<meta name="web-app-version" content="[^"]+"/, /<meta name="web-app-commit" content="[^"]+"/],
    router: ['window.__reactRouterDataRouter='],
    territory: ['Invalid territory specified via cookie', /=`territory`/, 'unsupportedMarkets'],
    region: ['/v2/login/user`', 'offeringSettings.allowRegionSelection', /\.isDefault\?\w+\.unshift\(/, /fetcher:async\(\[\w+\]\)=>\w+\(globalThis\.fetch,/],
};
