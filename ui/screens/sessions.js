// Screen 1: Sessions workspace — smooth-sliding collapsible sessions drawer + strict 2x2 (/4)
// snapped tiling canvas (empty slots that keep sibling panes steady on close, two prototype drop
// preview variants: clean 2x2 hairline blueprint & Windows 11-style top-center Snap Layout bar,
// three prototype sidebar toggle placements, clamped dividers, optional focus, and pop-outs).

import { iconSvg } from '../house-kit/icons.js';
import { say } from '../house-kit/layers.js';
import { collectNeedsAttention, esc, fmtRemaining, stateTone } from '../format.js';
import { sidebarToggleIcon } from '../shell.js';
import { renderSessionView } from '../session-view.js';
import {
    allowedSplitZones,
    canvasZoneForPoint,
    clampRatio,
    clearPaneSession,
    countOccupiedPanes,
    countPanes,
    dropSessionOnPane,
    findPaneById,
    findPaneBySession,
    listOccupiedPanes,
    placeSessionInCanvasZone,
    placeSessionInSnapTemplate,
    pruneIfAllEmpty,
    removePane,
    setSplitRatio,
    snapZoneForPoint,
    tiledSessionIds,
} from '../workspace.js';

let activeDrag = null; // { sessionId, fromPaneId, canvasMode }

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

const SNAP_TEMPLATES = [
    {
        id: 'full',
        label: 'Full screen',
        slots: [{ key: 'full', area: '1 / 1 / 3 / 3', label: 'Full screen' }],
    },
    {
        id: 'cols-2',
        label: 'Left & right halves',
        slots: [
            { key: 'left', area: '1 / 1 / 3 / 2', label: 'Left half' },
            { key: 'right', area: '1 / 2 / 3 / 3', label: 'Right half' },
        ],
    },
    {
        id: 'rows-2',
        label: 'Top & bottom halves',
        slots: [
            { key: 'top', area: '1 / 1 / 2 / 3', label: 'Top half' },
            { key: 'bottom', area: '2 / 1 / 3 / 3', label: 'Bottom half' },
        ],
    },
    {
        id: 'left-two-right',
        label: 'Left half & two right corners',
        slots: [
            { key: 'left', area: '1 / 1 / 3 / 2', label: 'Left half' },
            { key: 'top-right', area: '1 / 2 / 2 / 3', label: 'Top-right' },
            { key: 'bottom-right', area: '2 / 2 / 3 / 3', label: 'Bottom-right' },
        ],
    },
    {
        id: 'grid-2x2',
        label: 'Four corners (2×2)',
        slots: [
            { key: 'top-left', area: '1 / 1 / 2 / 2', label: 'Top-left' },
            { key: 'top-right', area: '1 / 2 / 2 / 3', label: 'Top-right' },
            { key: 'bottom-left', area: '2 / 1 / 3 / 2', label: 'Bottom-left' },
            { key: 'bottom-right', area: '2 / 2 / 3 / 3', label: 'Bottom-right' },
        ],
    },
];

function findTopLeftPaneId(node) {
    let cur = node;
    while (cur && cur.type === 'split') cur = cur.a;
    return cur?.id ?? null;
}

function startSessionDrag(state, sessionId, fromPaneId) {
    const occupied = listOccupiedPanes(state.ui.layout);
    const draggingSole = occupied.length === 1 && occupied[0].sessionId === sessionId;
    const canvasMode = !state.ui.layout || draggingSole;
    activeDrag = { sessionId, fromPaneId, canvasMode };
    document.body.classList.add('ag-dragging-session');
    document.body.classList.toggle('ag-dragging-canvas-mode', canvasMode);
}

function endSessionDrag(root = document) {
    activeDrag = null;
    document.body.classList.remove('ag-dragging-session', 'ag-dragging-canvas-mode');
    clearDropHighlights(root);
}

window.addEventListener('dragend', () => endSessionDrag(document));

