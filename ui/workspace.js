// Snapped tiling split tree for the Sessions workspace.
// Leaves may be occupied ({ sessionId: string }) or empty slots ({ sessionId: null }), so even the
// first session can be placed into a half or corner while unused areas stay ready as drop slots.

export const MAX_PANES = 4;
export const MIN_RATIO = 0.25;
export const MAX_RATIO = 0.75;

let nextIdSeq = 10;
const makeId = prefix => `${prefix}-${nextIdSeq++}`;
const makePane = (sessionId = null) => ({ type: 'pane', id: makeId('pane'), sessionId });
const makeSplit = (dir, a, b, ratio = 0.5) => ({ type: 'split', id: makeId('split'), dir, ratio, a, b });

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

export function listOccupiedPanes(node) {
    return listPanes(node).filter(p => p.sessionId != null);
}

export function countPanes(node) {
    return listPanes(node).length;
}

export function countOccupiedPanes(node) {
    return listOccupiedPanes(node).length;
}

export function tiledSessionIds(node) {
    return new Set(listOccupiedPanes(node).map(p => p.sessionId));
}

export function findPaneById(node, paneId) {
    if (!node || !paneId) return null;
    if (node.type === 'pane') return node.id === paneId ? node : null;
    return findPaneById(node.a, paneId) || findPaneById(node.b, paneId);
}

export function findPaneBySession(node, sessionId) {
    if (!node || !sessionId) return null;
    if (node.type === 'pane') return node.sessionId === sessionId ? node : null;
    return findPaneBySession(node.a, sessionId) || findPaneBySession(node.b, sessionId);
}

