// Screen 1: Sessions workspace — resizable, smooth-sliding sessions drawer (By status / By project,
// Pinned & custom sections, drag & Shift+Arrow reorder, right-click context menu, Customize view
// popover, unread dots) + strict 2x2 (/4) snapped tiling canvas.

import { iconSvg } from '../house-kit/icons.js';
import { close, isOpen, say } from '../house-kit/layers.js';
import { collectNeedsAttention, esc, fmtRemaining, isLiveSession, stateTone } from '../format.js';
import { findPointerReorderTarget, flipAnimate, getLayoutVerticalBounds, isReducedMotion } from '../reorder.js';
import { capturePaneState, confirmEndSession, renderSessionView, restorePaneFocus } from '../session-view.js';
import {
    allowedSplitZones,
    canvasZoneForPoint,
    clampRatio,
    clearPaneSession,
    countPanes,
    dropSessionOnPane,
    findPaneById,
    findPaneBySession,
    is2x2Crosshair,
    listOccupiedPanes,
    placeSessionInCanvasZone,
    pruneIfAllEmpty,
    removePane,
    setSplitRatio,
    snapZoneForPoint,
    tiledSessionIds,
} from '../workspace.js';

const DRAWER_MIN_W = 220;
const DRAWER_MAX_W = 420;
const DRAWER_DEFAULT_W = 276;

let activeDrag = null; // { kind: 'session' | 'section' | 'project', ... }
let savedDrawerScrollTop = 0;
let pendingFocusSelector = null;
const activeInteractionCleanups = new Set();

function cancelActiveInteractions() {
    for (const fn of [...activeInteractionCleanups]) {
        activeInteractionCleanups.delete(fn);
        try { fn(); } catch { /* ignore */ }
    }
}

window.addEventListener('blur', () => {
    cancelActiveInteractions();
    endDrag(document);
});

const CANVAS_ZONE_LABELS = {
    'top-left': 'Top-left',
    'top': 'Top half',
    'top-right': 'Top-right',
    'left': 'Left half',
    'full': 'Full screen',
    'right': 'Right half',
    'bottom-left': 'Bottom-left',
    'bottom': 'Bottom half',
    'bottom-right': 'Bottom-right',
};

function clampDrawerWidth(w) {
    const n = Number(w);
    if (!Number.isFinite(n)) return DRAWER_DEFAULT_W;
    return Math.round(Math.max(DRAWER_MIN_W, Math.min(DRAWER_MAX_W, n)));
}

function sidebarToggleIcon() {
    return `<svg class="hk-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/></svg>`;
}

function pinSvg() {
    return `<svg class="hk-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a1 1 0 0 1 1-1V4H8v1a1 1 0 0 1 1 1z"/></svg>`;
}

function branchSvg() {
    return `<svg class="hk-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>`;
}

function startSessionDrag(state, sessionId, fromPaneId, fromGroupKey = null) {
    const occupied = listOccupiedPanes(state.ui.layout);
    const draggingSole = occupied.length === 1 && occupied[0].sessionId === sessionId;
    const canvasMode = !state.ui.layout || draggingSole;
    activeDrag = { kind: 'session', sessionId, fromPaneId, fromGroupKey, canvasMode };
    document.body.classList.add('ag-dragging-session');
    document.body.classList.toggle('ag-dragging-canvas-mode', canvasMode);
}

function startGroupDrag(kind, id) {
    activeDrag = { kind, id };
}

function endDrag(root = document) {
    activeDrag = null;
    document.body.classList.remove('ag-dragging-session', 'ag-dragging-canvas-mode');
    clearDropHighlights(root);
}

window.addEventListener('dragend', () => endDrag(document));

function closeOpenContainerLayers(container) {
    for (const layer of container.querySelectorAll('hk-popover, hk-menu')) {
        if (isOpen(layer)) close(layer, 'done');
    }
}

function reorderIdList(ids, fromId, toId, placeAfter) {
    if (fromId === toId) return ids;
    const next = ids.filter(id => id !== fromId);
    let idx = next.indexOf(toId);
    if (idx < 0) return [...next, fromId];
    if (placeAfter) idx += 1;
    next.splice(idx, 0, fromId);
    return next;
}

function shiftIdInList(ids, targetId, delta) {
    const idx = ids.indexOf(targetId);
    if (idx < 0) return null;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= ids.length) return null;
    const copy = [...ids];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    return copy;
}

function sortByGroupOrder(items, orderIds) {
    if (!Array.isArray(orderIds) || !orderIds.length) return items;
    const rank = new Map(orderIds.map((id, i) => [id, i]));
    return [...items].sort((a, b) => {
        const ra = rank.has(a.id) ? rank.get(a.id) : Number.MAX_SAFE_INTEGER;
        const rb = rank.has(b.id) ? rank.get(b.id) : Number.MAX_SAFE_INTEGER;
        return ra - rb;
    });
}

function filteredLiveSessions(state) {
    const cli = state.ui.sessionCliFilter;
    return state.sessions.filter(s => isLiveSession(s) && (cli === 'all' || s.cli === cli));
}

function shortAttentionTag(session, activeCountdowns, now) {
    const cd = session.countdownId ? activeCountdowns.get(session.countdownId) : null;
    if (cd) return fmtRemaining(cd.endsAt, now);
    if (session.continueAtReset) return fmtRemaining(session.continueAtReset.resetsAt, now);
    if (session.state === 'waiting') return session.waitingKind === 'permission' ? 'Permission' : 'Question';
    if (session.state === 'stopped-limit') return 'Limit';
    if (session.state === 'stopped-restart') return 'Restarted';
    if (session.signedOutError) return 'Signed out';
    if (session.failedResume) return 'Failed';
    return '';
}

function buildDrawerGroups(state, list) {
    const groups = [];
    const collapsedGroups = state.ui.collapsedGroups ?? {};
    const orderByGroup = state.ui.sessionOrderByGroup ?? {};
    const customSections = Array.isArray(state.ui.customSections) ? state.ui.customSections : [];
    const customIds = new Set(customSections.map(s => s.id));

    const pinned = list.filter(s => s.pinned);
    if (pinned.length) {
        groups.push({
            key: 'pinned',
            kind: 'pinned',
            label: 'Pinned',
            collapsed: Boolean(collapsedGroups.pinned),
            warn: false,
            draggableGroup: false,
            deletable: false,
            sessions: sortByGroupOrder(pinned, orderByGroup.pinned),
        });
    }

    for (const sec of customSections) {
        const key = `sec:${sec.id}`;
        const items = list.filter(s => !s.pinned && s.sectionId === sec.id);
        groups.push({
            key,
            kind: 'section',
            sectionId: sec.id,
            label: sec.name,
            collapsed: Boolean(sec.collapsed),
            warn: false,
            draggableGroup: true,
            deletable: true,
            sessions: sortByGroupOrder(items, orderByGroup[key]),
        });
    }

    const rest = list.filter(s => !s.pinned && (!s.sectionId || !customIds.has(s.sectionId)));

    if (state.ui.drawerGrouping === 'project') {
        const byProject = new Map();
        for (const s of rest) {
            const label = s.repoLabel || 'Other';
            if (!byProject.has(label)) byProject.set(label, []);
            byProject.get(label).push(s);
        }
        const savedOrder = Array.isArray(state.ui.projectGroupOrder) ? state.ui.projectGroupOrder : [];
        const keys = [...byProject.keys()].sort((a, b) => {
            const ia = savedOrder.indexOf(a);
            const ib = savedOrder.indexOf(b);
            if (ia !== -1 && ib !== -1) return ia - ib;
            if (ia !== -1) return -1;
            if (ib !== -1) return 1;
            return a.localeCompare(b);
        });
        for (const repo of keys) {
            const key = `proj:${repo}`;
            groups.push({
                key,
                kind: 'project',
                projectKey: repo,
                label: repo,
                collapsed: Boolean(collapsedGroups[key]),
                warn: false,
                draggableGroup: true,
                deletable: false,
                sessions: sortByGroupOrder(byProject.get(repo), orderByGroup[key]),
            });
        }
    } else {
        const needs = [];
        const working = [];
        const ready = [];
        for (const s of rest) {
            if (s.state === 'waiting' || s.state === 'stopped-limit' || s.state === 'stopped-restart' || s.failedResume || s.signedOutError) needs.push(s);
            else if (s.state === 'working' || s.state === 'starting') working.push(s);
            else ready.push(s);
        }
        if (needs.length) {
            groups.push({
                key: 'status:needs',
                kind: 'status',
                label: 'Needs you',
                collapsed: Boolean(collapsedGroups['status:needs']),
                warn: true,
                draggableGroup: false,
                deletable: false,
                sessions: sortByGroupOrder(needs, orderByGroup['status:needs']),
            });
        }
        if (working.length) {
            groups.push({
                key: 'status:working',
                kind: 'status',
                label: 'Working',
                collapsed: Boolean(collapsedGroups['status:working']),
                warn: false,
                draggableGroup: false,
                deletable: false,
                sessions: sortByGroupOrder(working, orderByGroup['status:working']),
            });
        }
        if (ready.length) {
            groups.push({
                key: 'status:ready',
                kind: 'status',
                label: 'Ready',
                collapsed: Boolean(collapsedGroups['status:ready']),
                warn: false,
                draggableGroup: false,
                deletable: false,
                sessions: sortByGroupOrder(ready, orderByGroup['status:ready']),
            });
        }
    }

    return groups;
}

