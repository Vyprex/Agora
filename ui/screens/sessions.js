// Screen 1: Sessions workspace — collapsible compact sessions drawer + snapped tiling canvas
// (drag sessions to Left/Right/Top/Bottom edges to split or Center to swap, resize dividers,
// maximize/restore panes, and pop sessions out into standalone windows).

import { iconSvg } from '../house-kit/icons.js';
import { say } from '../house-kit/layers.js';
import { collectNeedsAttention, esc, fmtRemaining, stateTone } from '../format.js';
import { renderSessionView } from '../session-view.js';
import {
    MAX_PANES,
    clampRatio,
    countPanes,
    dropSessionOnPane,
    findPaneById,
    findPaneBySession,
    focusOrOpenSession,
    listPanes,
    removePane,
    setSplitRatio,
    snapZoneForPoint,
    tiledSessionIds,
} from '../workspace.js';

let activeDrag = null; // { sessionId, fromPaneId }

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
    const needsCount = collectNeedsAttention(state).length;
    const tiledIds = tiledSessionIds(state.ui.layout);
    const poppedIds = new Set(state.ui.poppedOutIds);
    const paneCount = countPanes(state.ui.layout);

    container.innerHTML = `
        <div class="ag-sessions-workspace ${drawerOpen ? 'drawer-open' : 'drawer-closed'}" data-panes="${paneCount > 1 ? 'multi' : 'single'}">
            ${drawerOpen ? renderDrawer(state, tiledIds, poppedIds) : ''}

            <section class="ag-canvas-wrap" aria-label="Session workspace">
                ${!drawerOpen ? `
                    <button type="button" class="ag-drawer-fab" id="btn-open-drawer" title="Show sessions list (Ctrl+B)">
                        ${iconSvg('layers')}
                        <span class="hk-figures">${state.sessions.length}</span>
                        ${needsCount ? `<span class="ag-fab-warn hk-figures">${needsCount}</span>` : ''}
                    </button>
                ` : ''}

                <div class="ag-canvas" id="ag-canvas"></div>
            </section>
        </div>

        <hk-menu id="drawer-cli-menu" class="hk-menu" label="Filter by CLI" value="${esc(state.ui.sessionCliFilter)}">
            <button type="button" data-value="all">All CLIs</button>
            <button type="button" data-value="claude">Claude Code</button>
            <button type="button" data-value="agy">agy</button>
        </hk-menu>
    `;

    wireDrawerEvents(container, store, actions);

    const canvasEl = container.querySelector('#ag-canvas');
    renderWorkspaceCanvas(canvasEl, store, actions, paneCount);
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

