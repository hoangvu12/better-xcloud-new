type FailedHookStatus = { name: string, state: 'failed', reason: string };

export type HookStatus =
    | { name: string, state: 'attached' }
    | FailedHookStatus;

export type ReportHookFailure = (error: unknown) => void;
type Attach = (fail: ReportHookFailure) => void | Promise<void>;

type Hook = {
    name: string,
    features: string[],
    attach: Attach,
    status?: HookStatus,
};

export class HookRegistry {
    #hooks: Hook[] = [];
    #onFailed: (status: FailedHookStatus) => void;

    constructor(onFailed: (status: FailedHookStatus) => void = () => {}) {
        this.#onFailed = onFailed;
    }

    register(name: string, features: string[], attach: Attach) {
        this.#hooks.push({ name, features, attach });
    }

    attachAll(): Promise<HookStatus[]> {
        return Promise.all(this.#hooks.map(async hook => {
            try {
                await hook.attach(error => this.#fail(hook, error));
                hook.status ??= { name: hook.name, state: 'attached' };
            } catch (e) {
                this.#fail(hook, e);
            }

            return hook.status!;
        }));
    }

    unavailableReason(feature: string): string | null {
        const failed = this.#hooks.find(hook => hook.status?.state === 'failed' && hook.features.includes(feature))?.status;
        return failed?.state === 'failed' ? `${failed.name}: ${failed.reason}` : null;
    }

    #fail(hook: Hook, error: unknown) {
        const status: FailedHookStatus = { name: hook.name, state: 'failed', reason: error instanceof Error ? error.message : String(error) };
        hook.status = status;
        this.#onFailed(status);
    }
}