export function renderSessionsScreen(container, store, actions) {
    cancelActiveInteractions();
    closeOpenContainerLayers(container);
    const prevDrawerList = container.querySelector('.ag-drawer-list');
    if (prevDrawerList) savedDrawerScrollTop = prevDrawerList.scrollTop;
    const savedPaneFocus = capturePaneState(container);

    const state = store.get();
    if (state.ui.protoScenario === 'empty') {
        container.innerHTML = `
            <section class="ag-page">
                <div class="hk-list-top">
                    <div class="hk-list-title">
                        <h1 class="hk-title">Sessions</h1>
                        <span class="hk-list-count">0</span>
                    </div>
                </div>
                <div class="hk-empty ag-empty-card">
                    <p>No sessions running yet. Start one on any signed-in account, or resume one from your shared CLI history.</p>
                    <button type="button" class="hk-button primary" id="empty-new-session">
                        ${iconSvg('add')}
                        New session
                    </button>
                </div>
            </section>
        `;
        container.querySelector('#empty-new-session')?.addEventListener('click', () => actions.openNewSessionStub());
        return;
    }

    const drawerOpen = state.ui.drawerOpen;
    const drawerWidth = clampDrawerWidth(state.ui.drawerWidth);
    const tiledIds = tiledSessionIds(state.ui.layout);
    const poppedIds = new Set(state.ui.poppedOutIds);
    const slotCount = countPanes(state.ui.layout);
    const liveSessions = state.sessions.filter(isLiveSession);
    const claudeCount = liveSessions.filter(s => s.cli === 'claude').length;
    const agyCount = liveSessions.filter(s => s.cli === 'agy').length;
    const list = filteredLiveSessions(state);
    const groups = buildDrawerGroups(state, list);
    const needsCount = collectNeedsAttention(state).length;

    container.innerHTML = `
        <div class="ag-sessions-workspace ${drawerOpen ? 'drawer-open' : 'drawer-closed'}" style="--ag-drawer-w: ${drawerWidth}px">
            <div class="ag-drawer-wrap" ${drawerOpen ? '' : 'inert'}>
                ${renderDrawer(state, groups, tiledIds, poppedIds)}
                <div
                    class="ag-drawer-resizer"
                    id="ag-drawer-resizer"
                    role="separator"
                    tabindex="0"
                    aria-orientation="vertical"
                    aria-label="Resize sessions drawer"
                    aria-valuemin="${DRAWER_MIN_W}"
                    aria-valuemax="${DRAWER_MAX_W}"
                    aria-valuenow="${drawerWidth}"
                    title="Drag or use arrow keys to resize · Double-click or Enter to reset"
                ></div>
            </div>

            <div class="ag-edge-reveal-zone ${needsCount > 0 ? 'has-attention' : ''}" id="ag-edge-reveal-zone" aria-hidden="${drawerOpen}" ${drawerOpen ? 'inert' : ''}>
                <span class="ag-edge-attention-peek" aria-hidden="true"></span>
                <button
                    type="button"
                    class="ag-edge-reveal-btn"
                    id="btn-expand-drawer"
                    title="Show sessions list (Ctrl+B)"
                    aria-label="Show sessions list"
                    ${drawerOpen ? 'tabindex="-1"' : ''}
                >
                    ${sidebarToggleIcon()}
                    <span class="ag-toggle-dot ${needsCount > 0 ? 'is-shown' : ''}" aria-hidden="true"></span>
                </button>
            </div>

            <section class="ag-canvas-wrap" aria-label="Session workspace">
                <div class="ag-canvas" id="ag-canvas"></div>
                <div class="ag-canvas-drop-layer" id="ag-canvas-drop-layer" aria-hidden="true">
                    <div class="ag-blueprint-2x2">
                        <span class="ag-bp-axis ag-bp-v"></span>
                        <span class="ag-bp-axis ag-bp-h"></span>
                        <span class="ag-bp-hint">Drop into full screen, a half, or any corner</span>
                    </div>
                    <div class="ag-canvas-footprint" id="ag-canvas-footprint">
                        <span class="ag-snap-label" id="ag-canvas-footprint-label"></span>
                    </div>
                </div>
            </section>
        </div>

        <hk-menu id="drawer-cli-menu" class="hk-menu" label="Filter by CLI" value="${esc(state.ui.sessionCliFilter)}">
            <button type="button" data-value="all"><span>All CLIs</span><span class="hk-count hk-figures">${liveSessions.length}</span></button>
            <button type="button" data-value="claude"><span>Claude Code</span><span class="hk-count hk-figures">${claudeCount}</span></button>
            <button type="button" data-value="agy"><span>agy</span><span class="hk-count hk-figures">${agyCount}</span></button>
        </hk-menu>

        <hk-popover id="drawer-view-popover" class="hk-popover ag-view-popover" label="Customize view">
            ${renderCustomizeViewPopover(state)}
        </hk-popover>

        <hk-popover id="ag-drawer-context-menu" class="hk-popover ag-context-menu" role="menu" label="Session actions"></hk-popover>
    `;

    const nextDrawerList = container.querySelector('.ag-drawer-list');
    if (nextDrawerList) nextDrawerList.scrollTop = savedDrawerScrollTop;

    wireDrawerEvents(container, store, actions, groups);
    wireDrawerResizer(container, store);
    wireEdgeDrawerReveal(container, store, actions);
    wireCanvasDropLayer(container, store, actions);

    const canvasEl = container.querySelector('#ag-canvas');
    renderWorkspaceCanvas(canvasEl, store, actions, slotCount);

    if (pendingFocusSelector) {
        const sel = pendingFocusSelector;
        pendingFocusSelector = null;
        requestAnimationFrame(() => container.querySelector(sel)?.focus());
    } else if (savedPaneFocus) {
        restorePaneFocus(container, savedPaneFocus);
    }
}

function renderDrawer(state, groups, tiledIds, poppedIds) {
    const accountsById = new Map(state.accounts.map(a => [a.id, a]));
    const activeCountdowns = new Map(state.countdowns.filter(c => c.active).map(c => [c.id, c]));
    const now = Date.now();
    const liveTotal = state.sessions.filter(isLiveSession).length;
    const cliFiltered = state.ui.sessionCliFilter !== 'all';
    const density = state.ui.drawerDensity === 'compact' ? 'compact' : 'comfortable';
    const hasAnyRows = groups.some(g => g.sessions.length > 0) || groups.some(g => g.kind === 'section');

    return `
        <aside class="ag-drawer density-${density}" aria-label="Sessions list">
            <div class="ag-drawer-head">
                <button
                    type="button"
                    class="hk-icon-button small ag-drawer-collapse-btn"
                    id="btn-collapse-drawer"
                    title="Hide sessions list (Ctrl+B)"
                    aria-label="Hide sessions list"
                >
                    ${sidebarToggleIcon()}
                </button>
                <div class="ag-drawer-title-pair">
                    <span class="ag-drawer-title">Sessions</span>
                    <span class="hk-list-count hk-figures">${liveTotal}</span>
                </div>
                <div class="ag-drawer-head-actions">
                    <button type="button" class="hk-icon-button small ${cliFiltered ? 'ag-icon-lit' : ''}" data-menu="drawer-cli-menu" title="Filter by CLI" aria-label="Filter by CLI">
                        ${iconSvg('filter')}
                    </button>
                    <button type="button" class="hk-icon-button small" data-menu="drawer-view-popover" title="Customize view &amp; layouts" aria-label="Customize view">
                        ${iconSvg('view-rows')}
                    </button>
                    <button type="button" class="hk-icon-button small" id="btn-new-session" title="New session" aria-label="New session">
                        ${iconSvg('add')}
                    </button>
                </div>
            </div>

            <div class="ag-drawer-list">
                ${groups.map(group => renderDrawerGroup(group, state, accountsById, activeCountdowns, tiledIds, poppedIds, now)).join('')}

                ${!hasAnyRows ? `
                    <div class="hk-empty"><p class="hk-note">No matching live sessions.</p></div>
                ` : ''}
            </div>

            <div class="ag-drawer-hint">Drag to tile or reorder · Right-click for options</div>
        </aside>
    `;
}

function renderDrawerGroup(group, state, accountsById, activeCountdowns, tiledIds, poppedIds, now) {
    const dragAttrs = group.draggableGroup
        ? `data-drag-group-kind="${esc(group.kind)}" data-drag-group-id="${esc(group.kind === 'section' ? group.sectionId : group.projectKey)}"`
        : '';
    const headerFocusAttr = group.kind === 'section'
        ? `data-section-header="${esc(group.sectionId)}"`
        : group.kind === 'project'
            ? `data-project-header="${esc(group.projectKey)}"`
            : `data-status-header="${esc(group.key)}"`;

    return `
        <div class="ag-drawer-group" data-drawer-group="${esc(group.key)}" data-group-kind="${esc(group.kind)}" ${group.sectionId ? `data-group-id="${esc(group.sectionId)}"` : group.projectKey ? `data-group-id="${esc(group.projectKey)}"` : ''}>
            <div class="ag-drawer-group-bar ${group.warn ? 'warn' : ''}" data-group-drop-head="${esc(group.key)}" ${dragAttrs}>
                <button type="button" class="ag-drawer-group-toggle ${group.warn ? 'warn' : ''}" data-toggle-group="${esc(group.key)}" ${headerFocusAttr} aria-expanded="${!group.collapsed}" title="${group.draggableGroup ? 'Click to collapse · Drag or Shift+↑/↓ to reorder' : 'Click to collapse or expand'}">
                    ${group.draggableGroup ? `<span class="ag-group-grip" aria-hidden="true">${iconSvg('move-handle')}</span>` : ''}
                    <span class="ag-group-chev">${iconSvg(group.collapsed ? 'opens-screen' : 'opens-here')}</span>
                    ${group.kind === 'pinned' ? `<span class="ag-group-pin" aria-hidden="true">${pinSvg()}</span>` : ''}
                    <span class="ag-group-name" ${group.sectionId ? `data-section-name="${esc(group.sectionId)}"` : ''}>${esc(group.label)}</span>
                    <span class="hk-figures ag-group-count">${group.sessions.length}</span>
                </button>
                ${group.deletable ? `
                    <button type="button" class="ag-group-del-btn" data-delete-section="${esc(group.sectionId)}" title="Delete section (keeps sessions)" aria-label="Delete section ${esc(group.label)}">
                        ${iconSvg('close')}
                    </button>
                ` : ''}
            </div>
            ${!group.collapsed ? (
                group.sessions.length
                    ? group.sessions.map(s => renderDrawerRow(s, group.key, state, accountsById, activeCountdowns, tiledIds, poppedIds, now)).join('')
                    : `<div class="ag-drawer-section-empty" data-group-empty-drop="${esc(group.key)}">Drop a session here</div>`
            ) : ''}
        </div>
    `;
}

function renderDrawerRow(session, groupKey, state, accountsById, activeCountdowns, tiledIds, poppedIds, now) {
    const acc = accountsById.get(session.accountId);
    const cli = state.clis[session.cli];
    const tone = stateTone(session);
    const isTiled = tiledIds.has(session.id);
    const isPopped = poppedIds.has(session.id);
    const tag = shortAttentionTag(session, activeCountdowns, now);

    return `
        <div
            class="ag-drawer-row ${isTiled ? 'is-tiled' : ''} ${session.unread ? 'is-unread' : ''} ${session.pinned ? 'is-pinned' : ''}"
            data-drag-session="${esc(session.id)}"
            data-open-session="${esc(session.id)}"
            data-row-group="${esc(groupKey)}"
            title="${esc(session.title)} — click to show/hide, drag to tile or reorder, right-click for actions"
        >
            <button type="button" class="ag-drawer-row-hit" data-row-hit="${esc(session.id)}" aria-label="${esc(session.title)}"></button>
            <div class="ag-drawer-row-top">
                <span class="ag-state-dot tone-${tone}" aria-hidden="true"></span>
                <span class="ag-drawer-row-title" data-row-title="${esc(session.id)}">${esc(session.title)}</span>
                ${session.unread ? `<span class="ag-unread-dot" title="Unread activity" aria-label="Unread"></span>` : ''}
                ${tag ? `<span class="ag-drawer-tag warn hk-figures" data-live-row-badge="${esc(session.id)}">${esc(tag)}</span>` : ''}
                ${isPopped ? `<span class="ag-drawer-popped" title="Open in own window">${iconSvg('leaves-app')}</span>` : ''}
            </div>
            <div class="ag-drawer-row-sub">
                <span>${esc(session.repoLabel)} · ${esc(cli.name)} · ${esc(acc?.name ?? 'Unknown')}</span>
                <div class="ag-row-hover-acts">
                    <button type="button" class="ag-row-pop-btn" data-pop-row="${esc(session.id)}" title="${isPopped ? 'Focus pop-out window' : 'Pop out into own window'}" aria-label="Pop out ${esc(session.title)}">
                        ${iconSvg('leaves-app')}
                    </button>
                    <button type="button" class="ag-row-pop-btn" data-row-menu="${esc(session.id)}" title="Session actions" aria-label="More actions for ${esc(session.title)}">
                        ${iconSvg('more')}
                    </button>
                </div>
            </div>
        </div>
    `;
}