export function renderSessionsScreen(container, store, actions) {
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
    const toggleVariant = state.ui.toggleVariant || 'after-nav';
    const dropVariant = state.ui.dropVariant || 'grid-2x2';
    const tiledIds = tiledSessionIds(state.ui.layout);
    const poppedIds = new Set(state.ui.poppedOutIds);
    const occupiedCount = countOccupiedPanes(state.ui.layout);
    const slotCount = countPanes(state.ui.layout);
    const needsCount = collectNeedsAttention(state).length;
    const toggleLabel = drawerOpen ? 'Hide sessions list (Ctrl+B)' : 'Show sessions list (Ctrl+B)';

    const cornerToggleHtml = toggleVariant === 'pane-corner' ? `
        <button
            type="button"
            class="hk-icon-button small ag-corner-toggle"
            data-ws-drawer-toggle
            aria-label="${esc(toggleLabel)}"
            aria-pressed="${drawerOpen}"
            title="${esc(toggleLabel)}"
        >
            ${sidebarToggleIcon()}
            <span class="ag-toggle-dot ${!drawerOpen && needsCount > 0 ? 'is-shown' : ''}" aria-hidden="true"></span>
        </button>
    ` : '';

    const edgeTabHtml = toggleVariant === 'edge-tab' ? `
        <button
            type="button"
            class="ag-edge-tab"
            data-ws-drawer-toggle
            aria-label="Show sessions list (Ctrl+B)"
            aria-pressed="${drawerOpen}"
            title="Show sessions list (Ctrl+B)"
        >
            ${iconSvg('opens-screen')}
            <span class="ag-toggle-dot ${!drawerOpen && needsCount > 0 ? 'is-shown' : ''}" aria-hidden="true"></span>
        </button>
    ` : '';

    const snapBarHtml = dropVariant === 'snap-bar' ? `
        <div class="ag-snap-bar-host" id="ag-snap-bar-host" aria-hidden="true">
            <div class="ag-snap-bar" role="group" aria-label="Snap layouts">
                ${SNAP_TEMPLATES.map(tpl => `
                    <div class="ag-snap-tpl" title="${esc(tpl.label)}">
                        ${tpl.slots.map(sl => `
                            <div
                                class="ag-snap-tpl-slot"
                                style="grid-area: ${sl.area}"
                                data-snap-template="${tpl.id}"
                                data-snap-slot="${sl.key}"
                                data-snap-label="${esc(sl.label)}"
                                title="${esc(sl.label)}"
                            ></div>
                        `).join('')}
                    </div>
                `).join('')}
            </div>
        </div>
    ` : '';

    const canvasDropLayerHtml = dropVariant === 'grid-2x2' ? `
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
    ` : `
        <div class="ag-canvas-drop-layer is-snap-bar-mode" id="ag-canvas-drop-layer" aria-hidden="true">
            <div class="ag-canvas-footprint" id="ag-canvas-footprint">
                <span class="ag-snap-label" id="ag-canvas-footprint-label"></span>
            </div>
        </div>
        <div class="ag-snap-bar-preview-layer" id="ag-snap-bar-preview-layer" aria-hidden="true">
            <div class="ag-canvas-footprint" id="ag-snap-bar-footprint">
                <span class="ag-snap-label" id="ag-snap-bar-footprint-label"></span>
            </div>
        </div>
    `;

    container.innerHTML = `
        <div
            class="ag-sessions-workspace ${drawerOpen ? 'drawer-open' : 'drawer-closed'}"
            data-panes="${occupiedCount > 1 ? 'multi' : 'single'}"
            data-toggle-variant="${esc(toggleVariant)}"
            data-drop-variant="${esc(dropVariant)}"
        >
            ${cornerToggleHtml}
            <div class="ag-drawer-wrap">
                ${renderDrawer(state, tiledIds, poppedIds, toggleVariant)}
            </div>

            <section class="ag-canvas-wrap" aria-label="Session workspace">
                ${edgeTabHtml}
                <div class="ag-canvas" id="ag-canvas"></div>
                ${canvasDropLayerHtml}
                ${snapBarHtml}
            </section>
        </div>

        <hk-menu id="drawer-cli-menu" class="hk-menu" label="Filter by CLI" value="${esc(state.ui.sessionCliFilter)}">
            <button type="button" data-value="all">All CLIs</button>
            <button type="button" data-value="claude">Claude Code</button>
            <button type="button" data-value="agy">agy</button>
        </hk-menu>
    `;

    for (const btn of container.querySelectorAll('[data-ws-drawer-toggle]')) {
        btn.addEventListener('click', () => actions.toggleDrawer());
    }

    wireDrawerEvents(container, store, actions);
    wireCanvasDropLayer(container, store, actions, dropVariant);
    if (dropVariant === 'snap-bar') {
        wireSnapBar(container, store, actions);
    }

    const canvasEl = container.querySelector('#ag-canvas');
    renderWorkspaceCanvas(canvasEl, store, actions, slotCount);
}

