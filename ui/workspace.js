// Snapped tiling split tree for the Sessions workspace.
// Panes snap into structured halves and nested splits (left/right, top/bottom) up to MAX_PANES,
// with clamped divider ratios so no tile collapses into an unreadable strip.

export const MAX_PANES = 4;
export const MIN_RATIO = 0.25;
export const MAX_RATIO = 0.75;

let nextIdSeq = 10;
const makeId = prefix => `${prefix}-${nextIdSeq++}`;

export function clampRatio(r) {
    return Math.max(MIN_RATIO, Math.min(MAX_RATIO, r));
}

export function listPanes(node, out = []) {
    if (!node) return out;
    if (node.type === 'pane') out.push(node);
    else {
        listPanes(node.a, out);
        listPanes(node.b, out);
    }
    return out;
}

export function countPanes(node) {
    return listPanes(node).length;
}

export function tiledSessionIds(node) {
    return new Set(listPanes(node).map(p => p.sessionId));
}

export function findPaneById(node, paneId) {
    if (!node) return null;
    if (node.type === 'pane') return node.id === paneId ? node : null;
    return findPaneById(node.a, paneId) || findPaneById(node.b, paneId);
}

export function findPaneBySession(node, sessionId) {
    if (!node) return null;
    if (node.type === 'pane') return node.sessionId === sessionId ? node : null;
    return findPaneBySession(node.a, sessionId) || findPaneBySession(node.b, sessionId);
}

export function replaceNode(root, targetId, replacement) {
    if (!root) return null;
    if (root.id === targetId) return replacement;
    if (root.type === 'pane') return root;
    return {
        ...root,
        a: replaceNode(root.a, targetId, replacement),
        b: replaceNode(root.b, targetId, replacement),
    };
}

export function removePane(root, paneId) {
    if (!root) return null;
    if (root.type === 'pane') return root.id === paneId ? null : root;
    if (root.a.type === 'pane' && root.a.id === paneId) return root.b;
    if (root.b.type === 'pane' && root.b.id === paneId) return root.a;
    const nextA = removePane(root.a, paneId);
    const nextB = removePane(root.b, paneId);
    if (!nextA) return nextB;
    if (!nextB) return nextA;
    return { ...root, a: nextA, b: nextB };
}

export function removeSessionFromLayout(root, sessionId) {
    const found = findPaneBySession(root, sessionId);
    if (!found) return root;
    return removePane(root, found.id);
}

export function setSplitRatio(root, splitId, ratio) {
    if (!root || root.type === 'pane') return root;
    const clamped = clampRatio(ratio);
    if (root.id === splitId) return { ...root, ratio: clamped };
    return {
        ...root,
        a: setSplitRatio(root.a, splitId, clamped),
        b: setSplitRatio(root.b, splitId, clamped),
    };
}

/**
 * Drops a session onto a target pane's snap zone ('left' | 'right' | 'top' | 'bottom' | 'center').
 * Returns { layout, activePaneId, swapped, capped }.
 */
export function dropSessionOnPane(root, targetPaneId, sessionId, zone) {
    if (!root) {
        const pane = { type: 'pane', id: makeId('pane'), sessionId };
        return { layout: pane, activePaneId: pane.id, swapped: false, capped: false };
    }

    const target = findPaneById(root, targetPaneId);
    if (!target) return { layout: root, activePaneId: targetPaneId, swapped: false, capped: false };

    const existing = findPaneBySession(root, sessionId);

    // Dropping a pane onto itself does nothing.
    if (existing && existing.id === target.id) {
        return { layout: root, activePaneId: target.id, swapped: false, capped: false };
    }

    // Center drop replaces the target pane (or swaps if the dragged session is already tiled).
    if (zone === 'center') {
        if (existing) {
            const targetOldSession = target.sessionId;
            let next = replaceNode(root, target.id, { ...target, sessionId });
            next = replaceNode(next, existing.id, { ...existing, sessionId: targetOldSession });
            return { layout: next, activePaneId: target.id, swapped: true, capped: false };
        }
        const next = replaceNode(root, target.id, { ...target, sessionId });
        return { layout: next, activePaneId: target.id, swapped: false, capped: false };
    }

    // Edge split: if dragged from another tiled pane, move it out first so no duplicate pane appears.
    let base = root;
    if (existing) {
        base = removePane(root, existing.id);
    } else if (countPanes(root) >= MAX_PANES) {
        // At cap: swap into the target pane instead of creating an unreadable 5th sliver.
        const next = replaceNode(root, target.id, { ...target, sessionId });
        return { layout: next, activePaneId: target.id, swapped: false, capped: true };
    }

    const liveTarget = findPaneById(base, target.id);
    if (!liveTarget) {
        const pane = { type: 'pane', id: makeId('pane'), sessionId };
        return { layout: pane, activePaneId: pane.id, swapped: false, capped: false };
    }

    const newPane = { type: 'pane', id: makeId('pane'), sessionId };
    const dir = (zone === 'left' || zone === 'right') ? 'row' : 'col';
    const first = (zone === 'left' || zone === 'top') ? newPane : liveTarget;
    const second = (zone === 'left' || zone === 'top') ? liveTarget : newPane;
    const split = { type: 'split', id: makeId('split'), dir, ratio: 0.5, a: first, b: second };

    return {
        layout: replaceNode(base, liveTarget.id, split),
        activePaneId: newPane.id,
        swapped: false,
        capped: false,
    };
}

/** Opens a session in the focused pane (or creates one if empty); focuses it if already tiled. */
export function focusOrOpenSession(root, activePaneId, sessionId) {
    const existing = findPaneBySession(root, sessionId);
    if (existing) return { layout: root, activePaneId: existing.id };
    if (!root) {
        const pane = { type: 'pane', id: makeId('pane'), sessionId };
        return { layout: pane, activePaneId: pane.id };
    }
    const target = findPaneById(root, activePaneId) ?? listPanes(root)[0];
    if (!target) {
        const pane = { type: 'pane', id: makeId('pane'), sessionId };
        return { layout: pane, activePaneId: pane.id };
    }
    return {
        layout: replaceNode(root, target.id, { ...target, sessionId }),
        activePaneId: target.id,
    };
}

/** Computes which snap zone the pointer is over inside a pane rect. */
export function snapZoneForPoint(rect, clientX, clientY, allowSplit = true) {
    if (!allowSplit) return 'center';
    const rx = (clientX - rect.left) / Math.max(1, rect.width);
    const ry = (clientY - rect.top) / Math.max(1, rect.height);
    const edge = 0.27;
    const dLeft = rx;
    const dRight = 1 - rx;
    const dTop = ry;
    const dBottom = 1 - ry;
    const min = Math.min(dLeft, dRight, dTop, dBottom);
    if (min > edge) return 'center';
    if (min === dLeft) return 'left';
    if (min === dRight) return 'right';
    if (min === dTop) return 'top';
    return 'bottom';
}