function renderCustomizeViewPopover(state) {
    const grouping = state.ui.drawerGrouping === 'project' ? 'project' : 'status';
    const density = state.ui.drawerDensity === 'compact' ? 'compact' : 'comfortable';
    const width = state.ui.readingWidth === 'wide' ? 'wide' : 'focused';

    return `
        <div class="ag-pop-section">
            <div class="ag-pop-label">Group sessions by</div>
            <hk-segmented class="hk-segmented ag-seg-full" id="view-grouping-seg" value="${esc(grouping)}" aria-label="Group sessions by">
                <button type="button" data-value="status">By status</button>
                <button type="button" data-value="project">By project</button>
            </hk-segmented>
        </div>

        <div class="ag-pop-section">
            <div class="ag-pop-label">List density</div>
            <hk-segmented class="hk-segmented ag-seg-full" id="view-density-seg" value="${esc(density)}" aria-label="List density">
                <button type="button" data-value="comfortable">Comfortable</button>
                <button type="button" data-value="compact">Compact</button>
            </hk-segmented>
        </div>

        <div class="ag-pop-section">
            <div class="ag-pop-label">Reading width</div>
            <hk-segmented class="hk-segmented ag-seg-full" id="view-width-seg" value="${esc(width)}" aria-label="Reading width">
                <button type="button" data-value="focused">Focused</button>
                <button type="button" data-value="wide">Wide</button>
            </hk-segmented>
        </div>

        <hr class="ag-pop-sep">

        <div class="ag-pop-section">
            <div class="ag-pop-label">Workspace layout</div>
            <div class="ag-layout-preset-grid">
                <button type="button" class="ag-layout-preset-btn" data-layout-preset="1" title="Single pane (Alt+1)">
                    <span class="ag-layout-glyph glyph-1" aria-hidden="true"><span></span></span>
                    <span>Single</span>
                    <kbd class="ag-kbd">Alt+1</kbd>
                </button>
                <button type="button" class="ag-layout-preset-btn" data-layout-preset="2-cols" title="Two columns (Alt+2)">
                    <span class="ag-layout-glyph glyph-2c" aria-hidden="true"><span></span><span></span></span>
                    <span>2 cols</span>
                    <kbd class="ag-kbd">Alt+2</kbd>
                </button>
                <button type="button" class="ag-layout-preset-btn" data-layout-preset="2-rows" title="Two rows (Alt+3)">
                    <span class="ag-layout-glyph glyph-2r" aria-hidden="true"><span></span><span></span></span>
                    <span>2 rows</span>
                    <kbd class="ag-kbd">Alt+3</kbd>
                </button>
                <button type="button" class="ag-layout-preset-btn" data-layout-preset="4-grid" title="2×2 grid (Alt+4)">
                    <span class="ag-layout-glyph glyph-4g" aria-hidden="true"><span></span><span></span><span></span><span></span></span>
                    <span>2×2</span>
                    <kbd class="ag-kbd">Alt+4</kbd>
                </button>
            </div>
        </div>

        <hr class="ag-pop-sep">

        <div class="ag-pop-menu-list">
            <button type="button" class="hk-menu-item ag-pop-menu-item" data-view-act="new-section">
                ${iconSvg('add')}
                <span>New custom section…</span>
            </button>
            <button type="button" class="hk-menu-item ag-pop-menu-item" data-view-act="shortcuts">
                ${iconSvg('info')}
                <span>Keyboard shortcuts</span>
                <kbd class="ag-kbd ag-push-end">?</kbd>
            </button>
        </div>
    `;
}

function wireDrawerEvents(container, store, actions, groups) {
    const viewPop = container.querySelector('#drawer-view-popover');

    container.querySelector('#btn-collapse-drawer')?.addEventListener('click', () => actions.toggleDrawer());
    container.querySelector('#btn-new-session')?.addEventListener('click', () => actions.openNewSessionStub());

    container.querySelector('#drawer-cli-menu')?.addEventListener('change', e => {
        store.update(s => { s.ui.sessionCliFilter = e.detail.value; });
    });

    // Customize view popover controls
    container.querySelector('#view-grouping-seg')?.addEventListener('change', e => {
        const val = e.detail.value;
        store.update(s => { s.ui.drawerGrouping = val; });
    });
    container.querySelector('#view-density-seg')?.addEventListener('change', e => {
        const val = e.detail.value;
        store.update(s => { s.ui.drawerDensity = val; });
    });
    container.querySelector('#view-width-seg')?.addEventListener('change', e => {
        const val = e.detail.value;
        store.update(s => { s.ui.readingWidth = val; });
    });
    for (const btn of container.querySelectorAll('[data-layout-preset]')) {
        btn.addEventListener('click', () => {
            if (viewPop) close(viewPop);
            actions.applyLayout(btn.dataset.layoutPreset);
        });
    }
    container.querySelector('[data-view-act="new-section"]')?.addEventListener('click', () => {
        if (viewPop) close(viewPop);
        actions.promptNewSection(null);
    });
    container.querySelector('[data-view-act="shortcuts"]')?.addEventListener('click', () => {
        if (viewPop) close(viewPop);
        actions.openShortcuts();
    });

    // Collapse / expand groups & keyboard Shift+Arrow reorder for sections / projects
    const sectionOrderIds = () => (store.get().ui.customSections ?? []).map(s => s.id);
    const projectOrderKeys = () => groups.filter(g => g.kind === 'project').map(g => g.projectKey);

    for (const btn of container.querySelectorAll('[data-toggle-group]')) {
        const groupKey = btn.dataset.toggleGroup;
        btn.addEventListener('click', () => {
            store.update(s => {
                if (groupKey.startsWith('sec:')) {
                    const secId = groupKey.slice(4);
                    const sec = s.ui.customSections?.find(x => x.id === secId);
                    if (sec) sec.collapsed = !sec.collapsed;
                } else {
                    if (!s.ui.collapsedGroups) s.ui.collapsedGroups = {};
                    s.ui.collapsedGroups[groupKey] = !s.ui.collapsedGroups[groupKey];
                }
            });
        });

        btn.addEventListener('contextmenu', e => {
            if (e.shiftKey) return;
            e.preventDefault();
            const group = groups.find(g => g.key === groupKey);
            if (!group) return;
            openGroupContextMenu(group, { point: { x: e.clientX, y: e.clientY } }, btn, container, store, actions, groups);
        });

        btn.addEventListener('keydown', e => {
            if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
                e.preventDefault();
                const group = groups.find(g => g.key === groupKey);
                if (!group) return;
                const rect = btn.getBoundingClientRect();
                openGroupContextMenu(
                    group,
                    { point: { x: rect.left + Math.min(24, rect.width / 2), y: rect.top + rect.height / 2 } },
                    btn,
                    container,
                    store,
                    actions,
                    groups
                );
                return;
            }
            if (!e.shiftKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
            const delta = e.key === 'ArrowUp' ? -1 : 1;
            if (btn.dataset.sectionHeader) {
                const secId = btn.dataset.sectionHeader;
                const next = shiftIdInList(sectionOrderIds(), secId, delta);
                if (!next) return;
                e.preventDefault();
                pendingFocusSelector = `[data-section-header="${CSS.escape(secId)}"]`;
                store.update(s => {
                    const byId = new Map(s.ui.customSections.map(x => [x.id, x]));
                    s.ui.customSections = next.map(id => byId.get(id)).filter(Boolean);
                });
            } else if (btn.dataset.projectHeader) {
                const projKey = btn.dataset.projectHeader;
                const next = shiftIdInList(projectOrderKeys(), projKey, delta);
                if (!next) return;
                e.preventDefault();
                pendingFocusSelector = `[data-project-header="${CSS.escape(projKey)}"]`;
                store.update(s => { s.ui.projectGroupOrder = next; });
            }
        });
    }

    for (const delBtn of container.querySelectorAll('[data-delete-section]')) {
        delBtn.addEventListener('click', e => {
            e.stopPropagation();
            actions.deleteSection(delBtn.dataset.deleteSection);
        });
    }

    // Smooth pointer-driven FLIP reorder for custom sections & project groups.
    wireDrawerGroupReorder(container, store);

    // Row actions, click, keyboard Shift+Arrow reorder, pointer FLIP reorder / canvas drag, and right-click menu.
    for (const btn of container.querySelectorAll('[data-pop-row]')) {
        btn.addEventListener('click', e => {
            e.stopPropagation();
            actions.popOutSession(btn.dataset.popRow);
        });
    }

    for (const btn of container.querySelectorAll('[data-row-menu]')) {
        btn.addEventListener('click', e => {
            e.stopPropagation();
            openRowContextMenu(btn.dataset.rowMenu, { anchor: btn, align: 'end' }, btn, container, store, actions);
        });
    }

    const groupSessionsByKey = new Map(groups.map(g => [g.key, g.sessions.map(s => s.id)]));

    for (const row of container.querySelectorAll('[data-open-session]')) {
        const sid = row.dataset.openSession;
        const groupKey = row.dataset.rowGroup;
        const hitBtn = row.querySelector('[data-row-hit]');
        const hitSel = `.ag-drawer-row[data-open-session="${CSS.escape(sid)}"] [data-row-hit]`;

        row.addEventListener('click', e => {
            if (e.target.closest('.ag-row-hover-acts, input')) return;
            actions.clickSession(sid, { split: e.ctrlKey || e.metaKey });
        });

        row.addEventListener('contextmenu', e => {
            if (e.shiftKey) return;
            e.preventDefault();
            openRowContextMenu(sid, { point: { x: e.clientX, y: e.clientY }, row }, hitBtn ?? row, container, store, actions);
        });

        row.addEventListener('keydown', e => {
            if (e.target.closest('.ag-row-hover-acts, input')) return;
            if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
                e.preventDefault();
                const rect = row.getBoundingClientRect();
                openRowContextMenu(
                    sid,
                    { point: { x: rect.left + Math.min(24, rect.width / 2), y: rect.top + rect.height / 2 }, row },
                    hitBtn ?? row,
                    container,
                    store,
                    actions
                );
                return;
            }
            if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                const ids = groupSessionsByKey.get(groupKey) ?? [];
                const next = shiftIdInList(ids, sid, e.key === 'ArrowUp' ? -1 : 1);
                if (!next) return;
                e.preventDefault();
                pendingFocusSelector = hitSel;
                store.update(s => {
                    if (!s.ui.sessionOrderByGroup) s.ui.sessionOrderByGroup = {};
                    s.ui.sessionOrderByGroup[groupKey] = next;
                });
                return;
            }
            const low = e.key.toLowerCase();
            if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
                if (low === 'r') {
                    e.preventDefault();
                    e.stopPropagation();
                    startDrawerInlineRename(container, sid, store, actions);
                    return;
                }
                if (low === 'p') {
                    e.preventDefault();
                    e.stopPropagation();
                    pendingFocusSelector = hitSel;
                    actions.togglePinSession(sid);
                    return;
                }
                if (low === 'u') {
                    e.preventDefault();
                    e.stopPropagation();
                    pendingFocusSelector = hitSel;
                    actions.toggleUnreadSession(sid);
                    return;
                }
            }
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                actions.clickSession(sid, { split: true });
            }
        });
    }

    wireDrawerRowPointerDrag(container, store, actions, groups);
}

function naturalGroupKeyForSession(session, state) {
    if (state.ui.drawerGrouping === 'project') {
        return `proj:${session.repoLabel || 'Other'}`;
    }
    if (session.state === 'waiting' || session.state === 'stopped-limit' || session.state === 'stopped-restart' || session.failedResume || session.signedOutError) {
        return 'status:needs';
    }
    if (session.state === 'working' || session.state === 'starting') {
        return 'status:working';
    }
    return 'status:ready';
}

function canSessionEnterGroup(session, targetGroupKey, state) {
    if (targetGroupKey === 'pinned' || targetGroupKey.startsWith('sec:')) return true;
    return targetGroupKey === naturalGroupKeyForSession(session, state);
}

