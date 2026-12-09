type Fiber = {
    memoizedProps?: Record<string, unknown> | null,
    return: Fiber | null,
};

type HostRootFiber = {
    stateNode: { current: { memoizedState?: { isDehydrated?: boolean } } },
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
