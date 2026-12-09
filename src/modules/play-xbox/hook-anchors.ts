export const HOOK_ANCHORS: Record<string, Array<string | RegExp>> = {
    'site-version': [/<meta name="web-app-version" content="[^"]+"/, /<meta name="web-app-commit" content="[^"]+"/],
    router: ['window.__reactRouterDataRouter='],
    territory: ['Invalid territory specified via cookie', /=`territory`/, 'unsupportedMarkets'],
    'ip-territory': ['`experimentationInfo_user`', '`experimentationInfo_anonymous`', 'version:`2.0`,timestamp:Date.now(),data:JSON.stringify(', '.trafficFilters.territory', /<script id="__SSR_LOADER_DATA__" type="application\/json"[^>]*>\{"json":/, /=`__SSR_LOADER_DATA__`/],
    region: ['/v2/login/user`', 'offeringSettings.allowRegionSelection', /\.isDefault\?\w+\.unshift\(/, /fetcher:async\(\[\w+\]\)=>\w+\(globalThis\.fetch,/, '`https://gears.xboxservices.com/`', 'buildUrl(`Assignments/experimentation`)', '`https://emerald.xboxservices.com/xboxcomfd/`', 'new URL(`experimentation`,this.baseUrl)'],
};