function wireDrawerGroupReorder(container, store) {
    const listEl = container.querySelector('.ag-drawer-list');
    if (!listEl) return;

    for (const bar of listEl.querySelectorAll('[data-drag-group-kind]')) {
        const dragKind = bar.dataset.dragGroupKind;
        const groupEl = bar.closest('.ag-drawer-group');
        if (!dragKind || !groupEl) continue;

        bar.addEventListener('pointerdown', e => {
            if (e.button !== 0 || e.target.closest('[data-delete-section]')) return;
            const startX = e.clientX;
            const startY = e.clientY;
            const selector = `.ag-drawer-group[data-group-kind="${CSS.escape(dragKind)}"]`;
            const initialOrder = [...listEl.querySelectorAll(selector)].map(el => el.dataset.groupId);
            let dragging = false;
            let clone = null;

            const beginDrag = () => {
                dragging = true;
                const rect = bar.getBoundingClientRect();
                clone = bar.cloneNode(true);
                clone.classList.add('ag-flip-floating', 'ag-flip-floating-bar');
                clone.style.left = `${rect.left}px`;
                clone.style.top = `${rect.top}px`;
                clone.style.width = `${rect.width}px`;
                clone.style.height = `${rect.height}px`;
                document.body.append(clone);
                groupEl.classList.add('ag-flip-placeholder');
                document.body.classList.add('ag-flip-reordering');
            };

            const onMove = ev => {
                if (!dragging) {
                    if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
                    beginDrag();
                }
                ev.preventDefault();
                const dx = ev.clientX - startX;
                const dy = ev.clientY - startY;
                const lift = isReducedMotion() ? '' : ' scale(1.015)';
                clone.style.transform = `translate3d(${dx}px, ${dy}px, 0)${lift}`;

                const listRect = listEl.getBoundingClientRect();
                if (ev.clientY < listRect.top + 28) listEl.scrollTop -= 8;
                else if (ev.clientY > listRect.bottom - 28) listEl.scrollTop += 8;

                const siblings = [...listEl.querySelectorAll(selector)];
                const curIdx = siblings.indexOf(groupEl);
                const targetIdx = findPointerReorderTarget(siblings, curIdx, ev.clientY);

                if (targetIdx !== curIdx) {
                    flipAnimate(listEl, selector, () => {
                        if (targetIdx < curIdx) {
                            listEl.insertBefore(groupEl, siblings[targetIdx]);
                        } else {
                            listEl.insertBefore(groupEl, siblings[targetIdx].nextSibling);
                        }
                    }, { exclude: groupEl });
                }
            };

            let finished = false;
            const cleanupOnly = () => {
                if (finished) return;
                finished = true;
                activeInteractionCleanups.delete(cleanupOnly);
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onCancel);
                window.removeEventListener('keydown', onKey);
                clone?.remove();
                groupEl.classList.remove('ag-flip-placeholder');
                document.body.classList.remove('ag-flip-reordering');
            };

            const finish = cancelled => {
                if (finished) return;
                finished = true;
                activeInteractionCleanups.delete(cleanupOnly);
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onCancel);
                window.removeEventListener('keydown', onKey);
                if (!dragging) return;

                const swallowClick = ev => {
                    ev.preventDefault();
                    ev.stopPropagation();
                };
                window.addEventListener('click', swallowClick, { capture: true, once: true });
                window.setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 80);

                clone?.remove();
                groupEl.classList.remove('ag-flip-placeholder');
                document.body.classList.remove('ag-flip-reordering');

                if (cancelled) {
                    store.update(() => {});
                    return;
                }

                const nextOrder = [...listEl.querySelectorAll(selector)].map(el => el.dataset.groupId);
                const changed = nextOrder.some((id, idx) => id !== initialOrder[idx]);
                if (!changed) return;

                if (dragKind === 'section') {
                    store.update(s => {
                        const byId = new Map(s.ui.customSections.map(x => [x.id, x]));
                        s.ui.customSections = nextOrder.map(id => byId.get(id)).filter(Boolean);
                    });
                } else if (dragKind === 'project') {
                    store.update(s => { s.ui.projectGroupOrder = nextOrder; });
                }
            };

            const onUp = () => finish(false);
            const onCancel = () => finish(true);
            const onKey = ev => {
                if (ev.key === 'Escape' && dragging) {
                    ev.preventDefault();
                    finish(true);
                }
            };

            activeInteractionCleanups.add(cleanupOnly);
            window.addEventListener('pointermove', onMove, { passive: false });
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onCancel);
            window.addEventListener('keydown', onKey);
        });
    }
}

function wireDrawerRowPointerDrag(container, store, actions, groups) {
    const listEl = container.querySelector('.ag-drawer-list');
    const drawerEl = container.querySelector('.ag-drawer');
    const canvasLayer = container.querySelector('#ag-canvas-drop-layer');
    const footprint = container.querySelector('#ag-canvas-footprint');
    const footprintLabel = container.querySelector('#ag-canvas-footprint-label');
    if (!listEl || !drawerEl) return;

    const setCanvasZone = zone => {
        if (!canvasLayer || !footprint) return;
        if (!zone) {
            delete footprint.dataset.zone;
            canvasLayer.classList.remove('has-active-zone');
            return;
        }
        footprint.dataset.zone = zone;
        canvasLayer.classList.add('has-active-zone');
        if (footprintLabel) footprintLabel.textContent = CANVAS_ZONE_LABELS[zone] ?? 'Full screen';
    };

    const clearPaneOverlays = () => {
        for (const ov of container.querySelectorAll('.ag-snap-overlay[data-zone]')) {
            delete ov.dataset.zone;
        }
    };

    for (const row of listEl.querySelectorAll('.ag-drawer-row')) {
        const sid = row.dataset.openSession;
        const origGroupKey = row.dataset.rowGroup;

        row.addEventListener('pointerdown', e => {
            if (e.button !== 0 || e.target.closest('.ag-row-hover-acts, input')) return;
            const startX = e.clientX;
            const startY = e.clientY;
            const state = store.get();
            const session = state.sessions.find(s => s.id === sid);
            if (!session) return;

            const occupied = listOccupiedPanes(state.ui.layout);
            const draggingSole = occupied.length === 1 && occupied[0].sessionId === sid;
            const canvasMode = !state.ui.layout || draggingSole;

            let dragging = false;
            let overCanvas = false;
            let clone = null;
            let hoveredCollapsedGroupKey = null;
            let hoveredPaneDrop = null; // { paneId, zone }
            let hoveredCanvasZone = null;

            const beginDrag = () => {
                dragging = true;
                const rect = row.getBoundingClientRect();
                clone = row.cloneNode(true);
                clone.classList.add('ag-flip-floating', 'ag-flip-floating-row');
                if (drawerEl.classList.contains('density-compact')) {
                    clone.classList.add('ag-flip-floating-compact');
                }
                clone.style.left = `${rect.left}px`;
                clone.style.top = `${rect.top}px`;
                clone.style.width = `${rect.width}px`;
                clone.style.height = `${rect.height}px`;
                document.body.append(clone);
                row.classList.add('ag-flip-placeholder');
                document.body.classList.add('ag-flip-reordering');
            };

            const enterCanvasMode = () => {
                if (overCanvas) return;
                overCanvas = true;
                hoveredCollapsedGroupKey = null;
                clearDrawerDropMarks(container);
                clone.classList.add('ag-flip-floating-chip');
                document.body.classList.add('ag-dragging-session');
                document.body.classList.toggle('ag-dragging-canvas-mode', canvasMode);
            };

            const leaveCanvasMode = () => {
                if (!overCanvas) return;
                overCanvas = false;
                hoveredCanvasZone = null;
                hoveredPaneDrop = null;
                setCanvasZone(null);
                clearPaneOverlays();
                clone.classList.remove('ag-flip-floating-chip');
                document.body.classList.remove('ag-dragging-session', 'ag-dragging-canvas-mode');
            };

            const updateDrawerFlip = ev => {
                const listRect = listEl.getBoundingClientRect();
                if (ev.clientY < listRect.top + 28) listEl.scrollTop -= 8;
                else if (ev.clientY > listRect.bottom - 28) listEl.scrollTop += 8;

                clearDrawerDropMarks(container);
                hoveredCollapsedGroupKey = null;

                const st = store.get();
                const allGroups = [...listEl.querySelectorAll('.ag-drawer-group')];
                let targetGroupEl = null;

                for (const gEl of allGroups) {
                    const gRect = gEl.getBoundingClientRect();
                    if (ev.clientY >= gRect.top - 6 && ev.clientY <= gRect.bottom + 6) {
                        targetGroupEl = gEl;
                        break;
                    }
                }
                if (!targetGroupEl) return;

                const targetGroupKey = targetGroupEl.dataset.drawerGroup;
                if (!canSessionEnterGroup(session, targetGroupKey, st)) return;

                const toggleBtn = targetGroupEl.querySelector('[data-toggle-group]');
                const isCollapsed = toggleBtn?.getAttribute('aria-expanded') === 'false';
                const emptyBox = targetGroupEl.querySelector('[data-group-empty-drop]');

                if (isCollapsed) {
                    hoveredCollapsedGroupKey = targetGroupKey;
                    targetGroupEl.querySelector('[data-group-drop-head]')?.classList.add('is-drop-into');
                    return;
                }

                if (emptyBox && !targetGroupEl.contains(row)) {
                    flipAnimate(listEl, '.ag-drawer-row, .ag-drawer-group', () => {
                        emptyBox.style.display = 'none';
                        targetGroupEl.append(row);
                        row.dataset.rowGroup = targetGroupKey;
                    }, { exclude: row });
                    return;
                }

                const pointerY = ev.clientY;
                const rowsInGroup = [...targetGroupEl.querySelectorAll('.ag-drawer-row')];
                const alreadyInGroup = rowsInGroup.includes(row);

                if (!alreadyInGroup) {
                    let insertBeforeEl = null;
                    for (const sib of rowsInGroup) {
                        if (pointerY < getLayoutVerticalBounds(sib).mid) {
                            insertBeforeEl = sib;
                            break;
                        }
                    }
                    flipAnimate(listEl, '.ag-drawer-row, .ag-drawer-group', () => {
                        if (insertBeforeEl) targetGroupEl.insertBefore(row, insertBeforeEl);
                        else targetGroupEl.append(row);
                        row.dataset.rowGroup = targetGroupKey;
                    }, { exclude: row });
                    return;
                }

                const curIdx = rowsInGroup.indexOf(row);
                const targetIdx = findPointerReorderTarget(rowsInGroup, curIdx, pointerY);

                if (targetIdx !== curIdx) {
                    flipAnimate(listEl, '.ag-drawer-row', () => {
                        if (targetIdx < curIdx) {
                            targetGroupEl.insertBefore(row, rowsInGroup[targetIdx]);
                        } else {
                            targetGroupEl.insertBefore(row, rowsInGroup[targetIdx].nextSibling);
                        }
                    }, { exclude: row });
                }
            };

            const updateCanvasHit = ev => {
                if (canvasMode) {
                    if (!canvasLayer) return;
                    const rect = canvasLayer.getBoundingClientRect();
                    if (ev.clientX >= rect.left && ev.clientX <= rect.right && ev.clientY >= rect.top && ev.clientY <= rect.bottom) {
                        const zone = canvasZoneForPoint(rect, ev.clientX, ev.clientY);
                        hoveredCanvasZone = zone;
                        setCanvasZone(zone);
                    } else {
                        hoveredCanvasZone = null;
                        setCanvasZone(null);
                    }
                    return;
                }

                clearPaneOverlays();
                hoveredPaneDrop = null;
                const st = store.get();
                const isMax = Boolean(st.ui.maximizedPaneId);
                const isAlreadyTiled = Boolean(findPaneBySession(st.ui.layout, sid));

                for (const paneEl of container.querySelectorAll('.ag-pane')) {
                    const rect = paneEl.getBoundingClientRect();
                    if (ev.clientX < rect.left || ev.clientX > rect.right || ev.clientY < rect.top || ev.clientY > rect.bottom) continue;
                    const paneId = paneEl.dataset.paneId;
                    const isEmptySlot = paneEl.classList.contains('ag-empty-slot');
                    const allowed = isMax ? [] : allowedSplitZones(st.ui.layout, paneId);
                    const zone = snapZoneForPoint(rect, ev.clientX, ev.clientY, allowed);
                    const overlay = paneEl.querySelector('.ag-snap-overlay');
                    if (overlay) {
                        overlay.dataset.zone = zone;
                        const labelEl = overlay.querySelector('.ag-snap-label');
                        if (labelEl) {
                            const labels = {
                                left: 'Snap left',
                                right: 'Snap right',
                                top: 'Snap top',
                                bottom: 'Snap bottom',
                                center: isEmptySlot ? 'Fill empty area' : 'Replace pane',
                            };
                            if (zone === 'center' && isAlreadyTiled && !isEmptySlot) labelEl.textContent = 'Swap panes';
                            else if (zone === 'center' && isAlreadyTiled && isEmptySlot) labelEl.textContent = 'Move here';
                            else labelEl.textContent = labels[zone];
                        }
                    }
                    hoveredPaneDrop = { paneId, zone };
                    break;
                }
            };

            const onMove = ev => {
                if (!dragging) {
                    if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
                    beginDrag();
                }
                ev.preventDefault();
                const dx = ev.clientX - startX;
                const dy = ev.clientY - startY;
                const lift = isReducedMotion() ? '' : ' scale(1.015)';
                const drawerRect = drawerEl.getBoundingClientRect();
                const isOverCanvas = ev.clientX > drawerRect.right + 12;

                clone.style.transform = `translate3d(${dx}px, ${dy}px, 0)${lift}`;

                if (isOverCanvas) {
                    enterCanvasMode();
                    updateCanvasHit(ev);
                } else {
                    leaveCanvasMode();
                    updateDrawerFlip(ev);
                }
            };

            let finished = false;
            const cleanupOnly = () => {
                if (finished) return;
                finished = true;
                activeInteractionCleanups.delete(cleanupOnly);
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onCancel);
                window.removeEventListener('keydown', onKey);
                leaveCanvasMode();
                clearDrawerDropMarks(container);
                clone?.remove();
                row.classList.remove('ag-flip-placeholder');
                document.body.classList.remove('ag-flip-reordering');
            };

            const finish = cancelled => {
                if (finished) return;
                finished = true;
                activeInteractionCleanups.delete(cleanupOnly);
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onCancel);
                window.removeEventListener('keydown', onKey);
                if (!dragging) return;

                const swallowClick = ev => {
                    ev.preventDefault();
                    ev.stopPropagation();
                };
                window.addEventListener('click', swallowClick, { capture: true, once: true });
                window.setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 80);

                const droppedOnCanvas = overCanvas;
                const finalCanvasZone = hoveredCanvasZone;
                const finalPaneDrop = hoveredPaneDrop;
                const finalCollapsedGroupKey = hoveredCollapsedGroupKey;

                leaveCanvasMode();
                clearDrawerDropMarks(container);
                clone?.remove();
                row.classList.remove('ag-flip-placeholder');
                document.body.classList.remove('ag-flip-reordering');

                if (cancelled) {
                    store.update(() => {});
                    return;
                }

                if (droppedOnCanvas && canvasMode && finalCanvasZone) {
                    if (store.get().ui.poppedOutIds.includes(sid)) {
                        actions.dockBackSession(sid);
                    }
                    store.update(s => {
                        s.ui.maximizedPaneId = null;
                        const res = placeSessionInCanvasZone(sid, finalCanvasZone);
                        s.ui.layout = res.layout;
                        const sess = s.sessions.find(x => x.id === sid);
                        if (sess) sess.unread = false;
                        actions.notePaneInteraction(res.paneId);
                    });
                    return;
                }

                if (droppedOnCanvas && !canvasMode && finalPaneDrop) {
                    if (store.get().ui.poppedOutIds.includes(sid)) {
                        actions.dockBackSession(sid);
                    }
                    let capped = false;
                    store.update(s => {
                        s.ui.maximizedPaneId = null;
                        const res = dropSessionOnPane(s.ui.layout, finalPaneDrop.paneId, sid, finalPaneDrop.zone);
                        s.ui.layout = res.layout;
                        const sess = s.sessions.find(x => x.id === sid);
                        if (sess) sess.unread = false;
                        actions.notePaneInteraction(res.paneId);
                        capped = res.capped;
                    });
                    if (capped) {
                        say('Corners cannot split further (2×2 max) — replaced this area instead');
                    }
                    return;
                }

                if (droppedOnCanvas) {
                    // Released outside canvas drop zones: restore cleanly.
                    store.update(() => {});
                    return;
                }

                if (finalCollapsedGroupKey) {
                    moveSessionToGroup(store, groups, sid, finalCollapsedGroupKey, null, false);
                    return;
                }

                const finalGroupEl = row.closest('.ag-drawer-group');
                const finalGroupKey = finalGroupEl?.dataset.drawerGroup || origGroupKey;
                const orderedIds = finalGroupEl
                    ? [...finalGroupEl.querySelectorAll('.ag-drawer-row')].map(el => el.dataset.openSession)
                    : [];

                store.update(s => {
                    const sess = s.sessions.find(x => x.id === sid);
                    if (!sess) return;
                    if (finalGroupKey === 'pinned') {
                        sess.pinned = true;
                    } else if (finalGroupKey.startsWith('sec:')) {
                        sess.pinned = false;
                        sess.sectionId = finalGroupKey.slice(4);
                        const sec = s.ui.customSections?.find(x => x.id === sess.sectionId);
                        if (sec) sec.collapsed = false;
                    } else {
                        sess.pinned = false;
                        sess.sectionId = null;
                    }
                    if (!s.ui.sessionOrderByGroup) s.ui.sessionOrderByGroup = {};
                    if (orderedIds.length) {
                        s.ui.sessionOrderByGroup[finalGroupKey] = orderedIds;
                    }
                });
            };

            const onUp = () => finish(false);
            const onCancel = () => finish(true);
            const onKey = ev => {
                if (ev.key === 'Escape' && dragging) {
                    ev.preventDefault();
                    finish(true);
                }
            };

            activeInteractionCleanups.add(cleanupOnly);
            window.addEventListener('pointermove', onMove, { passive: false });
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onCancel);
            window.addEventListener('keydown', onKey);
        });
    }
}

