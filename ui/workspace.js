// Snapped tiling split tree for the Sessions workspace.
// Enforces a strict 2x2 (/4) invariant: along any path from root to a pane, at most one 'row'
// split and at most one 'col' split may appear (full, halves, and corners only — never deeper).
// Leaves may be occupied ({ sessionId: string }) or empty slots ({ sessionId: null }), so closing
// a session clears its slot without resizing or moving sibling panes.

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

/** Returns the set of split directions ('row' | 'col') along the path from root to `paneId`. */
export function ancestorDirsForPane(root, paneId, acc = new Set()) {
    if (!root || !paneId) return null;
    if (root.type === 'pane') return root.id === paneId ? acc : null;
    const next = new Set(acc);
    next.add(root.dir);
    return ancestorDirsForPane(root.a, paneId, next) || ancestorDirsForPane(root.b, paneId, next);
}

/**
 * Returns which edge-split zones are allowed on `paneId` under the strict 2x2 (/4) invariant:
 * - Full pane (no ancestors): left, right, top, bottom
 * - Left/right half (row ancestor only): top, bottom
 * - Top/bottom half (col ancestor only): left, right
 * - Corner (row + col ancestors): [] (replace/swap/fill only, never split deeper)
 */
export function allowedSplitZones(root, paneId) {
    if (!root || !paneId) return ['left', 'right', 'top', 'bottom'];
    const dirs = ancestorDirsForPane(root, paneId);
    if (!dirs) return [];
    const zones = [];
    if (!dirs.has('row')) zones.push('left', 'right');
    if (!dirs.has('col')) zones.push('top', 'bottom');
    return zones;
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

/** Collapses adjacent empty sibling leaves into one empty half without touching occupied siblings. */
export function mergeSiblingEmptySlots(node) {
    if (!node || node.type === 'pane') return node;
    const a = mergeSiblingEmptySlots(node.a);
    const b = mergeSiblingEmptySlots(node.b);
    if (a.type === 'pane' && b.type === 'pane' && a.sessionId == null && b.sessionId == null) {
        return makePane(null);
    }
    return { ...node, a, b };
}

/** Collapses the whole tree to null once no occupied panes remain. */
export function pruneIfAllEmpty(root) {
    if (!root || countOccupiedPanes(root) === 0) return null;
    return mergeSiblingEmptySlots(root);
}

/**
 * Clears a single pane's session into an empty slot so sibling panes keep their exact size and
 * position. Returns null (empty workspace canvas) only when the last occupied session closes.
 */
export function clearPaneSession(root, paneId) {
    const target = findPaneById(root, paneId);
    if (!target) return root;
    const next = replaceNode(root, target.id, { ...target, sessionId: null });
    return pruneIfAllEmpty(next);
}

/** Clears a session by id without resizing sibling panes (used by pop-out or close). */
export function clearSessionFromLayout(root, sessionId) {
    const found = findPaneBySession(root, sessionId);
    if (!found) return root;
    return clearPaneSession(root, found.id);
}

export function removeSessionFromLayout(root, sessionId) {
    return clearSessionFromLayout(root, sessionId);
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
 * Places a single session into one of the 9 whole-canvas zones (full, 4 halves, 4 corners),
 * leaving unused areas as quiet empty slots ready for future drops.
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
 * Places a dragged session into a chosen slot of a Windows 11-style Snap Layout template,
 * preserving other currently open sessions in the remaining template slots.
 */
export function placeSessionInSnapTemplate(root, sessionId, template, slotKey) {
    const others = listOccupiedPanes(root)
        .map(p => p.sessionId)
        .filter(id => id && id !== sessionId);

    const fillSlots = slotNames => {
        const assigned = new Map();
        assigned.set(slotKey, sessionId);
        let idx = 0;
        for (const name of slotNames) {
            if (name === slotKey) continue;
            assigned.set(name, others[idx++] ?? null);
        }
        const panes = new Map();
        for (const name of slotNames) {
            panes.set(name, makePane(assigned.get(name) ?? null));
        }
        return panes;
    };

    if (template === 'full') {
        const p = makePane(sessionId);
        return { layout: p, activePaneId: p.id };
    }
    if (template === 'cols-2') {
        const m = fillSlots(['left', 'right']);
        return {
            layout: makeSplit('row', m.get('left'), m.get('right')),
            activePaneId: m.get(slotKey).id,
        };
    }
    if (template === 'rows-2') {
        const m = fillSlots(['top', 'bottom']);
        return {
            layout: makeSplit('col', m.get('top'), m.get('bottom')),
            activePaneId: m.get(slotKey).id,
        };
    }
    if (template === 'left-two-right') {
        const m = fillSlots(['left', 'top-right', 'bottom-right']);
        return {
            layout: makeSplit('row', m.get('left'), makeSplit('col', m.get('top-right'), m.get('bottom-right'))),
            activePaneId: m.get(slotKey).id,
        };
    }
    // 'grid-2x2'
    const m = fillSlots(['top-left', 'bottom-left', 'top-right', 'bottom-right']);
    return {
        layout: makeSplit(
            'row',
            makeSplit('col', m.get('top-left'), m.get('bottom-left')),
            makeSplit('col', m.get('top-right'), m.get('bottom-right')),
        ),
        activePaneId: m.get(slotKey).id,
    };
}

/**
 * Drops a session onto a target pane or empty slot ('left' | 'right' | 'top' | 'bottom' | 'center').
 * Enforces the strict 2x2 (/4) invariant and keeps sibling panes steady when moving a tiled pane.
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
    const allowed = allowedSplitZones(root, target.id);
    const effectiveZone = zone === 'center' || allowed.includes(zone) ? zone : 'center';

    // Dropping a pane onto itself: center does nothing; an allowed edge splits off an empty slot.
    if (existing && existing.id === target.id) {
        if (effectiveZone === 'center') {
            return { layout: root, activePaneId: target.id, swapped: false, capped: false };
        }
        if (countOccupiedPanes(root) === 1) {
            const res = placeSessionInCanvasZone(sessionId, effectiveZone);
            return { ...res, swapped: false, capped: false };
        }
        const empty = makePane(null);
        const dir = (effectiveZone === 'left' || effectiveZone === 'right') ? 'row' : 'col';
        const first = (effectiveZone === 'left' || effectiveZone === 'top') ? target : empty;
        const second = (effectiveZone === 'left' || effectiveZone === 'top') ? empty : target;
        const split = makeSplit(dir, first, second);
        return {
            layout: replaceNode(root, target.id, split),
            activePaneId: target.id,
            swapped: false,
            capped: false,
        };
    }

    // Center drop on an empty slot fills it (clearing the old slot if moved from another pane).
    if (effectiveZone === 'center' && target.sessionId == null) {
        if (existing) {
            let next = replaceNode(root, target.id, { ...target, sessionId });
            next = replaceNode(next, existing.id, { ...existing, sessionId: null });
            next = pruneIfAllEmpty(next);
            return { layout: next, activePaneId: target.id, swapped: true, capped: false };
        }
        const next = replaceNode(root, target.id, { ...target, sessionId });
        return { layout: next, activePaneId: target.id, swapped: false, capped: false };
    }

    // Center drop on an occupied pane replaces it (or swaps if dragged from another tiled pane).
    if (effectiveZone === 'center') {
        const wasCapped = zone !== 'center' && !allowed.includes(zone);
        if (existing) {
            const targetOldSession = target.sessionId;
            let next = replaceNode(root, target.id, { ...target, sessionId });
            next = replaceNode(next, existing.id, { ...existing, sessionId: targetOldSession });
            return { layout: next, activePaneId: target.id, swapped: true, capped: wasCapped };
        }
        const next = replaceNode(root, target.id, { ...target, sessionId });
        return { layout: next, activePaneId: target.id, swapped: false, capped: wasCapped };
    }

    // Allowed edge split: if dragged from another tiled pane, clear its source slot without resizing
    // siblings, then split the target along the allowed axis.
    let base = root;
    if (existing) {
        base = replaceNode(root, existing.id, { ...existing, sessionId: null });
    }

    const liveTarget = findPaneById(base, target.id);
    if (!liveTarget) {
        const res = placeSessionInCanvasZone(sessionId, effectiveZone);
        return { ...res, swapped: false, capped: false };
    }

    const newPane = makePane(sessionId);
    const dir = (effectiveZone === 'left' || effectiveZone === 'right') ? 'row' : 'col';
    const first = (effectiveZone === 'left' || effectiveZone === 'top') ? newPane : liveTarget;
    const second = (effectiveZone === 'left' || effectiveZone === 'top') ? liveTarget : newPane;
    const split = makeSplit(dir, first, second);

    return {
        layout: pruneIfAllEmpty(replaceNode(base, liveTarget.id, split)),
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
 *   empty slot, opens full screen on an empty canvas, or splits an eligible half/full pane.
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

    // Split the last occupied pane that still has an allowed split direction under 2x2.
    for (let i = occupied.length - 1; i >= 0; i--) {
        const candidate = occupied[i];
        const allowed = allowedSplitZones(root, candidate.id);
        if (allowed.length) {
            const preferred = allowed.includes('right') ? 'right'
                : allowed.includes('bottom') ? 'bottom'
                : allowed[0];
            const res = dropSessionOnPane(root, candidate.id, sessionId, preferred);
            return { layout: res.layout, activePaneId: res.activePaneId, action: 'split' };
        }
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

/**
 * Computes which snap zone the pointer is over inside a pane rect, restricted to `allowedZones`
 * (an array of edge names, e.g. ['top', 'bottom'] for a vertical half, or [] for a corner).
 */
export function snapZoneForPoint(rect, clientX, clientY, allowedZones = ['left', 'right', 'top', 'bottom']) {
    if (!allowedZones || allowedZones.length === 0) return 'center';
    const rx = (clientX - rect.left) / Math.max(1, rect.width);
    const ry = (clientY - rect.top) / Math.max(1, rect.height);
    const edge = 0.27;
    const candidates = [];
    if (allowedZones.includes('left') && rx <= edge) candidates.push(['left', rx]);
    if (allowedZones.includes('right') && (1 - rx) <= edge) candidates.push(['right', 1 - rx]);
    if (allowedZones.includes('top') && ry <= edge) candidates.push(['top', ry]);
    if (allowedZones.includes('bottom') && (1 - ry) <= edge) candidates.push(['bottom', 1 - ry]);
    if (!candidates.length) return 'center';
    candidates.sort((a, b) => a[1] - b[1]);
    return candidates[0][0];
}

/**
 * Computes which of the 9 whole-canvas zones (full, 4 halves, 4 corners) the pointer is over,
 * aligned cleanly with the 2x2 quadrant blueprint.
 */
export function canvasZoneForPoint(rect, clientX, clientY) {
    const rx = (clientX - rect.left) / Math.max(1, rect.width);
    const ry = (clientY - rect.top) / Math.max(1, rect.height);
    const col = rx < 0.28 ? 'left' : rx > 0.72 ? 'right' : 'mid';
    const row = ry < 0.28 ? 'top' : ry > 0.72 ? 'bottom' : 'mid';
    if (col === 'mid' && row === 'mid') return 'full';
    if (col === 'mid') return row;
    if (row === 'mid') return col;
    return `${row}-${col}`;
}
