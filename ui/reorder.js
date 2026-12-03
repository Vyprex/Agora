// Shared FLIP animation helper for pointer-driven reorder lists (drawer rows/groups and
// Session Inspector cards). Respects the house reduced-motion preference automatically.

const cleanupTimers = new WeakMap();

export function isReducedMotion() {
    const mode = document.documentElement.dataset.motion;
    if (mode === 'off' || mode === 'reduced') return true;
    if (mode === 'fast' || mode === 'normal' || mode === 'slow') return false;
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

/**
 * Returns an element's viewport vertical bounds with any active CSS translateY
 * (such as an in-flight FLIP transform) subtracted out, so hit-testing during
 * pointer reorder uses final layout slots and cannot oscillate mid-animation.
 */
export function getLayoutVerticalBounds(el) {
    const rect = el.getBoundingClientRect();
    let ty = 0;
    const win = el.ownerDocument?.defaultView ?? window;
    const tr = win.getComputedStyle(el).transform;
    if (tr && tr !== 'none') {
        const m = new DOMMatrix(tr);
        if (Number.isFinite(m.m42)) ty = m.m42;
    }
    const top = rect.top - ty;
    return {
        top,
        bottom: rect.bottom - ty,
        height: rect.height,
        mid: top + rect.height / 2,
    };
}

/**
 * Computes the target index for a dragged item at `curIdx` inside `siblings`
 * from the live pointer Y coordinate against each neighbor's untransformed
 * layout midpoint. Using the pointer rather than the dragged card's center
 * keeps tall cards responsive when grabbed by their top header, while
 * untransformed bounds preserve natural (draggedHeight + gap) hysteresis.
 */
export function findPointerReorderTarget(siblings, curIdx, pointerY) {
    let targetIdx = curIdx;
    for (let i = 0; i < siblings.length; i++) {
        if (i === curIdx) continue;
        const { mid } = getLayoutVerticalBounds(siblings[i]);
        if (i < curIdx && pointerY < mid) {
            targetIdx = i;
            break;
        }
        if (i > curIdx && pointerY > mid) {
            targetIdx = i;
        }
    }
    return targetIdx;
}

/**
 * Animates elements matching `selector` inside `container` smoothly from their old positions
 * to their new positions after `mutateDom()` rearranges them in the DOM.
 */
export function flipAnimate(container, selector, mutateDom, { exclude = null, durationMs = 170 } = {}) {
    if (!container) {
        mutateDom();
        return;
    }

    const items = [...container.querySelectorAll(selector)].filter(el => el !== exclude);
    const firstTop = new Map();
    for (const el of items) {
        firstTop.set(el, el.getBoundingClientRect().top);
    }

    mutateDom();

    if (isReducedMotion()) return;

    const moved = [];
    for (const el of items) {
        if (!el.isConnected) continue;
        const oldTop = firstTop.get(el);
        if (oldTop === undefined) continue;
        const newTop = getLayoutVerticalBounds(el).top;
        const dy = oldTop - newTop;
        if (Math.abs(dy) > 0.5) {
            moved.push({ el, dy });
        }
    }

    if (!moved.length) return;

    for (const { el, dy } of moved) {
        const prevTimer = cleanupTimers.get(el);
        if (prevTimer) {
            window.clearTimeout(prevTimer);
            cleanupTimers.delete(el);
        }
        el.style.transition = 'none';
        el.style.transform = `translate3d(0, ${dy.toFixed(2)}px, 0)`;
    }

    // Force layout once so the inverted transforms take effect before animating back to 0.
    void container.offsetHeight;

    for (const { el } of moved) {
        el.style.transition = `transform ${durationMs}ms cubic-bezier(0.2, 0.8, 0.2, 1)`;
        el.style.transform = '';
        const tid = window.setTimeout(() => {
            cleanupTimers.delete(el);
            if (!el.isConnected) return;
            el.style.transition = '';
        }, durationMs + 40);
        cleanupTimers.set(el, tid);
    }
}