function wireEdgeDrawerReveal(container, store, actions) {
    const ws = container.querySelector('.ag-sessions-workspace');
    const zone = container.querySelector('#ag-edge-reveal-zone');
    const btn = container.querySelector('#btn-expand-drawer');
    if (!ws || !zone || !btn) return;

    btn.addEventListener('click', () => actions.toggleDrawer());

    const PROXIMITY_X = 56;
    const PROXIMITY_Y = 72;
    ws.addEventListener('pointermove', ev => {
        if (store.get().ui.drawerOpen) {
            zone.classList.remove('is-near');
            return;
        }
        const rect = ws.getBoundingClientRect();
        const zoneRect = zone.getBoundingClientRect();
        const centerY = zoneRect.height > 0 ? zoneRect.top + zoneRect.height / 2 : rect.top + rect.height / 2;
        const dx = ev.clientX - rect.left;
        const nearX = dx >= -4 && dx <= PROXIMITY_X;
        const nearY = Math.abs(ev.clientY - centerY) <= PROXIMITY_Y;
        zone.classList.toggle('is-near', nearX && nearY);
    }, { passive: true });

    ws.addEventListener('pointerleave', () => {
        zone.classList.remove('is-near');
    });
}

function moveSessionToGroup(store, groups, sessionId, targetGroupKey, targetSessionId, placeAfter) {
    const group = groups.find(g => g.key === targetGroupKey);
    const currentIds = group ? group.sessions.map(s => s.id) : [];

    store.update(s => {
        const sess = s.sessions.find(x => x.id === sessionId);
        if (!sess) return;

        if (targetGroupKey === 'pinned') {
            sess.pinned = true;
        } else if (targetGroupKey.startsWith('sec:')) {
            sess.pinned = false;
            sess.sectionId = targetGroupKey.slice(4);
            const sec = s.ui.customSections?.find(x => x.id === sess.sectionId);
            if (sec) sec.collapsed = false;
        } else {
            // Dropped into a natural status or project group: unpin & clear custom section.
            sess.pinned = false;
            sess.sectionId = null;
        }

        if (!s.ui.sessionOrderByGroup) s.ui.sessionOrderByGroup = {};
        const baseIds = currentIds.includes(sessionId) ? currentIds : [...currentIds, sessionId];
        s.ui.sessionOrderByGroup[targetGroupKey] = targetSessionId
            ? reorderIdList(baseIds, sessionId, targetSessionId, placeAfter)
            : baseIds;
    });
}

function startDrawerInlineRename(container, sessionId, store, actions) {
    const titleEl = container.querySelector(`[data-row-title="${CSS.escape(sessionId)}"]`);
    const sess = store.get().sessions.find(s => s.id === sessionId);
    if (!titleEl || !sess) return;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'ag-drawer-rename-input';
    input.value = sess.title;
    input.maxLength = 80;
    input.setAttribute('aria-label', 'Rename session');
    titleEl.replaceWith(input);
    input.focus();
    input.setSelectionRange(0, input.value.length, 'backward');
    input.scrollLeft = 0;
    requestAnimationFrame(() => {
        if (input.isConnected) input.scrollLeft = 0;
    });

    let finished = false;
    const finish = (save, restoreFocus = false) => {
        if (finished) return;
        finished = true;
        if (restoreFocus) {
            pendingFocusSelector = `.ag-drawer-row[data-open-session="${CSS.escape(sessionId)}"] [data-row-hit]`;
        }
        const val = input.value.trim();
        if (save && val && val !== sess.title) {
            actions.renameSession(sessionId, val);
        } else {
            store.update(() => {});
        }
    };

    input.addEventListener('click', e => e.stopPropagation());
    input.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter') { e.preventDefault(); finish(true, true); }
        else if (e.key === 'Escape') { e.preventDefault(); finish(false, true); }
    });
    input.addEventListener('blur', () => finish(true, false));
}

function startSectionInlineRename(container, sectionId, store, actions) {
    const nameEl = container.querySelector(`[data-section-name="${CSS.escape(sectionId)}"]`);
    const sec = store.get().ui.customSections?.find(s => s.id === sectionId);
    if (!nameEl || !sec) return;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'ag-drawer-rename-input ag-section-rename-input';
    input.value = sec.name;
    input.maxLength = 40;
    input.setAttribute('aria-label', 'Rename section');
    nameEl.replaceWith(input);
    input.focus();
    input.setSelectionRange(0, input.value.length, 'backward');
    input.scrollLeft = 0;

    let finished = false;
    const finish = (save, restoreFocus = false) => {
        if (finished) return;
        finished = true;
        if (restoreFocus) {
            pendingFocusSelector = `[data-section-header="${CSS.escape(sectionId)}"]`;
        }
        const val = input.value.trim();
        if (save && val && val !== sec.name) {
            actions.renameSection(sectionId, val);
        } else {
            store.update(() => {});
        }
    };

    input.addEventListener('click', e => e.stopPropagation());
    input.addEventListener('pointerdown', e => e.stopPropagation());
    input.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter') { e.preventDefault(); finish(true, true); }
        else if (e.key === 'Escape') { e.preventDefault(); finish(false, true); }
    });
    input.addEventListener('blur', () => finish(true, false));
}

