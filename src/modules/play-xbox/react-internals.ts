import type { RuntimeEnvironment } from "./app-state";

const TIMEOUT_AFTER_LOAD_MS = 10_000;
const REACT_TREE_POLL_MS = 100;

type Fiber = {
    memoizedProps?: Record<string, unknown> | null,
    return: Fiber | null,
    child: Fiber | null,
};

type HostRootFiber = {
    stateNode: { current: { memoizedState?: { isDehydrated?: boolean }, child: Fiber | null } },
};

function internalValue<T>(node: object, keyPrefix: string): T | undefined {
    const key = Object.keys(node).find(key => key.startsWith(keyPrefix));
    return key ? (node as Record<string, T>)[key] : undefined;
}

export function isHydrationCommitted(container: object): boolean {
    const hostRoot = internalValue<HostRootFiber>(container, '__reactContainer$');
    return hostRoot?.stateNode.current.memoizedState?.isDehydrated === false;
}

export function findAncestorProp(node: object, prop: string): unknown {
    for (let fiber: Fiber | null | undefined = internalValue<Fiber>(node, '__reactFiber$'); fiber; fiber = fiber.return) {
        if (fiber.memoizedProps && prop in fiber.memoizedProps) {
            return fiber.memoizedProps[prop];
        }
    }

    return undefined;
}

function isRuntimeEnvironment(value: any): value is RuntimeEnvironment {
    return !!value?.systems && typeof value.queryClient?.getQueryCache === 'function';
}

export function findRuntimeEnvironment(container: object): RuntimeEnvironment | undefined {
    const hostRoot = internalValue<HostRootFiber>(container, '__reactContainer$');
    for (let fiber = hostRoot?.stateNode.current.child; fiber; fiber = fiber.child) {
        const env = fiber.memoizedProps?.env;
        if (isRuntimeEnvironment(env)) {
            return env;
        }
    }

    return undefined;
}

export function rejectAfterLoad(reject: (reason: Error) => void, message: string) {
    window.addEventListener('load', () => {
        window.setTimeout(() => reject(new Error(`${message} ${TIMEOUT_AFTER_LOAD_MS} ms after load`)), TIMEOUT_AFTER_LOAD_MS);
    }, { once: true });
}

export function waitForReactTree<T>(find: (container: HTMLElement) => T | undefined, notFound: string): Promise<T> {
    return new Promise((resolve, reject) => {
        const poll = window.setInterval(() => {
            const found = find(document.documentElement);
            if (found !== undefined) {
                window.clearInterval(poll);
                resolve(found);
            }
        }, REACT_TREE_POLL_MS);

        rejectAfterLoad(error => {
            window.clearInterval(poll);
            reject(error);
        }, notFound);
    });
}

// React hydrates the whole <html>; nodes added before hydration commits are a hydration mismatch.
export function hydrationCommitted(): Promise<true> {
    return waitForReactTree(container => isHydrationCommitted(container) || undefined, 'React hydration not committed');
}
