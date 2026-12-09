export type HookStatus =
    | { name: string, state: 'attached' }
    | { name: string, state: 'failed', reason: string };

type Hook = {
    name: string,
    features: string[],
    attach: () => void | Promise<void>,
    status?: HookStatus,
};

export class HookRegistry {
    #hooks: Hook[] = [];

    register(name: string, features: string[], attach: () => void | Promise<void>) {
        this.#hooks.push({ name, features, attach });
    }

    attachAll(): Promise<HookStatus[]> {
        return Promise.all(this.#hooks.map(async hook => {
            try {
                await hook.attach();
                hook.status = { name: hook.name, state: 'attached' };
            } catch (e) {
                hook.status = { name: hook.name, state: 'failed', reason: e instanceof Error ? e.message : String(e) };
            }

            return hook.status;
        }));
    }

    unavailableReason(feature: string): string | null {
        const failed = this.#hooks.find(hook => hook.status?.state === 'failed' && hook.features.includes(feature))?.status;
        return failed?.state === 'failed' ? `${failed.name}: ${failed.reason}` : null;
    }
}