function openGroupContextMenu(group, where, opener, container, store, actions, groups) {
    const menu = container.querySelector('#ag-drawer-context-menu');
    if (!menu) return;
    if (isOpen(menu)) close(menu, 'cancel');

    const sectionIds = (store.get().ui.customSections ?? []).map(s => s.id);
    const projectKeys = groups.filter(g => g.kind === 'project').map(g => g.projectKey);
    const orderList = group.kind === 'section' ? sectionIds : group.kind === 'project' ? projectKeys : [];
    const curId = group.kind === 'section' ? group.sectionId : group.kind === 'project' ? group.projectKey : null;
    const curIdx = curId != null ? orderList.indexOf(curId) : -1;
    const canMoveUp = curIdx > 0;
    const canMoveDown = curIdx >= 0 && curIdx < orderList.length - 1;

    menu.setAttribute('aria-label', `Actions for ${group.label}`);
    menu.innerHTML = `
        ${group.kind === 'section' ? `
            <button type="button" class="hk-menu-item ag-pop-menu-item" role="menuitem" data-gctx="rename">
                ${iconSvg('edit')}
                <span>Rename section</span>
            </button>
        ` : ''}
        <button type="button" class="hk-menu-item ag-pop-menu-item" role="menuitem" data-gctx="toggle-collapse">
            ${iconSvg(group.collapsed ? 'opens-here' : 'opens-screen')}
            <span>${group.collapsed ? 'Expand group' : 'Collapse group'}</span>
        </button>
        ${(group.kind === 'section' || group.kind === 'project') && orderList.length > 1 ? `
            <button type="button" class="hk-menu-item ag-pop-menu-item" role="menuitem" data-gctx="move-up" ${canMoveUp ? '' : 'disabled'}>
                ${iconSvg('previous')}
                <span>Move up</span>
                <kbd class="ag-kbd ag-push-end">Shift+↑</kbd>
            </button>
            <button type="button" class="hk-menu-item ag-pop-menu-item" role="menuitem" data-gctx="move-down" ${canMoveDown ? '' : 'disabled'}>
                ${iconSvg('next')}
                <span>Move down</span>
                <kbd class="ag-kbd ag-push-end">Shift+↓</kbd>
            </button>
        ` : ''}
        <hr class="ag-pop-sep">
        <button type="button" class="hk-menu-item ag-pop-menu-item" role="menuitem" data-gctx="new-section">
            ${iconSvg('add')}
            <span>New section…</span>
        </button>
        ${group.kind === 'section' ? `
            <hr class="ag-pop-sep">
            <button type="button" class="hk-menu-item ag-pop-menu-item danger" role="menuitem" data-gctx="delete-section">
                ${iconSvg('close')}
                <span>Delete section</span>
            </button>
        ` : ''}
    `;

    menu.onclick = e => {
        const item = e.target.closest('[data-gctx]');
        if (!item || item.disabled) return;
        const act = item.dataset.gctx;
        close(menu, 'pick');
        if (act === 'rename' && group.sectionId) {
            startSectionInlineRename(container, group.sectionId, store, actions);
        } else if (act === 'toggle-collapse') {
            store.update(s => {
                if (group.kind === 'section' && group.sectionId) {
                    const sec = s.ui.customSections?.find(x => x.id === group.sectionId);
                    if (sec) sec.collapsed = !sec.collapsed;
                } else {
                    if (!s.ui.collapsedGroups) s.ui.collapsedGroups = {};
                    s.ui.collapsedGroups[group.key] = !s.ui.collapsedGroups[group.key];
                }
            });
        } else if ((act === 'move-up' || act === 'move-down') && curId != null) {
            const delta = act === 'move-up' ? -1 : 1;
            const next = shiftIdInList(orderList, curId, delta);
            if (!next) return;
            if (group.kind === 'section') {
                store.update(s => {
                    const byId = new Map(s.ui.customSections.map(x => [x.id, x]));
                    s.ui.customSections = next.map(id => byId.get(id)).filter(Boolean);
                });
            } else if (group.kind === 'project') {
                store.update(s => { s.ui.projectGroupOrder = next; });
            }
        } else if (act === 'new-section') {
            actions.promptNewSection(null);
        } else if (act === 'delete-section' && group.sectionId) {
            actions.deleteSection(group.sectionId);
        }
    };

    menu.onkeydown = e => {
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        const items = [...menu.querySelectorAll('[role="menuitem"]:not(:disabled)')];
        if (!items.length) return;
        e.preventDefault();
        const at = items.indexOf(document.activeElement);
        let next = 0;
        if (e.key === 'ArrowDown') next = at < 0 ? 0 : (at + 1) % items.length;
        else if (e.key === 'ArrowUp') next = at <= 0 ? items.length - 1 : at - 1;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = items.length - 1;
        items[next]?.focus();
    };

    menu.openAt(where, opener);
}

