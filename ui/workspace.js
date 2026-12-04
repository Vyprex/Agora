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
const makeSplit = (dir, a, b, ratio = 0.5, autoCreatedFor = null) => (
    autoCreatedFor
        ? { type: 'split', id: makeId('split'), dir, ratio, a, b, autoCreatedFor }
        : { type: 'split', id: makeId('split'), dir, ratio, a, b }
);

function withoutAutoFlag(node) {
    if (!node || node.type !== 'split' || !node.autoCreatedFor) return node;
    const { autoCreatedFor: _drop, ...rest } = node;
    return rest;
}

function clearAutoFlags(node) {
    if (!node || node.type === 'pane') return node;
    const nextA = clearAutoFlags(node.a);
    const nextB = clearAutoFlags(node.b);
    if (!node.autoCreatedFor && nextA === node.a && nextB === node.b) return node;
    const { autoCreatedFor: _drop, ...rest } = node;
    return { ...rest, a: nextA, b: nextB };
}

/** True when `root` is a 2x2 grid (outer split with two perpendicular inner splits). */
export function is2x2Crosshair(root) {
    return Boolean(
        root?.type === 'split'
        && root.a?.type === 'split'
        && root.b?.type === 'split'
        && root.a.dir === root.b.dir
        && root.a.dir !== root.dir
    );
}

function alignCrosshairToSibling(root, newSplitId) {
    if (!is2x2Crosshair(root)) return root;
    if (root.a.id === newSplitId && root.b.id !== newSplitId) {
        return { ...root, a: { ...root.a, ratio: root.b.ratio } };
    }
    if (root.b.id === newSplitId && root.a.id !== newSplitId) {
        return { ...root, b: { ...root.b, ratio: root.a.ratio } };
    }
    return root;
}

function collapseAutoSplitForPane(node, paneId) {
    if (!node || node.type === 'pane') return node;
    if (node.autoCreatedFor === paneId) {
        if (node.a.type === 'pane' && node.a.id === paneId) return node.b;
        if (node.b.type === 'pane' && node.b.id === paneId) return node.a;
    }
    const nextA = collapseAutoSplitForPane(node.a, paneId);
    const nextB = collapseAutoSplitForPane(node.b, paneId);
    if (nextA !== node.a || nextB !== node.b) {
        return { ...node, a: nextA, b: nextB };
    }
    return node;
}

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
 * Clears a single pane's session. If the pane's parent split was auto-created by clicking in the
 * Sessions list (and not since resized or manually rearranged), collapses that split so its
 * sibling restores its prior size; otherwise leaves an empty slot so sibling panes stay steady.
 * Returns null (empty workspace canvas) only when the last occupied session closes.
 */
export function clearPaneSession(root, paneId) {
    const target = findPaneById(root, paneId);
    if (!target) return root;
    const collapsed = collapseAutoSplitForPane(root, target.id);
    if (collapsed !== root) {
        return pruneIfAllEmpty(collapsed);
    }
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
    if (is2x2Crosshair(root) && (splitId === root.a.id || splitId === root.b.id)) {
        return {
            ...root,
            a: { ...withoutAutoFlag(root.a), ratio: clamped },
            b: { ...withoutAutoFlag(root.b), ratio: clamped },
        };
    }
    if (root.id === splitId) return { ...withoutAutoFlag(root), ratio: clamped };
    return {
        ...root,
        a: setSplitRatio(root.a, splitId, clamped),
        b: setSplitRatio(root.b, splitId, clamped),
    };
}

/** Builds a clean 1-, 2-, or 4-pane snapped layout preset preserving already-tiled sessions. */
export function applyLayoutPreset(root, preset, availableIds = []) {
    const currentIds = listOccupiedPanes(root).map(p => p.sessionId);
    const pool = [...currentIds];
    for (const id of availableIds) {
        if (!pool.includes(id)) pool.push(id);
    }
    const pick = idx => pool[idx] ?? null;

    if (preset === '1') {
        const first = pick(0);
        return first ? makePane(first) : null;
    }
    if (preset === '2-cols') {
        return makeSplit('row', makePane(pick(0)), makePane(pick(1)));
    }
    if (preset === '2-rows') {
        return makeSplit('col', makePane(pick(0)), makePane(pick(1)));
    }
    if (preset === '4-grid') {
        return makeSplit(
            'col',
            makeSplit('row', makePane(pick(0)), makePane(pick(1))),
            makeSplit('row', makePane(pick(2)), makePane(pick(3))),
        );
    }
    return root;
}

