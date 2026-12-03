// Screen 1: Sessions workspace — resizable, smooth-sliding sessions drawer (By status / By project,
// Pinned & custom sections, drag & Shift+Arrow reorder, right-click context menu, Customize view
// popover, unread dots) + strict 2x2 (/4) snapped tiling canvas.

import { iconSvg } from '../house-kit/icons.js';
import { close, say } from '../house-kit/layers.js';
import { esc, fmtRemaining, stateTone } from '../format.js';
import { renderSessionView } from '../session-view.js';
import {
    allowedSplitZones,
    canvasZoneForPoint,
    clampRatio,
    clearPaneSession,
    countPanes,
    dropSessionOnPane,
    findPaneById,
    findPaneBySession,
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
let openContextMenuEl = null;
let cleanupContextMenuListeners = null;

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

function closeRowContextMenu() {
    if (cleanupContextMenuListeners) {
        cleanupContextMenuListeners();
        cleanupContextMenuListeners = null;
    }
    if (openContextMenuEl) {
        openContextMenuEl.remove();
        openContextMenuEl = null;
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

function isLiveSession(session) {
    return session.state !== 'ended' || Boolean(session.failedResume);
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
            if (s.state === 'waiting' || s.state === 'stopped-limit' || s.failedResume) needs.push(s);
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
    closeRowContextMenu();
    const prevDrawerList = container.querySelector('.ag-drawer-list');
    if (prevDrawerList) savedDrawerScrollTop = prevDrawerList.scrollTop;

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
    const list = filteredLiveSessions(state);
    const groups = buildDrawerGroups(state, list);

    container.innerHTML = `
        <div class="ag-sessions-workspace ${drawerOpen ? 'drawer-open' : 'drawer-closed'}" style="--ag-drawer-w: ${drawerWidth}px">
            <div class="ag-drawer-wrap">
                ${renderDrawer(state, groups, tiledIds, poppedIds)}
                <div class="ag-drawer-resizer" id="ag-drawer-resizer" role="separator" aria-orientation="vertical" aria-label="Resize sessions drawer" title="Drag to resize · Double-click to reset"></div>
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
            <button type="button" data-value="all">All CLIs</button>
            <button type="button" data-value="claude">Claude Code</button>
            <button type="button" data-value="agy">agy</button>
        </hk-menu>

        <hk-popover id="drawer-view-popover" class="hk-popover ag-view-popover" label="Customize view">
            ${renderCustomizeViewPopover(state)}
        </hk-popover>
    `;

    const nextDrawerList = container.querySelector('.ag-drawer-list');
    if (nextDrawerList) nextDrawerList.scrollTop = savedDrawerScrollTop;

    wireDrawerEvents(container, store, actions, groups);
    wireDrawerResizer(container, store);
    wireCanvasDropLayer(container, store, actions);

    const canvasEl = container.querySelector('#ag-canvas');
    renderWorkspaceCanvas(canvasEl, store, actions, slotCount);

    if (pendingFocusSelector) {
        const sel = pendingFocusSelector;
        pendingFocusSelector = null;
        requestAnimationFrame(() => container.querySelector(sel)?.focus());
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

            <div class="ag-drawer-list hk-scroll">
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
        ? `draggable="true" data-drag-group-kind="${esc(group.kind)}" data-drag-group-id="${esc(group.kind === 'section' ? group.sectionId : group.projectKey)}"`
        : '';
    const headerFocusAttr = group.kind === 'section'
        ? `data-section-header="${esc(group.sectionId)}"`
        : group.kind === 'project'
            ? `data-project-header="${esc(group.projectKey)}"`
            : `data-status-header="${esc(group.key)}"`;

    return `
        <div class="ag-drawer-group" data-drawer-group="${esc(group.key)}" data-group-kind="${esc(group.kind)}">
            <div class="ag-drawer-group-bar ${group.warn ? 'warn' : ''}" data-group-drop-head="${esc(group.key)}" ${dragAttrs}>
                <button type="button" class="ag-drawer-group-toggle ${group.warn ? 'warn' : ''}" data-toggle-group="${esc(group.key)}" ${headerFocusAttr} aria-expanded="${!group.collapsed}" title="${group.draggableGroup ? 'Click to collapse · Drag or Shift+↑/↓ to reorder' : 'Click to collapse or expand'}">
                    ${group.draggableGroup ? `<span class="ag-group-grip" aria-hidden="true">${iconSvg('move-handle')}</span>` : ''}
                    <span class="ag-group-chev">${iconSvg(group.collapsed ? 'opens-screen' : 'opens-here')}</span>
                    ${group.kind === 'pinned' ? `<span class="ag-group-pin" aria-hidden="true">${pinSvg()}</span>` : ''}
                    <span class="ag-group-name">${esc(group.label)}</span>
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
            draggable="true"
            data-drag-session="${esc(session.id)}"
            data-open-session="${esc(session.id)}"
            data-row-group="${esc(groupKey)}"
            role="button"
            tabindex="0"
            title="${esc(session.title)} — click to show/hide, drag to tile or reorder, right-click for actions"
        >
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
            <div class="hk-segmented ag-seg-full" role="radiogroup" aria-label="Group sessions by">
                <button type="button" role="radio" aria-checked="${grouping === 'status'}" data-set-grouping="status">By status</button>
                <button type="button" role="radio" aria-checked="${grouping === 'project'}" data-set-grouping="project">By project</button>
            </div>
        </div>

        <div class="ag-pop-section">
            <div class="ag-pop-label">List density</div>
            <div class="hk-segmented ag-seg-full" role="radiogroup" aria-label="List density">
                <button type="button" role="radio" aria-checked="${density === 'comfortable'}" data-set-density="comfortable">Comfortable</button>
                <button type="button" role="radio" aria-checked="${density === 'compact'}" data-set-density="compact">Compact</button>
            </div>
        </div>

        <div class="ag-pop-section">
            <div class="ag-pop-label">Reading width</div>
            <div class="hk-segmented ag-seg-full" role="radiogroup" aria-label="Reading width">
                <button type="button" role="radio" aria-checked="${width === 'focused'}" data-set-reading-width="focused">Focused</button>
                <button type="button" role="radio" aria-checked="${width === 'wide'}" data-set-reading-width="wide">Wide</button>
            </div>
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
            <button type="button" class="ag-pop-menu-item" data-view-act="new-section">
                ${iconSvg('add')}
                <span>New custom section…</span>
            </button>
            <button type="button" class="ag-pop-menu-item" data-view-act="shortcuts">
                ${iconSvg('info')}
                <span>Keyboard shortcuts</span>
                <kbd class="ag-kbd ag-push-end">?</kbd>
            </button>
        </div>
    `;
}

function wireDrawerEvents(container, store, actions, groups) {
    const viewPop = container.querySelector('#drawer-view-popover');

    container.querySelector('#btn-new-session')?.addEventListener('click', () => actions.openNewSessionStub());

    container.querySelector('#drawer-cli-menu')?.addEventListener('change', e => {
        store.update(s => { s.ui.sessionCliFilter = e.detail.value; });
    });

    // Customize view popover controls
    for (const btn of container.querySelectorAll('[data-set-grouping]')) {
        btn.addEventListener('click', () => {
            const val = btn.dataset.setGrouping;
            store.update(s => { s.ui.drawerGrouping = val; });
        });
    }
    for (const btn of container.querySelectorAll('[data-set-density]')) {
        btn.addEventListener('click', () => {
            const val = btn.dataset.setDensity;
            store.update(s => { s.ui.drawerDensity = val; });
        });
    }
    for (const btn of container.querySelectorAll('[data-set-reading-width]')) {
        btn.addEventListener('click', () => {
            const val = btn.dataset.setReadingWidth;
            store.update(s => { s.ui.readingWidth = val; });
        });
    }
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

        btn.addEventListener('keydown', e => {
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

    // Group header drag (reorder custom sections & project groups) + session drop onto group header
    for (const bar of container.querySelectorAll('[data-group-drop-head]')) {
        const groupKey = bar.dataset.groupDropHead;
        const dragKind = bar.dataset.dragGroupKind;
        const dragId = bar.dataset.dragGroupId;

        if (dragKind && dragId) {
            bar.addEventListener('dragstart', e => {
                startGroupDrag(dragKind, dragId);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', `${dragKind}:${dragId}`);
                bar.classList.add('is-dragging');
            });
            bar.addEventListener('dragend', () => {
                bar.classList.remove('is-dragging');
                endDrag(container);
            });
        }

        bar.addEventListener('dragover', e => {
            if (!activeDrag) return;
            if (activeDrag.kind === 'session') {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                clearDrawerDropMarks(container);
                bar.classList.add('is-drop-into');
                return;
            }
            if (activeDrag.kind === dragKind && activeDrag.id !== dragId) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                clearDrawerDropMarks(container);
                const rect = bar.getBoundingClientRect();
                const after = e.clientY > rect.top + rect.height / 2;
                bar.classList.add(after ? 'drop-after' : 'drop-before');
            }
        });

        bar.addEventListener('dragleave', e => {
            if (e.relatedTarget && bar.contains(e.relatedTarget)) return;
            bar.classList.remove('is-drop-into', 'drop-before', 'drop-after');
        });

        bar.addEventListener('drop', e => {
            if (!activeDrag) return;
            if (activeDrag.kind === 'session') {
                e.preventDefault();
                const sid = activeDrag.sessionId;
                endDrag(container);
                moveSessionToGroup(store, groups, sid, groupKey, null, false);
                return;
            }
            if (activeDrag.kind === dragKind && activeDrag.id !== dragId) {
                e.preventDefault();
                const rect = bar.getBoundingClientRect();
                const after = e.clientY > rect.top + rect.height / 2;
                const fromId = activeDrag.id;
                endDrag(container);
                if (dragKind === 'section') {
                    const next = reorderIdList(sectionOrderIds(), fromId, dragId, after);
                    store.update(s => {
                        const byId = new Map(s.ui.customSections.map(x => [x.id, x]));
                        s.ui.customSections = next.map(id => byId.get(id)).filter(Boolean);
                    });
                } else if (dragKind === 'project') {
                    const next = reorderIdList(projectOrderKeys(), fromId, dragId, after);
                    store.update(s => { s.ui.projectGroupOrder = next; });
                }
            }
        });
    }

    // Empty custom-section drop box
    for (const emptyDrop of container.querySelectorAll('[data-group-empty-drop]')) {
        const groupKey = emptyDrop.dataset.groupEmptyDrop;
        emptyDrop.addEventListener('dragover', e => {
            if (activeDrag?.kind !== 'session') return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            clearDrawerDropMarks(container);
            emptyDrop.classList.add('is-drop-into');
        });
        emptyDrop.addEventListener('dragleave', () => emptyDrop.classList.remove('is-drop-into'));
        emptyDrop.addEventListener('drop', e => {
            if (activeDrag?.kind !== 'session') return;
            e.preventDefault();
            const sid = activeDrag.sessionId;
            endDrag(container);
            moveSessionToGroup(store, groups, sid, groupKey, null, false);
        });
    }

    // Row actions, click, keyboard Shift+Arrow reorder, drag-reorder, and right-click menu
    for (const btn of container.querySelectorAll('[data-pop-row]')) {
        btn.addEventListener('click', e => {
            e.stopPropagation();
            actions.popOutSession(btn.dataset.popRow);
        });
    }

    for (const btn of container.querySelectorAll('[data-row-menu]')) {
        btn.addEventListener('click', e => {
            e.stopPropagation();
            const rect = btn.getBoundingClientRect();
            openRowContextMenu(btn.dataset.rowMenu, rect.right, rect.bottom + 4, container, store, actions);
        });
    }

    const groupSessionsByKey = new Map(groups.map(g => [g.key, g.sessions.map(s => s.id)]));

    for (const row of container.querySelectorAll('[data-open-session]')) {
        const sid = row.dataset.openSession;
        const groupKey = row.dataset.rowGroup;

        row.addEventListener('click', e => {
            if (e.target.closest('input, button')) return;
            actions.clickSession(sid);
        });

        row.addEventListener('contextmenu', e => {
            e.preventDefault();
            openRowContextMenu(sid, e.clientX, e.clientY, container, store, actions);
        });

        row.addEventListener('keydown', e => {
            if (e.target.closest('input')) return;
            if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                const ids = groupSessionsByKey.get(groupKey) ?? [];
                const next = shiftIdInList(ids, sid, e.key === 'ArrowUp' ? -1 : 1);
                if (!next) return;
                e.preventDefault();
                pendingFocusSelector = `.ag-drawer-row[data-open-session="${CSS.escape(sid)}"]`;
                store.update(s => {
                    if (!s.ui.sessionOrderByGroup) s.ui.sessionOrderByGroup = {};
                    s.ui.sessionOrderByGroup[groupKey] = next;
                });
                return;
            }
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                actions.clickSession(sid);
            }
        });

        row.addEventListener('dragstart', e => {
            if (e.target.closest('input')) { e.preventDefault(); return; }
            startSessionDrag(store.get(), sid, null, groupKey);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', sid);
            row.classList.add('is-dragging');
        });

        row.addEventListener('dragend', () => {
            row.classList.remove('is-dragging');
            endDrag(container);
        });

        row.addEventListener('dragover', e => {
            if (activeDrag?.kind !== 'session' || activeDrag.sessionId === sid) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            clearDrawerDropMarks(container);
            const rect = row.getBoundingClientRect();
            const after = e.clientY > rect.top + rect.height / 2;
            row.classList.add(after ? 'drop-after' : 'drop-before');
        });

        row.addEventListener('dragleave', e => {
            if (e.relatedTarget && row.contains(e.relatedTarget)) return;
            row.classList.remove('drop-before', 'drop-after');
        });

        row.addEventListener('drop', e => {
            if (activeDrag?.kind !== 'session' || activeDrag.sessionId === sid) return;
            e.preventDefault();
            const rect = row.getBoundingClientRect();
            const after = e.clientY > rect.top + rect.height / 2;
            const draggedId = activeDrag.sessionId;
            endDrag(container);
            moveSessionToGroup(store, groups, draggedId, groupKey, sid, after);
        });
    }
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
    input.select();

    let finished = false;
    const finish = save => {
        if (finished) return;
        finished = true;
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
        if (e.key === 'Enter') { e.preventDefault(); finish(true); }
        else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
}

function openRowContextMenu(sessionId, clientX, clientY, container, store, actions) {
    closeRowContextMenu();
    const state = store.get();
    const session = state.sessions.find(s => s.id === sessionId);
    if (!session) return;

    const cli = state.clis[session.cli];
    const isTiled = tiledSessionIds(state.ui.layout).has(sessionId);
    const isPopped = state.ui.poppedOutIds.includes(sessionId);
    const sections = Array.isArray(state.ui.customSections) ? state.ui.customSections : [];

    const menu = document.createElement('div');
    menu.className = 'ag-context-menu';
    menu.id = 'ag-drawer-context-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', `Actions for ${session.title}`);

    menu.innerHTML = `
        <button type="button" class="ag-pop-menu-item" role="menuitem" data-ctx="toggle-open">
            ${iconSvg(isTiled ? 'close' : 'opens-screen')}
            <span>${isPopped ? 'Focus pop-out window' : isTiled ? 'Hide from workspace' : 'Open in workspace'}</span>
        </button>
        <button type="button" class="ag-pop-menu-item" role="menuitem" data-ctx="rename">
            ${iconSvg('edit')}
            <span>Rename</span>
            <kbd class="ag-kbd ag-push-end">R</kbd>
        </button>
        <button type="button" class="ag-pop-menu-item" role="menuitem" data-ctx="pin">
            ${pinSvg()}
            <span>${session.pinned ? 'Unpin' : 'Pin to top'}</span>
            <kbd class="ag-kbd ag-push-end">P</kbd>
        </button>
        <button type="button" class="ag-pop-menu-item" role="menuitem" data-ctx="unread">
            ${iconSvg('messages')}
            <span>${session.unread ? 'Mark as read' : 'Mark as unread'}</span>
            <kbd class="ag-kbd ag-push-end">U</kbd>
        </button>

        <hr class="ag-pop-sep">

        <div class="ag-ctx-menu-section">
            <div class="ag-pop-label">Move to section</div>
            <div class="ag-section-chips">
                <button type="button" class="ag-section-chip ${!session.sectionId ? 'is-active' : ''}" data-ctx-section="">None</button>
                ${sections.map(sec => `
                    <button type="button" class="ag-section-chip ${session.sectionId === sec.id ? 'is-active' : ''}" data-ctx-section="${esc(sec.id)}">${esc(sec.name)}</button>
                `).join('')}
                <button type="button" class="ag-section-chip ag-section-new" data-ctx="new-section">+ New…</button>
            </div>
        </div>

        <hr class="ag-pop-sep">

        <button type="button" class="ag-pop-menu-item" role="menuitem" data-ctx="popout">
            ${iconSvg(isPopped ? 'back' : 'leaves-app')}
            <span>${isPopped ? 'Dock back into workspace' : 'Pop out into own window'}</span>
        </button>
        ${cli?.supportsFork ? `
            <button type="button" class="ag-pop-menu-item" role="menuitem" data-ctx="fork">
                ${branchSvg()}
                <span>Fork as copy</span>
            </button>
        ` : ''}

        <hr class="ag-pop-sep">

        <button type="button" class="ag-pop-menu-item danger" role="menuitem" data-ctx="end">
            ${iconSvg('close')}
            <span>End session</span>
        </button>
    `;

    document.body.append(menu);
    openContextMenuEl = menu;

    // Position and clamp inside viewport
    const mw = menu.offsetWidth;
    const mh = menu.offsetHeight;
    const left = Math.max(8, Math.min(clientX, window.innerWidth - mw - 8));
    const top = Math.max(8, Math.min(clientY, window.innerHeight - mh - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;

    menu.addEventListener('click', e => {
        const secChip = e.target.closest('[data-ctx-section]');
        if (secChip) {
            closeRowContextMenu();
            actions.moveSessionToSection(sessionId, secChip.dataset.ctxSection || null);
            return;
        }
        const item = e.target.closest('[data-ctx]');
        if (!item) return;
        const act = item.dataset.ctx;
        closeRowContextMenu();
        if (act === 'toggle-open') actions.clickSession(sessionId);
        else if (act === 'rename') startDrawerInlineRename(container, sessionId, store, actions);
        else if (act === 'pin') actions.togglePinSession(sessionId);
        else if (act === 'unread') actions.toggleUnreadSession(sessionId);
        else if (act === 'new-section') actions.promptNewSection(sessionId);
        else if (act === 'popout') {
            if (isPopped) actions.dockBackSession(sessionId);
            else actions.popOutSession(sessionId);
        } else if (act === 'fork') actions.forkSession(sessionId);
        else if (act === 'end') actions.endSession(sessionId);
    });

    const onDown = e => {
        if (!menu.contains(e.target)) closeRowContextMenu();
    };
    const onKey = e => {
        if (e.key === 'Escape') { e.preventDefault(); closeRowContextMenu(); }
    };
    const onResizeOrScroll = () => closeRowContextMenu();

    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResizeOrScroll);
    cleanupContextMenuListeners = () => {
        window.removeEventListener('pointerdown', onDown, true);
        window.removeEventListener('keydown', onKey, true);
        window.removeEventListener('resize', onResizeOrScroll);
    };
}

function wireDrawerResizer(container, store) {
    const ws = container.querySelector('.ag-sessions-workspace');
    const handle = container.querySelector('#ag-drawer-resizer');
    if (!ws || !handle) return;

    handle.addEventListener('dblclick', () => {
        ws.style.setProperty('--ag-drawer-w', `${DRAWER_DEFAULT_W}px`);
        store.update(s => { s.ui.drawerWidth = DRAWER_DEFAULT_W; });
    });

    handle.addEventListener('pointerdown', e => {
        e.preventDefault();
        handle.setPointerCapture(e.pointerId);
        handle.classList.add('is-dragging');
        ws.classList.add('is-resizing-drawer');
        const wsLeft = ws.getBoundingClientRect().left;
        let latest = clampDrawerWidth(store.get().ui.drawerWidth);

        const onMove = ev => {
            latest = clampDrawerWidth(ev.clientX - wsLeft);
            ws.style.setProperty('--ag-drawer-w', `${latest}px`);
        };
        const onUp = () => {
            handle.classList.remove('is-dragging');
            ws.classList.remove('is-resizing-drawer');
            handle.removeEventListener('pointermove', onMove);
            handle.removeEventListener('pointerup', onUp);
            handle.removeEventListener('pointercancel', onUp);
            store.update(s => { s.ui.drawerWidth = latest; });
        };

        handle.addEventListener('pointermove', onMove);
        handle.addEventListener('pointerup', onUp);
        handle.addEventListener('pointercancel', onUp);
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
        if (!sid) return;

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
    const dom = buildNodeElement(rootNode, store, actions, {
        slotCount,
        isMaximized: Boolean(maxPane),
    });
    canvasEl.appendChild(dom);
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
    divider.setAttribute('role', 'separator');
    divider.setAttribute('aria-orientation', node.dir === 'row' ? 'vertical' : 'horizontal');
    divider.title = 'Drag to resize · Double-click to equalize';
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
    divider.addEventListener('dblclick', () => {
        store.update(s => { s.ui.layout = setSplitRatio(s.ui.layout, node.id, 0.5); });
    });

    divider.addEventListener('pointerdown', e => {
        e.preventDefault();
        divider.setPointerCapture(e.pointerId);
        divider.classList.add('is-dragging');
        const rect = splitEl.getBoundingClientRect();
        let latestRatio = node.ratio;

        const onMove = ev => {
            const raw = node.dir === 'row'
                ? (ev.clientX - rect.left) / Math.max(1, rect.width)
                : (ev.clientY - rect.top) / Math.max(1, rect.height);
            latestRatio = clampRatio(raw);
            applySplitGrid(splitEl, node.dir, latestRatio);
        };
        const onUp = () => {
            divider.classList.remove('is-dragging');
            divider.removeEventListener('pointermove', onMove);
            divider.removeEventListener('pointerup', onUp);
            divider.removeEventListener('pointercancel', onUp);
            store.update(s => { s.ui.layout = setSplitRatio(s.ui.layout, node.id, latestRatio); });
        };

        divider.addEventListener('pointermove', onMove);
        divider.addEventListener('pointerup', onUp);
        divider.addEventListener('pointercancel', onUp);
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
    }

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
        if (activeDrag && activeDrag.kind !== 'session') return;
        if (activeDrag?.canvasMode) return;
        if (!activeDrag && !e.dataTransfer.types.includes('text/plain')) return;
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
        if (!sid || wasSelfCenter) return;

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