function openRowContextMenu(sessionId, where, opener, container, store, actions) {
    const menu = container.querySelector('#ag-drawer-context-menu');
    if (!menu) return;
    if (isOpen(menu)) close(menu, 'cancel');

    const state = store.get();
    const session = state.sessions.find(s => s.id === sessionId);
    if (!session) return;

    const cli = state.clis[session.cli];
    const tiledIds = tiledSessionIds(state.ui.layout);
    const isTiled = tiledIds.has(sessionId);
    const isPopped = state.ui.poppedOutIds.includes(sessionId);
    const canSplitIn = !isTiled && !isPopped && tiledIds.size >= 1 && tiledIds.size < 4;
    const sections = Array.isArray(state.ui.customSections) ? state.ui.customSections : [];
    const curSecName = sections.find(sec => sec.id === session.sectionId)?.name ?? 'None';

    menu.setAttribute('aria-label', `Actions for ${session.title}`);
    menu.innerHTML = `
        <button type="button" class="hk-menu-item ag-pop-menu-item" role="menuitem" data-ctx="${isTiled ? 'hide' : 'open'}">
            ${iconSvg(isTiled ? 'close' : 'opens-screen')}
            <span>${isPopped ? 'Focus pop-out window' : isTiled ? 'Hide from workspace' : tiledIds.size === 1 ? 'Switch to session' : 'Open in workspace'}</span>
        </button>
        ${canSplitIn ? `
            <button type="button" class="hk-menu-item ag-pop-menu-item" role="menuitem" data-ctx="split">
                ${iconSvg('add')}
                <span>Open in split</span>
                <kbd class="ag-kbd ag-push-end">Ctrl+Click</kbd>
            </button>
        ` : ''}
        <button type="button" class="hk-menu-item ag-pop-menu-item" role="menuitem" data-ctx="rename">
            ${iconSvg('edit')}
            <span>Rename</span>
            <kbd class="ag-kbd ag-push-end">R</kbd>
        </button>
        <button type="button" class="hk-menu-item ag-pop-menu-item" role="menuitem" data-ctx="pin">
            ${pinSvg()}
            <span>${session.pinned ? 'Unpin' : 'Pin to top'}</span>
            <kbd class="ag-kbd ag-push-end">P</kbd>
        </button>
        <button type="button" class="hk-menu-item ag-pop-menu-item" role="menuitem" data-ctx="unread">
            ${iconSvg('messages')}
            <span>${session.unread ? 'Mark as read' : 'Mark as unread'}</span>
            <kbd class="ag-kbd ag-push-end">U</kbd>
        </button>

        <hr class="ag-pop-sep">

        <div class="ag-submenu-wrap" data-ctx-section-wrap>
            <button type="button" class="hk-menu-item ag-pop-menu-item ag-submenu-trigger" role="menuitem" data-ctx-section-trigger aria-haspopup="menu" aria-expanded="false">
                <span class="ag-submenu-trigger-label">Section</span>
                <span class="ag-submenu-trigger-val ag-truncate">${esc(curSecName)}</span>
                <span class="ag-submenu-trigger-chev" aria-hidden="true">${iconSvg('opens-screen')}</span>
            </button>
            <div class="ag-submenu-flyout" data-ctx-section-flyout role="menu" aria-label="Move to section">
                <button type="button" class="hk-menu-item ag-submenu-option" role="menuitemradio" aria-checked="${!session.sectionId}" data-ctx-section="">
                    <span class="ag-model-option-label">None</span>
                    ${!session.sectionId ? `<span class="ag-model-check" aria-hidden="true">${iconSvg('done')}</span>` : ''}
                </button>
                ${sections.map(sec => {
                    const isCur = session.sectionId === sec.id;
                    return `
                        <button type="button" class="hk-menu-item ag-submenu-option" role="menuitemradio" aria-checked="${isCur}" data-ctx-section="${esc(sec.id)}">
                            <span class="ag-model-option-label">${esc(sec.name)}</span>
                            ${isCur ? `<span class="ag-model-check" aria-hidden="true">${iconSvg('done')}</span>` : ''}
                        </button>
                    `;
                }).join('')}
                <hr class="ag-model-sep-line">
                <button type="button" class="hk-menu-item ag-submenu-option" role="menuitem" data-ctx="new-section">
                    ${iconSvg('add')}
                    <span class="ag-model-option-label">New section…</span>
                </button>
            </div>
        </div>

        <hr class="ag-pop-sep">

        <button type="button" class="hk-menu-item ag-pop-menu-item" role="menuitem" data-ctx="popout">
            ${iconSvg(isPopped ? 'back' : 'leaves-app')}
            <span>${isPopped ? 'Dock back into workspace' : 'Pop out into own window'}</span>
        </button>
        ${cli?.supportsFork ? `
            <button type="button" class="hk-menu-item ag-pop-menu-item" role="menuitem" data-ctx="fork">
                ${branchSvg()}
                <span>Fork as copy</span>
            </button>
        ` : ''}

        <hr class="ag-pop-sep">

        <button type="button" class="hk-menu-item ag-pop-menu-item danger" role="menuitem" data-ctx="end">
            ${iconSvg('close')}
            <span>End session</span>
        </button>
    `;

    const secWrap = menu.querySelector('[data-ctx-section-wrap]');
    const secTrigger = menu.querySelector('[data-ctx-section-trigger]');
    const secFlyout = menu.querySelector('[data-ctx-section-flyout]');
    let flyTimer = 0;

    const closeFlyout = () => {
        if (flyTimer) { window.clearTimeout(flyTimer); flyTimer = 0; }
        secWrap?.classList.remove('is-open');
        secTrigger?.setAttribute('aria-expanded', 'false');
    };

    const openFlyout = () => {
        if (flyTimer) { window.clearTimeout(flyTimer); flyTimer = 0; }
        if (!secWrap || !secTrigger || !secFlyout) return;
        secWrap.classList.add('is-open');
        secTrigger.setAttribute('aria-expanded', 'true');
        secFlyout.dataset.side = 'right';
        secFlyout.style.top = '';
        secFlyout.style.transform = '';

        const popRect = menu.getBoundingClientRect();
        const flyRect = secFlyout.getBoundingClientRect();
        const vw = document.documentElement.clientWidth;
        const vh = window.innerHeight;
        const rightRoom = vw - 8 - (popRect.right + 10);
        const leftRoom = popRect.left - 10 - 8;
        if (flyRect.width > rightRoom && leftRoom >= rightRoom) {
            secFlyout.dataset.side = 'left';
        }
        const nextRect = secFlyout.getBoundingClientRect();
        let shiftX = 0;
        if (nextRect.right > vw - 8) shiftX = -Math.ceil(nextRect.right - (vw - 8));
        else if (nextRect.left < 8) shiftX = Math.ceil(8 - nextRect.left);
        if (shiftX) secFlyout.style.transform = `translateX(${shiftX}px)`;
        let shiftY = 0;
        if (nextRect.bottom > vh - 8) shiftY = -Math.ceil(nextRect.bottom - (vh - 8));
        if (nextRect.top + shiftY < 8) shiftY += Math.ceil(8 - (nextRect.top + shiftY));
        if (shiftY) secFlyout.style.top = `${-6 + shiftY}px`;
    };

    const scheduleCloseFlyout = () => {
        if (flyTimer) window.clearTimeout(flyTimer);
        flyTimer = window.setTimeout(closeFlyout, 160);
    };

    if (secWrap && secTrigger && secFlyout) {
        secWrap.addEventListener('pointerenter', openFlyout);
        secWrap.addEventListener('pointerleave', scheduleCloseFlyout);
        secTrigger.addEventListener('click', e => {
            e.stopPropagation();
            if (secWrap.classList.contains('is-open')) closeFlyout();
            else openFlyout();
        });
        for (const other of menu.querySelectorAll(':scope > [role="menuitem"]')) {
            other.addEventListener('pointerenter', closeFlyout);
        }
    }

    menu.onclick = e => {
        const secOpt = e.target.closest('[data-ctx-section]');
        if (secOpt) {
            close(menu, 'pick');
            actions.moveSessionToSection(sessionId, secOpt.dataset.ctxSection || null);
            return;
        }
        const item = e.target.closest('[data-ctx]');
        if (!item) return;
        const act = item.dataset.ctx;
        close(menu, 'pick');
        if (act === 'hide') actions.hideSession(sessionId);
        else if (act === 'open') actions.clickSession(sessionId);
        else if (act === 'split') actions.clickSession(sessionId, { split: true });
        else if (act === 'rename') startDrawerInlineRename(container, sessionId, store, actions);
        else if (act === 'pin') actions.togglePinSession(sessionId);
        else if (act === 'unread') actions.toggleUnreadSession(sessionId);
        else if (act === 'new-section') actions.promptNewSection(sessionId);
        else if (act === 'popout') {
            if (isPopped) actions.dockBackSession(sessionId);
            else actions.popOutSession(sessionId);
        } else if (act === 'fork') actions.forkSession(sessionId);
        else if (act === 'end') {
            confirmEndSession(document, session, () => actions.endSession(sessionId));
        }
    };

    menu.onkeydown = e => {
        const flyOpen = Boolean(secWrap?.classList.contains('is-open'));
        const inFlyout = Boolean(secFlyout && secFlyout.contains(document.activeElement));

        if (e.key === 'Escape' && flyOpen) {
            e.preventDefault();
            e.stopPropagation();
            closeFlyout();
            secTrigger?.focus({ preventScroll: true });
            return;
        }
        if (e.key === 'ArrowRight' && secTrigger && document.activeElement === secTrigger) {
            e.preventDefault();
            openFlyout();
            (secFlyout?.querySelector('[aria-checked="true"]') ?? secFlyout?.querySelector('[role="menuitemradio"], [role="menuitem"]'))?.focus({ preventScroll: true });
            return;
        }
        if (e.key === 'ArrowLeft' && flyOpen) {
            e.preventDefault();
            closeFlyout();
            secTrigger?.focus({ preventScroll: true });
            return;
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        const items = inFlyout
            ? [...secFlyout.querySelectorAll('[role="menuitemradio"], [role="menuitem"]')]
            : [...menu.querySelectorAll(':scope > [role="menuitem"], [data-ctx-section-trigger]')];
        if (!items.length) return;
        e.preventDefault();
        const at = items.indexOf(document.activeElement);
        let next = 0;
        if (e.key === 'ArrowDown') next = at < 0 ? 0 : (at + 1) % items.length;
        else if (e.key === 'ArrowUp') next = at <= 0 ? items.length - 1 : at - 1;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = items.length - 1;
        items[next]?.focus();
    };

    menu.openAt(where, opener);
}

function wireDrawerResizer(container, store) {
    const ws = container.querySelector('.ag-sessions-workspace');
    const handle = container.querySelector('#ag-drawer-resizer');
    if (!ws || !handle) return;

    const commitWidth = nextWidth => {
        const clamped = clampDrawerWidth(nextWidth);
        if (clamped === clampDrawerWidth(store.get().ui.drawerWidth)) return;
        ws.style.setProperty('--ag-drawer-w', `${clamped}px`);
        handle.setAttribute('aria-valuenow', String(clamped));
        pendingFocusSelector = '#ag-drawer-resizer';
        store.update(s => { s.ui.drawerWidth = clamped; });
    };

    handle.addEventListener('dblclick', () => {
        if (clampDrawerWidth(store.get().ui.drawerWidth) === DRAWER_DEFAULT_W) return;
        ws.style.setProperty('--ag-drawer-w', `${DRAWER_DEFAULT_W}px`);
        handle.setAttribute('aria-valuenow', String(DRAWER_DEFAULT_W));
        store.update(s => { s.ui.drawerWidth = DRAWER_DEFAULT_W; });
    });

    handle.addEventListener('keydown', e => {
        const cur = clampDrawerWidth(store.get().ui.drawerWidth);
        const step = e.shiftKey ? 40 : 16;
        if (e.key === 'ArrowLeft') { e.preventDefault(); commitWidth(cur - step); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); commitWidth(cur + step); }
        else if (e.key === 'Home') { e.preventDefault(); commitWidth(DRAWER_MIN_W); }
        else if (e.key === 'End') { e.preventDefault(); commitWidth(DRAWER_MAX_W); }
        else if (e.key === 'Enter' || e.key === '0') { e.preventDefault(); commitWidth(DRAWER_DEFAULT_W); }
    });

    handle.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.preventDefault();
        const wsLeft = ws.getBoundingClientRect().left;
        const startX = e.clientX;
        const initial = clampDrawerWidth(store.get().ui.drawerWidth);
        let latest = initial;
        let moved = false;

        const onMove = ev => {
            if (!moved) {
                if (Math.abs(ev.clientX - startX) < 2) return;
                moved = true;
                handle.classList.add('is-dragging');
                ws.classList.add('is-resizing-drawer');
            }
            latest = clampDrawerWidth(ev.clientX - wsLeft);
            ws.style.setProperty('--ag-drawer-w', `${latest}px`);
            handle.setAttribute('aria-valuenow', String(latest));
        };
        let finished = false;
        const cleanupResize = (commit) => {
            if (finished) return;
            finished = true;
            activeInteractionCleanups.delete(cancelResize);
            handle.classList.remove('is-dragging');
            ws.classList.remove('is-resizing-drawer');
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onCancel);
            if (commit && moved && latest !== initial) {
                store.update(s => { s.ui.drawerWidth = latest; });
            }
        };
        const onUp = () => cleanupResize(true);
        const onCancel = () => cleanupResize(false);
        const cancelResize = () => cleanupResize(false);

        activeInteractionCleanups.add(cancelResize);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
    });
}

// --- Whole-canvas drop layer (clean 2x2 hairline blueprint) ------------------------------------

function wireCanvasDropLayer(container, store, actions) {
    const layer = container.querySelector('#ag-canvas-drop-layer');
    const footprint = container.querySelector('#ag-canvas-footprint');
    const labelEl = container.querySelector('#ag-canvas-footprint-label');
    if (!layer || !footprint) return;

    const setActiveZone = zone => {
        if (!zone) {
            delete footprint.dataset.zone;
            layer.classList.remove('has-active-zone');
            return;
        }
        footprint.dataset.zone = zone;
        layer.classList.add('has-active-zone');
        if (labelEl) labelEl.textContent = CANVAS_ZONE_LABELS[zone] ?? 'Full screen';
    };

    layer.addEventListener('dragover', e => {
        if (activeDrag?.kind !== 'session' || !activeDrag.canvasMode) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const zone = canvasZoneForPoint(layer.getBoundingClientRect(), e.clientX, e.clientY);
        setActiveZone(zone);
    });

    layer.addEventListener('dragleave', e => {
        if (e.relatedTarget && layer.contains(e.relatedTarget)) return;
        setActiveZone(null);
    });

    layer.addEventListener('drop', e => {
        if (activeDrag?.kind !== 'session' || !activeDrag.canvasMode) return;
        e.preventDefault();
        const zone = footprint.dataset.zone || canvasZoneForPoint(layer.getBoundingClientRect(), e.clientX, e.clientY);
        const sid = activeDrag.sessionId || e.dataTransfer.getData('text/plain');
        endDrag(container);
        if (!sid || !store.get().sessions.some(x => x.id === sid)) return;

        if (store.get().ui.poppedOutIds.includes(sid)) {
            actions.dockBackSession(sid);
        }
        store.update(s => {
            s.ui.maximizedPaneId = null;
            const res = placeSessionInCanvasZone(sid, zone);
            s.ui.layout = res.layout;
            const sess = s.sessions.find(x => x.id === sid);
            if (sess) sess.unread = false;
            actions.notePaneInteraction(res.paneId);
        });
    });
}

// --- Tiling canvas rendering & snapped drag/drop + divider resize --------------------------------

function renderWorkspaceCanvas(canvasEl, store, actions, slotCount) {
    const state = store.get();
    const layout = state.ui.layout;
    const maxPane = state.ui.maximizedPaneId ? findPaneById(layout, state.ui.maximizedPaneId) : null;

    if (!layout) {
        const poppedCount = state.ui.poppedOutIds.length;
        canvasEl.innerHTML = `
            <div class="ag-empty-canvas" id="ag-empty-drop">
                <div class="ag-empty-canvas-inner">
                    <p class="ag-empty-canvas-title">${poppedCount ? 'Sessions are open in their own windows' : 'No session open in workspace'}</p>
                    <p class="hk-note">Click a session in the list to open it full screen, or drag one into any half or corner. Running sessions keep going in the background.</p>
                    <div class="ag-empty-canvas-actions">
                        <button type="button" class="hk-button primary" id="btn-empty-new-session">
                            ${iconSvg('add')}
                            New session
                        </button>
                    </div>
                </div>
            </div>
        `;
        canvasEl.querySelector('#btn-empty-new-session')?.addEventListener('click', () => {
            actions.openNewSessionStub();
        });
        return;
    }

    canvasEl.innerHTML = '';
    const rootNode = maxPane ? maxPane : layout;
    const deferredMounts = [];
    const dom = buildNodeElement(rootNode, store, actions, {
        slotCount,
        isMaximized: Boolean(maxPane),
        deferredMounts,
    });
    canvasEl.appendChild(dom);
    for (const mountFn of deferredMounts) mountFn();
}

function buildNodeElement(node, store, actions, ctx) {
    if (node.type === 'pane') {
        return node.sessionId == null
            ? buildEmptySlotElement(node, store, actions, ctx)
            : buildPaneElement(node, store, actions, ctx);
    }

    const splitEl = document.createElement('div');
    splitEl.className = `ag-split-node dir-${node.dir}`;
    splitEl.dataset.splitId = node.id;
    applySplitGrid(splitEl, node.dir, node.ratio);

    const aEl = buildNodeElement(node.a, store, actions, ctx);
    const divider = document.createElement('div');
    divider.className = `ag-splitter dir-${node.dir}`;
    divider.dataset.splitterId = node.id;
    divider.tabIndex = 0;
    divider.setAttribute('role', 'separator');
    divider.setAttribute('aria-orientation', node.dir === 'row' ? 'vertical' : 'horizontal');
    divider.setAttribute('aria-label', node.dir === 'row' ? 'Resize columns' : 'Resize rows');
    divider.setAttribute('aria-valuemin', '25');
    divider.setAttribute('aria-valuemax', '75');
    divider.setAttribute('aria-valuenow', String(Math.round(node.ratio * 100)));
    divider.title = 'Drag or use arrow keys to resize · Double-click or Enter to equalize';
    const bEl = buildNodeElement(node.b, store, actions, ctx);

    splitEl.append(aEl, divider, bEl);
    wireSplitter(divider, splitEl, node, store, actions);
    return splitEl;
}

