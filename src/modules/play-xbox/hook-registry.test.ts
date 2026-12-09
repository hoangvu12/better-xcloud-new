import { describe, expect, test } from "bun:test";
import { HookRegistry } from "./hook-registry";

describe("HookRegistry", () => {
    test("lists every hook with its attached or failed status", async () => {
        const registry = new HookRegistry();
        registry.register('sync-ok', [], () => {});
        registry.register('sync-throws', [], () => { throw new Error('anchor missing'); });
        registry.register('async-ok', [], async () => {});
        registry.register('async-rejects', [], async () => { throw new Error('timed out'); });

        expect(await registry.attachAll()).toEqual([
            { name: 'sync-ok', state: 'attached' },
            { name: 'sync-throws', state: 'failed', reason: 'anchor missing' },
            { name: 'async-ok', state: 'attached' },
            { name: 'async-rejects', state: 'failed', reason: 'timed out' },
        ]);
    });

    test("a failing hook does not stop the hooks registered after it", async () => {
        const registry = new HookRegistry();
        let laterHookRan = false;
        registry.register('broken', [], () => { throw new Error('boom'); });
        registry.register('later', [], () => { laterHookRan = true; });

        await registry.attachAll();

        expect(laterHookRan).toBe(true);
    });

    test("a failing hook makes only its own features unavailable, with the reason", async () => {
        const registry = new HookRegistry();
        registry.register('router', ['page-kind', 'deep-link'], () => { throw new Error('router not found'); });
        registry.register('site-version', ['site-version'], () => {});

        await registry.attachAll();

        expect(registry.unavailableReason('page-kind')).toBe('router: router not found');
        expect(registry.unavailableReason('deep-link')).toBe('router: router not found');
        expect(registry.unavailableReason('site-version')).toBeNull();
    });
});