function filteredSessions(state) {
    const q = state.ui.sessionSearch.trim().toLowerCase();
    const cli = state.ui.sessionCliFilter;
    return state.sessions.filter(s => {
        if (cli !== 'all' && s.cli !== cli) return false;
        if (q) {
            const hay = `${s.title} ${s.repoLabel} ${s.folder} ${s.branch} ${s.model}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });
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

function renderDrawer(state, tiledIds, poppedIds, toggleVariant) {
    const accountsById = new Map(state.accounts.map(a => [a.id, a]));
    const activeCountdowns = new Map(state.countdowns.filter(c => c.active).map(c => [c.id, c]));
    const now = Date.now();
    const list = filteredSessions(state);

    const needs = [];
    const active = [];
    const ended = [];
    for (const s of list) {
        if (s.state === 'waiting' || s.state === 'stopped-limit' || s.failedResume) needs.push(s);
        else if (s.state === 'ended') ended.push(s);
        else active.push(s);
    }

    const cliFiltered = state.ui.sessionCliFilter !== 'all';

    return `
        <aside class="ag-drawer" aria-label="Sessions list">
            <div class="ag-drawer-head">
                <span class="ag-drawer-title">Sessions</span>
                <span class="hk-list-count">${state.sessions.length}</span>
                <div class="ag-drawer-head-actions">
                    <button type="button" class="hk-icon-button small ${cliFiltered ? 'ag-icon-lit' : ''}" data-menu="drawer-cli-menu" title="Filter by CLI" aria-label="Filter by CLI">
                        ${iconSvg('filter')}
                    </button>
                    <button type="button" class="hk-icon-button small" id="btn-new-session" title="New session" aria-label="New session">
                        ${iconSvg('add')}
                    </button>
                    ${toggleVariant === 'edge-tab' ? `
                        <button type="button" class="hk-icon-button small" data-ws-drawer-toggle title="Hide sessions list (Ctrl+B)" aria-label="Hide sessions list (Ctrl+B)" aria-pressed="true">
                            ${sidebarToggleIcon()}
                        </button>
                    ` : ''}
                </div>
            </div>

            <div class="ag-drawer-search">
                <div class="hk-search small">
                    ${iconSvg('search')}
                    <input type="search" id="session-search" placeholder="Filter sessions…" value="${esc(state.ui.sessionSearch)}">
                    <button type="button" class="hk-search-clear" id="session-search-clear" aria-label="Clear search">${iconSvg('close')}</button>
                </div>
            </div>

            <div class="ag-drawer-list hk-scroll">
                ${needs.length ? `
                    <div class="ag-drawer-group">
                        <div class="ag-drawer-group-head warn">Needs you <span class="hk-figures">${needs.length}</span></div>
                        ${needs.map(s => renderDrawerRow(s, state, accountsById, activeCountdowns, tiledIds, poppedIds, now)).join('')}
                    </div>
                ` : ''}

                ${active.length ? `
                    <div class="ag-drawer-group">
                        <div class="ag-drawer-group-head">Running <span class="hk-figures">${active.length}</span></div>
                        ${active.map(s => renderDrawerRow(s, state, accountsById, activeCountdowns, tiledIds, poppedIds, now)).join('')}
                    </div>
                ` : ''}

                ${ended.length ? `
                    <div class="ag-drawer-group">
                        <button type="button" class="ag-drawer-group-toggle" id="btn-toggle-ended" aria-expanded="${state.ui.endedGroupOpen}">
                            ${iconSvg(state.ui.endedGroupOpen ? 'opens-here' : 'opens-screen')}
                            <span>Ended today</span>
                            <span class="hk-figures">${ended.length}</span>
                        </button>
                        ${state.ui.endedGroupOpen ? ended.map(s => renderDrawerRow(s, state, accountsById, activeCountdowns, tiledIds, poppedIds, now)).join('') : ''}
                    </div>
                ` : ''}

                ${!needs.length && !active.length && !ended.length ? `
                    <div class="hk-empty"><p class="hk-note">No matching sessions.</p></div>
                ` : ''}
            </div>

            <div class="ag-drawer-hint">Drag onto any area, half, or corner</div>
        </aside>
    `;
}

function renderDrawerRow(session, state, accountsById, activeCountdowns, tiledIds, poppedIds, now) {
    const acc = accountsById.get(session.accountId);
    const cli = state.clis[session.cli];
    const tone = stateTone(session);
    const isTiled = tiledIds.has(session.id);
    const isPopped = poppedIds.has(session.id);
    const activePane = state.ui.activePaneId ? findPaneById(state.ui.layout, state.ui.activePaneId) : null;
    const isFocused = activePane?.sessionId === session.id;
    const tag = shortAttentionTag(session, activeCountdowns, now);

    return `
        <div
            class="ag-drawer-row ${isTiled ? 'is-tiled' : ''} ${isFocused ? 'is-focused' : ''}"
            draggable="true"
            data-drag-session="${esc(session.id)}"
            data-open-session="${esc(session.id)}"
            role="button"
            tabindex="0"
            title="${esc(session.title)} — click to open/focus or drag onto the canvas"
        >
            <div class="ag-drawer-row-top">
                <span class="ag-state-dot tone-${tone}" aria-hidden="true"></span>
                <span class="ag-drawer-row-title">${esc(session.title)}</span>
                ${tag ? `<span class="ag-drawer-tag warn hk-figures" data-live-row-badge="${esc(session.id)}">${esc(tag)}</span>` : ''}
                ${isPopped ? `<span class="ag-drawer-popped" title="Open in own window">${iconSvg('leaves-app')}</span>` : ''}
            </div>
            <div class="ag-drawer-row-sub">
                <span>${esc(session.repoLabel)} · ${esc(cli.name)} · ${esc(acc?.name ?? 'Unknown')}</span>
                <button type="button" class="ag-row-pop-btn" data-pop-row="${esc(session.id)}" title="Pop out into own window" aria-label="Pop out ${esc(session.title)}">
                    ${iconSvg('leaves-app')}
                </button>
            </div>
        </div>
    `;
}

function wireDrawerEvents(container, store, actions) {
    const drawer = container.querySelector('.ag-drawer');
    drawer?.addEventListener('click', e => {
        if (e.target.closest('[data-open-session], button, input')) return;
        actions.unfocusPane();
    });

    container.querySelector('#btn-new-session')?.addEventListener('click', () => actions.openNewSessionStub());

    container.querySelector('#btn-toggle-ended')?.addEventListener('click', () => {
        store.update(s => { s.ui.endedGroupOpen = !s.ui.endedGroupOpen; });
    });

    const search = container.querySelector('#session-search');
    search?.addEventListener('input', () => {
        const val = search.value;
        const pos = search.selectionStart;
        store.update(s => { s.ui.sessionSearch = val; });
        const next = document.getElementById('session-search');
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    });
    container.querySelector('#session-search-clear')?.addEventListener('click', () => {
        store.update(s => { s.ui.sessionSearch = ''; });
        document.getElementById('session-search')?.focus();
    });

    container.querySelector('#drawer-cli-menu')?.addEventListener('change', e => {
        store.update(s => { s.ui.sessionCliFilter = e.detail.value; });
    });

    for (const btn of container.querySelectorAll('[data-pop-row]')) {
        btn.addEventListener('click', e => {
            e.stopPropagation();
            actions.popOutSession(btn.dataset.popRow);
        });
    }

    for (const row of container.querySelectorAll('[data-open-session]')) {
        const handleClick = () => actions.clickSession(row.dataset.openSession);
        row.addEventListener('click', handleClick);
        row.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleClick(); }
        });
        row.addEventListener('dragstart', e => {
            const sid = row.dataset.dragSession;
            startSessionDrag(store.get(), sid, null);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', sid);
            row.classList.add('is-dragging');
        });
        row.addEventListener('dragend', () => {
            row.classList.remove('is-dragging');
            endSessionDrag(container);
        });
    }
}

// --- Whole-canvas drop layer (2x2 hairline blueprint OR clean direct drop in Snap bar mode) -----

function wireCanvasDropLayer(container, store, actions, dropVariant) {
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
        if (!activeDrag?.canvasMode) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const zone = dropVariant === 'snap-bar'
            ? 'full'
            : canvasZoneForPoint(layer.getBoundingClientRect(), e.clientX, e.clientY);
        setActiveZone(zone);
    });

    layer.addEventListener('dragleave', e => {
        if (e.relatedTarget && layer.contains(e.relatedTarget)) return;
        setActiveZone(null);
    });

    layer.addEventListener('drop', e => {
        if (!activeDrag?.canvasMode) return;
        e.preventDefault();
        const zone = footprint.dataset.zone || (dropVariant === 'snap-bar'
            ? 'full'
            : canvasZoneForPoint(layer.getBoundingClientRect(), e.clientX, e.clientY));
        const sid = activeDrag.sessionId || e.dataTransfer.getData('text/plain');
        endSessionDrag(container);
        if (!sid) return;

        if (store.get().ui.poppedOutIds.includes(sid)) {
            actions.dockBackSession(sid);
        }
        store.update(s => {
            s.ui.maximizedPaneId = null;
            const res = placeSessionInCanvasZone(sid, zone);
            s.ui.layout = res.layout;
            s.ui.activePaneId = res.activePaneId;
        });
    });
}

// --- Windows 11-style floating top-center Snap Layout bar ---------------------------------------

function wireSnapBar(container, store, actions) {
    const barHost = container.querySelector('#ag-snap-bar-host');
    const previewLayer = container.querySelector('#ag-snap-bar-preview-layer');
    const footprint = container.querySelector('#ag-snap-bar-footprint');
    const labelEl = container.querySelector('#ag-snap-bar-footprint-label');
    if (!barHost || !previewLayer || !footprint) return;

    const clearPreview = () => {
        delete footprint.dataset.zone;
        previewLayer.classList.remove('is-showing');
        for (const sl of barHost.querySelectorAll('.ag-snap-tpl-slot.is-over')) {
            sl.classList.remove('is-over');
        }
    };

    for (const slotEl of barHost.querySelectorAll('.ag-snap-tpl-slot')) {
        slotEl.addEventListener('dragover', e => {
            if (!activeDrag) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'move';
            for (const other of barHost.querySelectorAll('.ag-snap-tpl-slot.is-over')) {
                if (other !== slotEl) other.classList.remove('is-over');
            }
            slotEl.classList.add('is-over');
            const slotKey = slotEl.dataset.snapSlot;
            footprint.dataset.zone = slotKey;
            if (labelEl) labelEl.textContent = slotEl.dataset.snapLabel || CANVAS_ZONE_LABELS[slotKey] || 'Full screen';
            previewLayer.classList.add('is-showing');
        });

        slotEl.addEventListener('drop', e => {
            if (!activeDrag) return;
            e.preventDefault();
            e.stopPropagation();
            const tpl = slotEl.dataset.snapTemplate;
            const slotKey = slotEl.dataset.snapSlot;
            const sid = activeDrag.sessionId || e.dataTransfer.getData('text/plain');
            endSessionDrag(container);
            if (!sid) return;

            if (store.get().ui.poppedOutIds.includes(sid)) {
                actions.dockBackSession(sid);
            }
            store.update(s => {
                s.ui.maximizedPaneId = null;
                const res = placeSessionInSnapTemplate(s.ui.layout, sid, tpl, slotKey);
                s.ui.layout = res.layout;
                s.ui.activePaneId = res.activePaneId;
            });
        });
    }

    barHost.addEventListener('dragleave', e => {
        if (e.relatedTarget && barHost.contains(e.relatedTarget)) return;
        clearPreview();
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
    const topLeftPaneId = findTopLeftPaneId(rootNode);
    const dom = buildNodeElement(rootNode, store, actions, {
        slotCount,
        isMaximized: Boolean(maxPane),
        topLeftPaneId,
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
        actions.unfocusPane();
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
    const isTopLeft = pane.id === ctx.topLeftPaneId;
    wrap.className = `ag-pane ag-empty-slot ${isTopLeft ? 'is-top-left' : ''}`;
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

    wrap.addEventListener('click', e => {
        if (e.target.closest('button')) return;
        actions.unfocusPane();
    });

    wrap.querySelector('.ag-empty-slot-close')?.addEventListener('click', () => {
        store.update(s => {
            s.ui.layout = pruneIfAllEmpty(removePane(s.ui.layout, pane.id));
            if (s.ui.activePaneId === pane.id) s.ui.activePaneId = null;
        });
    });

    wirePaneDropTarget(wrap, pane, store, actions, ctx, true);
    return wrap;
}

function buildPaneElement(pane, store, actions, ctx) {
    const state = store.get();
    const session = state.sessions.find(s => s.id === pane.sessionId) ?? state.sessions[0];
    const isActive = state.ui.activePaneId === pane.id;
    const isTopLeft = pane.id === ctx.topLeftPaneId;
    const allowed = ctx.isMaximized ? [] : allowedSplitZones(state.ui.layout, pane.id);

    const wrap = document.createElement('div');
    wrap.className = `ag-pane ${isActive ? 'is-active' : ''} ${isTopLeft ? 'is-top-left' : ''}`;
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
            isActive,
            canSplitRight: allowed.includes('right'),
            canSplitDown: allowed.includes('bottom'),
            paneCount: ctx.slotCount,
            isMaximized: ctx.isMaximized,
            isPopout: false,
            onFocus: () => {
                if (store.get().ui.activePaneId !== pane.id) {
                    store.update(s => { s.ui.activePaneId = pane.id; });
                }
            },
            onClosePane: () => {
                store.update(s => {
                    s.ui.layout = clearPaneSession(s.ui.layout, pane.id);
                    if (s.ui.maximizedPaneId === pane.id) s.ui.maximizedPaneId = null;
                    s.ui.activePaneId = null;
                });
                say('Pane cleared — session keeps running in the Sessions list');
            },
            onToggleMaximize: () => {
                store.update(s => {
                    s.ui.maximizedPaneId = s.ui.maximizedPaneId === pane.id ? null : pane.id;
                });
            },
            onSplit: dir => {
                const st = store.get();
                const tiled = tiledSessionIds(st.ui.layout);
                const candidate = st.sessions.find(s => !tiled.has(s.id) && !st.ui.poppedOutIds.includes(s.id) && s.state !== 'ended')
                    ?? st.sessions.find(s => !tiled.has(s.id));
                if (!candidate) {
                    say('No other session available to place in a split');
                    return;
                }
                store.update(s => {
                    s.ui.maximizedPaneId = null;
                    const res = dropSessionOnPane(s.ui.layout, pane.id, candidate.id, dir);
                    s.ui.layout = res.layout;
                    s.ui.activePaneId = res.activePaneId;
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
        endSessionDrag(document);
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
        if (activeDrag?.canvasMode) return;
        e.preventDefault();
        const zone = overlay.dataset.zone || 'center';
        const sid = activeDrag?.sessionId || e.dataTransfer.getData('text/plain');
        const wasSelfCenter = activeDrag?.fromPaneId === pane.id && zone === 'center';
        endSessionDrag(document);
        if (!sid || wasSelfCenter) return;

        if (store.get().ui.poppedOutIds.includes(sid)) {
            actions.dockBackSession(sid);
        }

        let capped = false;
        store.update(s => {
            s.ui.maximizedPaneId = null;
            const res = dropSessionOnPane(s.ui.layout, pane.id, sid, zone);
            s.ui.layout = res.layout;
            s.ui.activePaneId = res.activePaneId;
            capped = res.capped;
        });
        if (capped) {
            say('Corners cannot split further (2×2 max) — replaced this area instead');
        }
    });
}

function clearDropHighlights(root) {
    for (const ov of root.querySelectorAll('.ag-snap-overlay[data-zone], .ag-canvas-footprint[data-zone]')) {
        delete ov.dataset.zone;
    }
    for (const el of root.querySelectorAll('.ag-canvas-drop-layer.has-active-zone')) {
        el.classList.remove('has-active-zone');
    }
    for (const el of root.querySelectorAll('.ag-snap-bar-preview-layer.is-showing')) {
        el.classList.remove('is-showing');
    }
    for (const sl of root.querySelectorAll('.ag-snap-tpl-slot.is-over')) {
        sl.classList.remove('is-over');
    }
}
