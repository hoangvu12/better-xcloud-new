const PLACEHOLDER = '<scrubbed>';
const ZERO_GUID = '00000000-0000-0000-0000-000000000000';

const SENSITIVE_KEY = /token$|^authorization$|cookie|secret|password|signature|proof|xuid|gamertag|userhash|^uhs$|deviceid|installid|sessionid|consoleid|^serverid$|email|^puid$/i;
const GUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const JWT = /eyJ[\w-]+\.[\w-]+\.[\w-]*/g;
const OPAQUE_RUN = /[A-Za-z0-9+_-]{32,}={0,2}/g;

function isOpaqueToken(run: string): boolean {
    return /\d/.test(run) && /[A-Za-z]/.test(run);
}

function parseJsonContainer(text: string): object | null {
    if (!/^\s*[[{]/.test(text)) {
        return null;
    }

    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

function scrubString(text: string): string {
    return text
        .replace(GUID, ZERO_GUID)
        .replace(JWT, PLACEHOLDER)
        .replace(OPAQUE_RUN, run => isOpaqueToken(run) ? PLACEHOLDER : run);
}

function scrubValue(value: unknown, key: string | null): unknown {
    if (key !== null && SENSITIVE_KEY.test(key) && (typeof value === 'number' || (typeof value === 'string' && value !== ''))) {
        return PLACEHOLDER;
    }

    if (typeof value === 'string') {
        const container = parseJsonContainer(value);
        return container ? JSON.stringify(scrubValue(container, null)) : scrubString(value);
    }

    if (Array.isArray(value)) {
        return value.map(item => scrubValue(item, null));
    }

    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrubValue(v, k)]));
    }

    return value;
}

export function scrub(text: string): string {
    return scrubValue(text, null) as string;
}

function hasTokenLikeText(text: string): boolean {
    return new RegExp(JWT.source).test(text) || (text.match(OPAQUE_RUN) ?? []).some(isOpaqueToken);
}

export function sensitiveValues(value: unknown, path = '$', key: string | null = null): string[] {
    if (key !== null && SENSITIVE_KEY.test(key) && (typeof value === 'number' || (typeof value === 'string' && value !== '' && value !== PLACEHOLDER))) {
        return [path];
    }

    if (typeof value === 'string') {
        const container = parseJsonContainer(value);
        if (container) {
            return sensitiveValues(container, path);
        }

        return hasTokenLikeText(value) ? [path] : [];
    }

    if (Array.isArray(value)) {
        return value.flatMap((item, i) => sensitiveValues(item, `${path}[${i}]`));
    }

    if (value && typeof value === 'object') {
        return Object.entries(value).flatMap(([k, v]) => sensitiveValues(v, `${path}.${k}`, k));
    }

    return [];
}