/**
 * Places a single session into one of the 9 whole-canvas zones (full, 4 halves, 4 corners),
 * leaving unused areas as quiet empty slots ready for future drops.
 */
export function placeSessionInCanvasZone(sessionId, zone = 'full') {
    const p = makePane(sessionId);
    switch (zone) {
        case 'left':
            return { layout: makeSplit('row', p, makePane(null)), paneId: p.id };
        case 'right':
            return { layout: makeSplit('row', makePane(null), p), paneId: p.id };
        case 'top':
            return { layout: makeSplit('col', p, makePane(null)), paneId: p.id };
        case 'bottom':
            return { layout: makeSplit('col', makePane(null), p), paneId: p.id };
        case 'top-left':
            return { layout: makeSplit('row', makeSplit('col', p, makePane(null)), makePane(null)), paneId: p.id };
        case 'bottom-left':
            return { layout: makeSplit('row', makeSplit('col', makePane(null), p), makePane(null)), paneId: p.id };
        case 'top-right':
            return { layout: makeSplit('row', makePane(null), makeSplit('col', p, makePane(null))), paneId: p.id };
        case 'bottom-right':
            return { layout: makeSplit('row', makePane(null), makeSplit('col', makePane(null), p)), paneId: p.id };
        case 'full':
        case 'center':
        default:
            return { layout: p, paneId: p.id };
    }
}

/**
 * Drops a session onto a target pane or empty slot ('left' | 'right' | 'top' | 'bottom' | 'center').
 * Enforces the strict 2x2 (/4) invariant and keeps sibling panes steady when moving a tiled pane.
 * Returns { layout, paneId, swapped, capped }.
 */
