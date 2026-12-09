const NATIVE_FETCH_SOURCE = 'function fetch() { [native code] }';

export function wrapFetch(win: { fetch: typeof fetch }, wrap: (inner: typeof fetch) => typeof fetch) {
    const wrapped = wrap(win.fetch);
    // Sentry's transport takes fetch from a fresh iframe, bypassing these wrappers, unless window.fetch.toString() looks native.
    Object.defineProperty(wrapped, 'toString', { value: () => NATIVE_FETCH_SOURCE });
    win.fetch = wrapped;
}