function applySplitGrid(splitEl, dir, ratio) {
    const aPct = (ratio * 100).toFixed(3);
    const bPct = ((1 - ratio) * 100).toFixed(3);
    if (dir === 'row') {
        splitEl.style.gridTemplateColumns = `minmax(0, ${aPct}%) 5px minmax(0, ${bPct}%)`;
        splitEl.style.gridTemplateRows = 'minmax(0, 1fr)';
    } else {
        splitEl.style.gridTemplateRows = `minmax(0, ${aPct}%) 5px minmax(0, ${bPct}%)`;
        splitEl.style.gridTemplateColumns = 'minmax(0, 1fr)';
    }
}

function wireSplitter(divider, splitEl, node, store, actions) {
    const getCrosshairPeer = () => {
        const layout = store.get().ui.layout;
        if (!is2x2Crosshair(layout)) return null;
        if (node.id !== layout.a.id && node.id !== layout.b.id) return null;
        const peerId = node.id === layout.a.id ? layout.b.id : layout.a.id;
        const canvas = splitEl.closest('#ag-canvas');
        if (!canvas) return null;
        const peerSplit = canvas.querySelector(`.ag-split-node[data-split-id="${CSS.escape(peerId)}"]`);
        const peerDivider = canvas.querySelector(`.ag-splitter[data-splitter-id="${CSS.escape(peerId)}"]`);
        return peerSplit ? { splitEl: peerSplit, divider: peerDivider } : null;
    };

    const syncGrid = ratio => {
        applySplitGrid(splitEl, node.dir, ratio);
        const pct = String(Math.round(ratio * 100));
        divider.setAttribute('aria-valuenow', pct);
        const peer = getCrosshairPeer();
        if (peer) {
            applySplitGrid(peer.splitEl, node.dir, ratio);
            peer.divider?.setAttribute('aria-valuenow', pct);
        }
    };

    const commitRatio = next => {
        const clamped = clampRatio(next);
        if (Math.abs(clamped - node.ratio) < 0.001) return;
        syncGrid(clamped);
        pendingFocusSelector = `.ag-splitter[data-splitter-id="${CSS.escape(node.id)}"]`;
        store.update(s => { s.ui.layout = setSplitRatio(s.ui.layout, node.id, clamped); });
    };

    divider.addEventListener('dblclick', () => {
        if (Math.abs(node.ratio - 0.5) < 0.001) return;
        syncGrid(0.5);
        store.update(s => { s.ui.layout = setSplitRatio(s.ui.layout, node.id, 0.5); });
    });

    divider.addEventListener('keydown', e => {
        const step = e.shiftKey ? 0.1 : 0.05;
        const decKey = node.dir === 'row' ? 'ArrowLeft' : 'ArrowUp';
        const incKey = node.dir === 'row' ? 'ArrowRight' : 'ArrowDown';
        if (e.key === decKey) { e.preventDefault(); commitRatio(node.ratio - step); }
        else if (e.key === incKey) { e.preventDefault(); commitRatio(node.ratio + step); }
        else if (e.key === 'Home') { e.preventDefault(); commitRatio(0); }
        else if (e.key === 'End') { e.preventDefault(); commitRatio(1); }
        else if (e.key === 'Enter' || e.key === '0') { e.preventDefault(); commitRatio(0.5); }
    });

    divider.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.preventDefault();
        const rect = splitEl.getBoundingClientRect();
        const startPos = node.dir === 'row' ? e.clientX : e.clientY;
        const initialRatio = node.ratio;
        let latestRatio = initialRatio;
        let moved = false;

        const onMove = ev => {
            const curPos = node.dir === 'row' ? ev.clientX : ev.clientY;
            if (!moved) {
                if (Math.abs(curPos - startPos) < 2) return;
                moved = true;
                divider.classList.add('is-dragging');
                getCrosshairPeer()?.divider?.classList.add('is-dragging');
            }
            const raw = node.dir === 'row'
                ? (ev.clientX - rect.left) / Math.max(1, rect.width)
                : (ev.clientY - rect.top) / Math.max(1, rect.height);
            latestRatio = clampRatio(raw);
            syncGrid(latestRatio);
        };
        let finished = false;
        const cleanupSplit = (commit) => {
            if (finished) return;
            finished = true;
            activeInteractionCleanups.delete(cancelSplit);
            divider.classList.remove('is-dragging');
            getCrosshairPeer()?.divider?.classList.remove('is-dragging');
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onCancel);
            if (!commit && moved) {
                syncGrid(initialRatio);
            }
            if (commit && moved && latestRatio !== initialRatio) {
                store.update(s => { s.ui.layout = setSplitRatio(s.ui.layout, node.id, latestRatio); });
            }
        };
        const onUp = () => cleanupSplit(true);
        const onCancel = () => cleanupSplit(false);
        const cancelSplit = () => cleanupSplit(false);

        activeInteractionCleanups.add(cancelSplit);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
    });
}

function buildEmptySlotElement(pane, store, actions, ctx) {
    const wrap = document.createElement('div');
    wrap.className = 'ag-pane ag-empty-slot';
    wrap.dataset.paneId = pane.id;

    wrap.innerHTML = `
        <div class="ag-empty-slot-box">
            <button type="button" class="hk-icon-button small ag-empty-slot-close" title="Collapse empty space" aria-label="Collapse empty space">
                ${iconSvg('close')}
            </button>
            <p class="ag-empty-slot-label">Empty area</p>
            <p class="hk-note">Drop a session here or click one in the list</p>
        </div>
        <div class="ag-snap-overlay"><span class="ag-snap-label"></span></div>
    `;

    wrap.querySelector('.ag-empty-slot-close')?.addEventListener('click', () => {
        store.update(s => {
            s.ui.layout = pruneIfAllEmpty(removePane(s.ui.layout, pane.id));
        });
    });

    wirePaneDropTarget(wrap, pane, store, actions, ctx, true);
    return wrap;
}

function buildPaneElement(pane, store, actions, ctx) {
    const state = store.get();
    const session = state.sessions.find(s => s.id === pane.sessionId) ?? state.sessions[0];

    const wrap = document.createElement('div');
    wrap.className = 'ag-pane';
    wrap.dataset.paneId = pane.id;

    const host = document.createElement('div');
    host.className = 'ag-pane-inner';

    const overlay = document.createElement('div');
    overlay.className = 'ag-snap-overlay';
    overlay.innerHTML = `<span class="ag-snap-label"></span>`;

    wrap.append(host, overlay);

    if (session) {
        const mountSession = () => {
            renderSessionView(host, session, store, actions, {
                paneId: pane.id,
                paneCount: ctx.slotCount,
                isMaximized: ctx.isMaximized,
                isPopout: false,
                onInteract: () => actions.notePaneInteraction(pane.id),
                onClosePane: () => {
                    store.update(s => {
                        s.ui.layout = clearPaneSession(s.ui.layout, pane.id);
                        if (s.ui.maximizedPaneId === pane.id) s.ui.maximizedPaneId = null;
                    });
                    say('Pane cleared — session keeps running in the Sessions list');
                },
                onToggleMaximize: () => {
                    store.update(s => {
                        s.ui.maximizedPaneId = s.ui.maximizedPaneId === pane.id ? null : pane.id;
                    });
                },
            });

            const dragZone = host.querySelector('[data-drag-pane]');
            dragZone?.addEventListener('dragstart', e => {
                const sid = dragZone.dataset.dragSession;
                startSessionDrag(store.get(), sid, pane.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', sid);
                wrap.classList.add('is-dragging');
            });
            dragZone?.addEventListener('dragend', () => {
                wrap.classList.remove('is-dragging');
                endDrag(document);
            });
        };
        if (ctx.deferredMounts) ctx.deferredMounts.push(mountSession);
        else mountSession();
    }

    wirePaneDropTarget(wrap, pane, store, actions, ctx, false);
    return wrap;
}

function wirePaneDropTarget(wrap, pane, store, actions, ctx, isEmptySlot) {
    const overlay = wrap.querySelector('.ag-snap-overlay');
    const zoneLabels = {
        left: 'Snap left',
        right: 'Snap right',
        top: 'Snap top',
        bottom: 'Snap bottom',
        center: isEmptySlot ? 'Fill empty area' : 'Replace pane',
    };

    wrap.addEventListener('dragover', e => {
        if (activeDrag?.kind !== 'session' || activeDrag.canvasMode) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';

        const st = store.get();
        const isSelf = activeDrag?.fromPaneId === pane.id;
        const isAlreadyTiled = activeDrag ? Boolean(findPaneBySession(st.ui.layout, activeDrag.sessionId)) : false;
        const allowed = ctx.isMaximized ? [] : allowedSplitZones(st.ui.layout, pane.id);
        const zone = snapZoneForPoint(wrap.getBoundingClientRect(), e.clientX, e.clientY, allowed);

        if (isSelf && zone === 'center') {
            delete overlay.dataset.zone;
            return;
        }

        overlay.dataset.zone = zone;
        const labelEl = overlay.querySelector('.ag-snap-label');
        if (labelEl) {
            if (zone === 'center' && isAlreadyTiled && !isEmptySlot) labelEl.textContent = 'Swap panes';
            else if (zone === 'center' && isAlreadyTiled && isEmptySlot) labelEl.textContent = 'Move here';
            else labelEl.textContent = zoneLabels[zone];
        }
    });

    wrap.addEventListener('dragleave', e => {
        if (e.relatedTarget && wrap.contains(e.relatedTarget)) return;
        delete overlay.dataset.zone;
    });

    wrap.addEventListener('drop', e => {
        if (activeDrag && activeDrag.kind !== 'session') return;
        if (activeDrag?.canvasMode) return;
        e.preventDefault();
        const zone = overlay.dataset.zone || 'center';
        const sid = activeDrag?.sessionId || e.dataTransfer.getData('text/plain');
        const wasSelfCenter = activeDrag?.fromPaneId === pane.id && zone === 'center';
        endDrag(document);
        if (!sid || wasSelfCenter || !store.get().sessions.some(x => x.id === sid)) return;

        if (store.get().ui.poppedOutIds.includes(sid)) {
            actions.dockBackSession(sid);
        }

        let capped = false;
        store.update(s => {
            s.ui.maximizedPaneId = null;
            const res = dropSessionOnPane(s.ui.layout, pane.id, sid, zone);
            s.ui.layout = res.layout;
            const sess = s.sessions.find(x => x.id === sid);
            if (sess) sess.unread = false;
            actions.notePaneInteraction(res.paneId);
            capped = res.capped;
        });
        if (capped) {
            say('Corners cannot split further (2×2 max) — replaced this area instead');
        }
    });
}

function clearDrawerDropMarks(root) {
    for (const el of root.querySelectorAll('.drop-before, .drop-after, .is-drop-into')) {
        el.classList.remove('drop-before', 'drop-after', 'is-drop-into');
    }
}

function clearDropHighlights(root) {
    clearDrawerDropMarks(root);
    for (const ov of root.querySelectorAll('.ag-snap-overlay[data-zone], .ag-canvas-footprint[data-zone]')) {
        delete ov.dataset.zone;
    }
    for (const el of root.querySelectorAll('.ag-canvas-drop-layer.has-active-zone')) {
        el.classList.remove('has-active-zone');
    }
}