function renderDrawer(state, tiledIds, poppedIds) {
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
                    <button type="button" class="hk-icon-button small" id="btn-close-drawer" title="Collapse sessions list (Ctrl+B)" aria-label="Collapse sessions list">
                        ${iconSvg('previous')}
                    </button>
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

            <div class="ag-drawer-hint">Drag a session onto an edge to split</div>
        </aside>
    `;
}

function renderDrawerRow(session, state, accountsById, activeCountdowns, tiledIds, poppedIds, now) {
    const acc = accountsById.get(session.accountId);
    const cli = state.clis[session.cli];
    const tone = stateTone(session);
    const isTiled = tiledIds.has(session.id);
    const isPopped = poppedIds.has(session.id);
    const activePane = findPaneById(state.ui.layout, state.ui.activePaneId);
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
            title="${esc(session.title)} — click to open or drag to split"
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
    container.querySelector('#btn-open-drawer')?.addEventListener('click', () => {
        store.update(s => { s.ui.drawerOpen = true; });
    });
    container.querySelector('#btn-close-drawer')?.addEventListener('click', () => {
        store.update(s => { s.ui.drawerOpen = false; });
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
        const open = () => actions.openSession(row.dataset.openSession);
        row.addEventListener('click', open);
        row.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
        });
        row.addEventListener('dragstart', e => {
            const sid = row.dataset.dragSession;
            activeDrag = { sessionId: sid, fromPaneId: null };
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', sid);
            row.classList.add('is-dragging');
        });
        row.addEventListener('dragend', () => {
            activeDrag = null;
            row.classList.remove('is-dragging');
            clearDropHighlights(container);
        });
    }
}

// --- Tiling canvas rendering & snapped drag/drop + divider resize --------------------------------

function renderWorkspaceCanvas(canvasEl, store, actions, paneCount) {
    const state = store.get();
    const layout = state.ui.layout;
    const maxPane = state.ui.maximizedPaneId ? findPaneById(layout, state.ui.maximizedPaneId) : null;

    if (!layout) {
        const poppedCount = state.ui.poppedOutIds.length;
        canvasEl.innerHTML = `
            <div class="ag-empty-canvas" id="ag-empty-drop">
                <div class="ag-empty-canvas-inner">
                    <p class="ag-empty-canvas-title">${poppedCount ? 'Sessions are open in their own windows' : 'No session open in workspace'}</p>
                    <p class="hk-note">Click a session in the list or drag one here to open it. Running sessions keep going in the background.</p>
                    <div class="ag-empty-canvas-actions">
                        ${!state.ui.drawerOpen ? '<button type="button" class="hk-button" id="btn-empty-show-list">Show sessions list</button>' : ''}
                        <button type="button" class="hk-button primary" id="btn-empty-open-first">Open first active session</button>
                    </div>
                </div>
            </div>
        `;
        canvasEl.querySelector('#btn-empty-show-list')?.addEventListener('click', () => {
            store.update(s => { s.ui.drawerOpen = true; });
        });
        canvasEl.querySelector('#btn-empty-open-first')?.addEventListener('click', () => {
            const first = state.sessions.find(s => s.state !== 'ended' && !state.ui.poppedOutIds.includes(s.id)) ?? state.sessions[0];
            if (first) actions.openSession(first.id);
        });
        const dropZone = canvasEl.querySelector('#ag-empty-drop');
        dropZone?.addEventListener('dragover', e => {
            e.preventDefault();
            dropZone.classList.add('is-over');
        });
        dropZone?.addEventListener('dragleave', () => dropZone.classList.remove('is-over'));
        dropZone?.addEventListener('drop', e => {
            e.preventDefault();
            dropZone.classList.remove('is-over');
            const sid = activeDrag?.sessionId || e.dataTransfer.getData('text/plain');
            if (sid) actions.openSession(sid);
        });
        return;
    }

    canvasEl.innerHTML = '';
    const rootNode = maxPane ? maxPane : layout;
    const dom = buildNodeElement(rootNode, store, actions, {
        paneCount,
        isMaximized: Boolean(maxPane),
    });
    canvasEl.appendChild(dom);
}

function buildNodeElement(node, store, actions, ctx) {
    if (node.type === 'pane') {
        return buildPaneElement(node, store, actions, ctx);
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
    wireSplitter(divider, splitEl, node, store);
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

function wireSplitter(divider, splitEl, node, store) {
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

function buildPaneElement(pane, store, actions, ctx) {
    const state = store.get();
    const session = state.sessions.find(s => s.id === pane.sessionId) ?? state.sessions[0];
    const isActive = state.ui.activePaneId === pane.id;
    const canSplit = ctx.paneCount < MAX_PANES;

    const wrap = document.createElement('div');
    wrap.className = `ag-pane ${isActive ? 'is-active' : ''}`;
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
            canSplit,
            paneCount: ctx.paneCount,
            isMaximized: ctx.isMaximized,
            isPopout: false,
            onFocus: () => {
                if (store.get().ui.activePaneId !== pane.id) {
                    store.update(s => { s.ui.activePaneId = pane.id; });
                }
            },
            onClosePane: () => {
                store.update(s => {
                    s.ui.layout = removePane(s.ui.layout, pane.id);
                    if (s.ui.maximizedPaneId === pane.id) s.ui.maximizedPaneId = null;
                    const remaining = listPanes(s.ui.layout);
                    s.ui.activePaneId = remaining[0]?.id ?? null;
                });
                say('Pane hidden — session keeps running in the Sessions list');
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

    // Wire drag source on the pane's header grip/title bar.
    const dragZone = host.querySelector('[data-drag-pane]');
    dragZone?.addEventListener('dragstart', e => {
        const sid = dragZone.dataset.dragSession;
        activeDrag = { sessionId: sid, fromPaneId: pane.id };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', sid);
        wrap.classList.add('is-dragging');
    });
    dragZone?.addEventListener('dragend', () => {
        activeDrag = null;
        wrap.classList.remove('is-dragging');
        clearDropHighlights(document);
    });

    // Wire snapped drop target zones on the pane.
    const zoneLabels = {
        left: 'Snap left',
        right: 'Snap right',
        top: 'Snap top',
        bottom: 'Snap bottom',
        center: 'Replace pane',
    };

    wrap.addEventListener('dragover', e => {
        if (!activeDrag && !e.dataTransfer.types.includes('text/plain')) return;
        if (activeDrag?.fromPaneId === pane.id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';

        const st = store.get();
        const isAlreadyTiled = activeDrag ? Boolean(findPaneBySession(st.ui.layout, activeDrag.sessionId)) : false;
        const allowSplit = !ctx.isMaximized && (isAlreadyTiled || countPanes(st.ui.layout) < MAX_PANES);
        const zone = snapZoneForPoint(wrap.getBoundingClientRect(), e.clientX, e.clientY, allowSplit);

        overlay.dataset.zone = zone;
        const labelEl = overlay.querySelector('.ag-snap-label');
        if (labelEl) {
            labelEl.textContent = zone === 'center' && isAlreadyTiled ? 'Swap panes' : zoneLabels[zone];
        }
    });

    wrap.addEventListener('dragleave', e => {
        if (e.relatedTarget && wrap.contains(e.relatedTarget)) return;
        delete overlay.dataset.zone;
    });

    wrap.addEventListener('drop', e => {
        e.preventDefault();
        const zone = overlay.dataset.zone || 'center';
        delete overlay.dataset.zone;
        const sid = activeDrag?.sessionId || e.dataTransfer.getData('text/plain');
        activeDrag = null;
        if (!sid) return;

        // If dropped session was popped out, bring it back cleanly.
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
            say(`Up to ${MAX_PANES} panes fit at once — replaced this pane instead`);
        }
    });

    return wrap;
}

function clearDropHighlights(root) {
    for (const ov of root.querySelectorAll('.ag-snap-overlay[data-zone]')) {
        delete ov.dataset.zone;
    }
}