export function dropSessionOnPane(root, targetPaneId, sessionId, zone, opts = {}) {
    const autoCreated = Boolean(opts.autoCreated);
    if (!root) {
        const res = placeSessionInCanvasZone(sessionId, zone === 'center' ? 'full' : zone);
        return { ...res, swapped: false, capped: false };
    }

    const target = findPaneById(root, targetPaneId);
    if (!target) return { layout: root, paneId: targetPaneId, swapped: false, capped: false };

    const existing = findPaneBySession(root, sessionId);
    const allowed = allowedSplitZones(root, target.id);
    const effectiveZone = zone === 'center' || allowed.includes(zone) ? zone : 'center';

    // Dropping a pane onto itself: center does nothing; an allowed edge splits off an empty slot.
    if (existing && existing.id === target.id) {
        if (effectiveZone === 'center') {
            return { layout: root, paneId: target.id, swapped: false, capped: false };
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
        const next = alignCrosshairToSibling(clearAutoFlags(replaceNode(root, target.id, split)), split.id);
        return {
            layout: next,
            paneId: target.id,
            swapped: false,
            capped: false,
        };
    }

    // Center drop on an empty slot fills it (clearing the old slot if moved from another pane).
    if (effectiveZone === 'center' && target.sessionId == null) {
        if (existing) {
            let next = replaceNode(root, target.id, { ...target, sessionId });
            next = replaceNode(next, existing.id, { ...existing, sessionId: null });
            next = pruneIfAllEmpty(clearAutoFlags(next));
            return { layout: next, paneId: target.id, swapped: true, capped: false };
        }
        const next = replaceNode(root, target.id, { ...target, sessionId });
        return { layout: autoCreated ? next : clearAutoFlags(next), paneId: target.id, swapped: false, capped: false };
    }

    // Center drop on an occupied pane replaces it (or swaps if dragged from another tiled pane).
    if (effectiveZone === 'center') {
        const wasCapped = zone !== 'center' && !allowed.includes(zone);
        if (existing) {
            const targetOldSession = target.sessionId;
            let next = replaceNode(root, target.id, { ...target, sessionId });
            next = replaceNode(next, existing.id, { ...existing, sessionId: targetOldSession });
            return { layout: clearAutoFlags(next), paneId: target.id, swapped: true, capped: wasCapped };
        }
        const next = replaceNode(root, target.id, { ...target, sessionId });
        return { layout: clearAutoFlags(next), paneId: target.id, swapped: false, capped: wasCapped };
    }

    // Allowed edge split: if dragged from another tiled pane, clear its source slot without resizing
    // siblings, then split the target along the allowed axis.
    let base = autoCreated ? root : clearAutoFlags(root);
    if (existing) {
        base = replaceNode(base, existing.id, { ...existing, sessionId: null });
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
    const split = makeSplit(dir, first, second, 0.5, autoCreated ? newPane.id : null);
    const replaced = alignCrosshairToSibling(replaceNode(base, liveTarget.id, split), split.id);

    return {
        layout: pruneIfAllEmpty(replaced),
        paneId: newPane.id,
        swapped: false,
        capped: false,
    };
}

/**
 * Places a session not currently tiled into the workspace without explicit pane focus:
 * - Empty canvas -> full screen.
 * - Empty slot -> fills the first empty slot.
 * - Single pane (when `split` is false) -> switches that pane in place (1-click, no resizing).
 * - Multi-pane with all slots occupied (when `split` is false) -> leaves layout untouched
 *   ('busy' when < 4 panes, 'full' when 4 panes).
 * - When `split` is true (e.g. Ctrl+Click, context menu "Open in split", or dock-back) ->
 *   auto-splits an eligible pane (tagged `autoCreatedFor` so hiding restores the sibling's size).
 */
function placeNewSession(root, sessionId, { split = false } = {}) {
    if (!root) {
        const pane = makePane(sessionId);
        return { layout: pane, paneId: pane.id, action: 'opened' };
    }

    const empty = findFirstEmptySlot(root);
    if (empty) {
        return {
            layout: replaceNode(root, empty.id, { ...empty, sessionId }),
            paneId: empty.id,
            action: 'filled-slot',
        };
    }

    if (!split && countPanes(root) === 1) {
        const single = listPanes(root)[0];
        return {
            layout: replaceNode(root, single.id, { ...single, sessionId }),
            paneId: single.id,
            action: 'switched',
        };
    }

    if (split) {
        const occupied = listOccupiedPanes(root);
        for (let i = occupied.length - 1; i >= 0; i--) {
            const candidate = occupied[i];
            const allowed = allowedSplitZones(root, candidate.id);
            if (allowed.length) {
                const preferred = allowed.includes('right') ? 'right'
                    : allowed.includes('bottom') ? 'bottom'
                    : allowed[0];
                const res = dropSessionOnPane(root, candidate.id, sessionId, preferred, { autoCreated: true });
                return { layout: res.layout, paneId: res.paneId, action: 'split' };
            }
        }
        return { layout: root, paneId: null, action: 'full' };
    }

    return {
        layout: root,
        paneId: null,
        action: countPanes(root) >= MAX_PANES ? 'full' : 'busy',
    };
}

/**
 * Handles clicking a session row in the Sessions list (no explicit pane focus):
 * - Already open on Ctrl+Click (any pane count) or on plain click in multi-pane mode (2+ occupied
 *   panes) -> hides it via `clearPaneSession` (leaving an empty slot for deliberate layouts,
 *   collapsing an auto-split so its sibling restores its prior size, or returning to the empty
 *   canvas when the last session hides) and returns 'hidden'.
 * - Already open on plain click when it is the only occupied pane -> keeps it open and returns
 *   'already-open' so the UI pulses its pane.
 * - Not open -> switches in 1-pane mode, fills an empty slot in multi-pane mode, or leaves
 *   occupied multi-pane layouts steady (unless `split: true` via Ctrl+Click / "Open in split").
 */
export function clickSessionInList(root, sessionId, opts = {}) {
    const existing = findPaneBySession(root, sessionId);
    if (existing) {
        if (opts.split || countOccupiedPanes(root) >= 2) {
            return {
                layout: clearPaneSession(root, existing.id),
                paneId: null,
                action: 'hidden',
            };
        }
        return {
            layout: root,
            paneId: existing.id,
            action: 'already-open',
        };
    }
    return placeNewSession(root, sessionId, opts);
}

/** Opens a session from outside the list (e.g. Quick Jump, fork, or dock-back). */
export function openSessionInLayout(root, sessionId, opts = {}) {
    const existing = findPaneBySession(root, sessionId);
    if (existing) return { layout: root, paneId: existing.id, action: 'already-open' };
    return placeNewSession(root, sessionId, opts);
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