export function findFirstEmptySlot(node) {
    return listPanes(node).find(p => p.sessionId == null) ?? null;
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

/** Collapses the whole tree to null once no occupied panes remain. */
export function pruneIfAllEmpty(root) {
    if (!root || countOccupiedPanes(root) === 0) return null;
    return root;
}

export function removeSessionFromLayout(root, sessionId) {
    const found = findPaneBySession(root, sessionId);
    if (!found) return root;
    return pruneIfAllEmpty(removePane(root, found.id));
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
 * Places a single session into one of the 9 whole-canvas zones, leaving unused halves/corners
 * as quiet empty slots ready for future drops.
 */
export function placeSessionInCanvasZone(sessionId, zone = 'full') {
    const p = makePane(sessionId);
    switch (zone) {
        case 'left':
            return { layout: makeSplit('row', p, makePane(null)), activePaneId: p.id };
        case 'right':
            return { layout: makeSplit('row', makePane(null), p), activePaneId: p.id };
        case 'top':
            return { layout: makeSplit('col', p, makePane(null)), activePaneId: p.id };
        case 'bottom':
            return { layout: makeSplit('col', makePane(null), p), activePaneId: p.id };
        case 'top-left':
            return { layout: makeSplit('row', makeSplit('col', p, makePane(null)), makePane(null)), activePaneId: p.id };
        case 'bottom-left':
            return { layout: makeSplit('row', makeSplit('col', makePane(null), p), makePane(null)), activePaneId: p.id };
        case 'top-right':
            return { layout: makeSplit('row', makePane(null), makeSplit('col', p, makePane(null))), activePaneId: p.id };
        case 'bottom-right':
            return { layout: makeSplit('row', makePane(null), makeSplit('col', makePane(null), p)), activePaneId: p.id };
        case 'full':
        case 'center':
        default:
            return { layout: p, activePaneId: p.id };
    }
}

/**
 * Drops a session onto a target pane or empty slot ('left' | 'right' | 'top' | 'bottom' | 'center').
 * Returns { layout, activePaneId, swapped, capped }.
 */
export function dropSessionOnPane(root, targetPaneId, sessionId, zone) {
    if (!root) {
        const res = placeSessionInCanvasZone(sessionId, zone === 'center' ? 'full' : zone);
        return { ...res, swapped: false, capped: false };
    }

    const target = findPaneById(root, targetPaneId);
    if (!target) return { layout: root, activePaneId: targetPaneId, swapped: false, capped: false };

    const existing = findPaneBySession(root, sessionId);

    // Dropping a pane onto itself: center does nothing; an edge splits off an empty slot if room.
    if (existing && existing.id === target.id) {
        if (zone === 'center') {
            return { layout: root, activePaneId: target.id, swapped: false, capped: false };
        }
        if (countOccupiedPanes(root) === 1) {
            const res = placeSessionInCanvasZone(sessionId, zone);
            return { ...res, swapped: false, capped: false };
        }
        if (countPanes(root) >= MAX_PANES) {
            return { layout: root, activePaneId: target.id, swapped: false, capped: true };
        }
        const empty = makePane(null);
        const dir = (zone === 'left' || zone === 'right') ? 'row' : 'col';
        const first = (zone === 'left' || zone === 'top') ? target : empty;
        const second = (zone === 'left' || zone === 'top') ? empty : target;
        const split = makeSplit(dir, first, second);
        return {
            layout: replaceNode(root, target.id, split),
            activePaneId: target.id,
            swapped: false,
            capped: false,
        };
    }

    // Center drop on an empty slot fills it (moving the session out of its old slot if tiled).
    if (zone === 'center' && target.sessionId == null) {
        if (existing) {
            let next = replaceNode(root, target.id, { ...target, sessionId });
            next = replaceNode(next, existing.id, { ...existing, sessionId: null });
            return { layout: next, activePaneId: target.id, swapped: true, capped: false };
        }
        const next = replaceNode(root, target.id, { ...target, sessionId });
        return { layout: next, activePaneId: target.id, swapped: false, capped: false };
    }

    // Center drop on an occupied pane replaces it (or swaps if dragged from another tiled pane).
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

    // Edge split: if dragged from another tiled pane, remove the source slot first.
    let base = root;
    if (existing) {
        base = removePane(root, existing.id);
    } else if (countPanes(root) >= MAX_PANES) {
        const next = replaceNode(root, target.id, { ...target, sessionId });
        return { layout: next, activePaneId: target.id, swapped: false, capped: true };
    }

    const liveTarget = findPaneById(base, target.id);
    if (!liveTarget) {
        const res = placeSessionInCanvasZone(sessionId, zone);
        return { ...res, swapped: false, capped: false };
    }

    const newPane = makePane(sessionId);
    const dir = (zone === 'left' || zone === 'right') ? 'row' : 'col';
    const first = (zone === 'left' || zone === 'top') ? newPane : liveTarget;
    const second = (zone === 'left' || zone === 'top') ? liveTarget : newPane;
    const split = makeSplit(dir, first, second);

    return {
        layout: replaceNode(base, liveTarget.id, split),
        activePaneId: newPane.id,
        swapped: false,
        capped: false,
    };
}

/**
 * Handles clicking a session row in the Sessions list:
 * - If it is the only open session on screen → hides it (returns empty canvas).
 * - If multiple sessions are open and it is focused → unfocuses it (no forced focus).
 * - If multiple sessions are open and it is unfocused → focuses it.
 * - If it is not open → replaces the focused pane if one is focused; otherwise fills the first
 *   empty slot, opens full screen on an empty canvas, or splits beside if under MAX_PANES.
 */
export function clickSessionInList(root, activePaneId, sessionId) {
    const existing = findPaneBySession(root, sessionId);
    const occupied = listOccupiedPanes(root);

    if (existing) {
        if (occupied.length === 1) {
            return { layout: null, activePaneId: null, action: 'hidden' };
        }
        if (activePaneId === existing.id) {
            return { layout: root, activePaneId: null, action: 'unfocused' };
        }
        return { layout: root, activePaneId: existing.id, action: 'focused' };
    }

    if (!root) {
        const pane = makePane(sessionId);
        return { layout: pane, activePaneId: pane.id, action: 'opened' };
    }

    const focused = activePaneId ? findPaneById(root, activePaneId) : null;
    if (focused) {
        return {
            layout: replaceNode(root, focused.id, { ...focused, sessionId }),
            activePaneId: focused.id,
            action: 'replaced',
        };
    }

    const empty = findFirstEmptySlot(root);
    if (empty) {
        return {
            layout: replaceNode(root, empty.id, { ...empty, sessionId }),
            activePaneId: empty.id,
            action: 'filled-slot',
        };
    }

    if (countPanes(root) < MAX_PANES) {
        const anchor = occupied[occupied.length - 1] ?? listPanes(root)[0];
        const dir = occupied.length === 1 ? 'right' : 'bottom';
        const res = dropSessionOnPane(root, anchor.id, sessionId, dir);
        return { layout: res.layout, activePaneId: res.activePaneId, action: 'split' };
    }

    const fallback = listPanes(root)[0];
    return {
        layout: replaceNode(root, fallback.id, { ...fallback, sessionId }),
        activePaneId: fallback.id,
        action: 'replaced',
    };
}

/** Opens/focuses a session from outside the list (e.g. Quick Jump or dock-back). */
export function focusOrOpenSession(root, activePaneId, sessionId) {
    const existing = findPaneBySession(root, sessionId);
    if (existing) return { layout: root, activePaneId: existing.id };
    const res = clickSessionInList(root, activePaneId, sessionId);
    return { layout: res.layout, activePaneId: res.activePaneId };
}

/** Computes which snap zone the pointer is over inside a pane rect (5 zones). */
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

/** Computes which of the 9 whole-canvas zones (corners, halves, full) the pointer is over. */
export function canvasZoneForPoint(rect, clientX, clientY) {
    const rx = (clientX - rect.left) / Math.max(1, rect.width);
    const ry = (clientY - rect.top) / Math.max(1, rect.height);
    const col = rx < 0.30 ? 'left' : rx > 0.70 ? 'right' : 'mid';
    const row = ry < 0.30 ? 'top' : ry > 0.70 ? 'bottom' : 'mid';
    if (col === 'mid' && row === 'mid') return 'full';
    if (col === 'mid') return row;
    if (row === 'mid') return col;
    return `${row}-${col}`;
}
