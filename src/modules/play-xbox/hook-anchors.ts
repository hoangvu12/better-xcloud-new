export const HOOK_ANCHORS: Record<string, Array<string | RegExp>> = {
    'site-version': [/<meta name="web-app-version" content="[^"]+"/, /<meta name="web-app-commit" content="[^"]+"/],
    router: ['window.__reactRouterDataRouter='],
    'request-blocking': [
        '`https://browser.events.data.microsoft.com/OneCollector/1.0/`',
        '`https://dc.services.visualstudio.com`',
        '@o427368.ingest.us.sentry.io/',
        '`https://admin.microsoft.com/api/instrument/logclient`',
        '`fpc.msedge.net/conf/v2/edgewater-gssv-play-prod/fpconfig.min.json`',
        '/v1/client/cte`',
        '`https://arc.msn.com`',
        '`https://chat.xboxlive.com/users/xuid(${this.#i})/chat/auth`',
        '`https://xblmessaging.xboxlive.com/network`',
        '`https://peoplehub.xboxlive.com/users`',
        /getPeoplePath\(`(social|friends|followers|friendrequests|recommendations)`/,
        '`https://notificationinbox.xboxlive.com`',
    ],
    'catalog-lists': [
        'CloudPlayWithTouch:`9c86f07a-f3e8-45ad-82a0-a1f759597059`',
        'CloudPlayWithMouseAndKeyboard:`3aa7a358-f15b-476b-af7e-134a250c08a0`',
        '/sigls/v3`',
        'siglDataMapper=(e,t=!1)=>{try{let[n,...a]=e',
    ],
};
