import { StreamResolution } from "@/enums/pref-values";

export function generateMsDeviceInfo(osName: OsName, clientAppId: string) {
    return {
        appInfo: {
            env: {
                clientAppId,
                clientAppType: 'browser',
                clientAppVersion: '26.1.97',
                clientSdkVersion: '10.3.7',
                httpEnvironment: 'prod',
                sdkInstallId: '',
            },
        },
        dev: {
            os: { name: osName, ver: '22631.2715', platform: 'desktop' },
            hw: { make: 'Microsoft', model: 'unknown', sdktype: 'web' },
            browser: { browserName: 'chrome', browserVersion: '140.0.3485.54' },
            displayInfo: {
                dimensions: { widthInPixels: 4096, heightInPixels: 2160 },
                pixelDensity: { dpiX: 1, dpiY: 1 },
            },
        },
    };
}

export function getOsNameFromResolution(resolution: StreamResolution): OsName {
    let osName: OsName;
    switch (resolution) {
        case StreamResolution.DIM_1080P_HQ:
            osName = 'tizen';
            break;
        case StreamResolution.DIM_1080P:
            osName = 'windows';
            break;
        default:
            osName = 'android';
            break;
    }

    return osName;
}

export function updateIceCandidates(candidates: any, options: { preferIpv6Server: boolean, consoleAddrs?: RemotePlayConsoleAddresses }) {
    const pattern = new RegExp(/a=candidate:(?<foundation>\d+) (?<component>\d+) UDP (?<priority>\d+) (?<ip>[^\s]+) (?<port>\d+) (?<the_rest>.*)/);

    const lst = [];
    for (let item of candidates) {
        if (item.candidate == 'a=end-of-candidates') {
            continue;
        }

        const match = pattern.exec(item.candidate);
        if (match && match.groups) {
            const groups: { [index: string]: string | number } = match.groups;
            lst.push(groups);
        }
    }

    if (options.preferIpv6Server) {
        lst.sort((a, b) => {
            const firstIp = a.ip as string;
            const secondIp = b.ip as string;

            return (!firstIp.includes(':') && secondIp.includes(':')) ? 1 : -1;
        });
    }

    const newCandidates = [];
    let foundation = 1;

    const newCandidate = (candidate: string) => {
        return {
            candidate: candidate,
            messageType: 'iceCandidate',
            sdpMLineIndex: '0',
            sdpMid: '0',
        };
    };

    lst.forEach(item => {
        item.foundation = foundation;
        item.priority = (foundation == 1) ? 2130706431 : 1;

        newCandidates.push(newCandidate(`a=candidate:${item.foundation} 1 UDP ${item.priority} ${item.ip} ${item.port} ${item.the_rest}`));
        ++foundation;
    });

    if (options.consoleAddrs) {
        for (const ip in options.consoleAddrs) {
            for (const port of options.consoleAddrs[ip]) {
                newCandidates.push(newCandidate(`a=candidate:${newCandidates.length + 1} 1 UDP 1 ${ip} ${port} typ host`));
            }
        }
    }

    newCandidates.push(newCandidate('a=end-of-candidates'));
    return newCandidates;
}

export type InputAndAudioOverrides = {
    nativeMkb: boolean | null,
    touch: boolean,
    mic: boolean,
    localCoOp: boolean,
};

export function overrideInputAndAudio(overrides: any, { nativeMkb, touch, mic, localCoOp }: InputAndAudioOverrides) {
    overrides.inputConfiguration = overrides.inputConfiguration || {};
    overrides.inputConfiguration.enableVibration = true;

    // https://github.com/redphx/better-xcloud/issues/914#issuecomment-4400078173
    if (localCoOp) {
        overrides.inputConfiguration.useUnreliableInput = false;
    }

    if (nativeMkb !== null) {
        overrides.inputConfiguration = Object.assign(overrides.inputConfiguration, {
            enableMouseInput: nativeMkb,
            enableKeyboardInput: nativeMkb,
        });
    }

    if (touch) {
        overrides.inputConfiguration.enableTouchInput = true;
        overrides.inputConfiguration.maxTouchPoints = 10;
    }

    if (mic) {
        overrides.audioConfiguration = overrides.audioConfiguration || {};
        overrides.audioConfiguration.enableMicrophone = true;
    }
}
