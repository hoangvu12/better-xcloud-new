const HUD_TOGGLE = '[data-testid=stream-quick-actions-toggle]';

export function watchStreamHud(root: Element, onChange: (expanded: boolean) => void): () => void {
    let expanded: boolean | null = null;
    const check = () => {
        const now = root.querySelector(HUD_TOGGLE)?.getAttribute('aria-expanded') === 'true';
        if (now !== expanded) {
            expanded = now;
            onChange(now);
        }
    };

    const observer = new MutationObserver(check);
    observer.observe(root, { subtree: true, childList: true, attributeFilter: ['aria-expanded'] });
    check();
    return () => observer.disconnect();
}
