import { isCloudLogin } from "./region";

export type CloudLogin = { region: ServerRegion, gsToken: string };

type WaitTimeHandlers = {
    onLogin(login: CloudLogin): void,
    onWaitTime(waitTime: XcloudWaitTimeInfo): void,
};

function isCloudWaitTime(url: string) {
    const { host, pathname } = new URL(url);
    return host.endsWith('.gssv-play-prod.xboxlive.com') && !host.startsWith('xhome.') && pathname.startsWith('/v1/waittime/');
}

export function waitTimeFetch(nativeFetch: typeof fetch, handlers: WaitTimeHandlers): typeof fetch {
    return async function (input: RequestInfo | URL, init?: RequestInit) {
        const url = input instanceof Request ? input.url : String(input);
        const response = await nativeFetch(input, init);
        if (!response.ok) {
            return response;
        }

        if (isCloudLogin(url)) {
            const login = await response.clone().json();
            const region = login.offeringSettings.regions.find((region: ServerRegion) => region.isDefault);
            region && handlers.onLogin({ region, gsToken: login.gsToken });
        } else if (isCloudWaitTime(url)) {
            handlers.onWaitTime(await response.clone().json());
        }

        return response;
    } as typeof fetch;
}
