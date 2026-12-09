import { describe, expect, test } from "bun:test";
import { findAncestorProp, isHydrationCommitted } from "./react-internals";

function hydrationRootContainer(isDehydrated: boolean) {
    const hostRoot: any = { memoizedState: { element: null, isDehydrated: true } };
    hostRoot.stateNode = { current: { memoizedState: { element: null, isDehydrated } } };
    return { '__reactContainer$k3x9': hostRoot };
}

describe("isHydrationCommitted", () => {
    test("is false while the hydration render has not committed", () => {
        expect(isHydrationCommitted(hydrationRootContainer(true))).toBe(false);
    });

    test("is true once the root's current tree is no longer dehydrated", () => {
        expect(isHydrationCommitted(hydrationRootContainer(false))).toBe(true);
    });

    test("is false before React has claimed the container", () => {
        expect(isHydrationCommitted({})).toBe(false);
    });
});

describe("findAncestorProp", () => {
    const titleBarControls = { memoizedProps: { isFullySignedIn: true, pathName: '/' }, return: null };
    const nav = { memoizedProps: { as: 'nav', id: 'title-bar' }, return: titleBarControls };
    const toolbarFiber = { memoizedProps: { role: 'toolbar' }, return: nav };

    test("reads a prop from the nearest component above a DOM node", () => {
        expect(findAncestorProp({ '__reactFiber$a1b2': toolbarFiber }, 'isFullySignedIn')).toBe(true);
    });

    test("is undefined when no ancestor has the prop", () => {
        expect(findAncestorProp({ '__reactFiber$a1b2': toolbarFiber }, 'isXboxComStoreShortcutEnabled')).toBeUndefined();
    });

    test("is undefined for a node React doesn't own", () => {
        expect(findAncestorProp({}, 'isFullySignedIn')).toBeUndefined();
    });
});
