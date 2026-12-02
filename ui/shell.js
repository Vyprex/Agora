// Narrow-rail desktop shell (INTERFACE.md, On the desktop: 80 px rail, three places at top,
// Bell with count and Settings with amber health mark at foot).

import { iconSvg } from './house-kit/icons.js';
import { close, closeDialog, openDialog, say } from './house-kit/layers.js';
import { collectNeedsAttention, esc, fmtAgo } from './format.js';

export function renderShell(appEl, store, actions, renderMain) {
    const state = store.get();
    const needs = collectNeedsAttention(state);
    const hasHealthWarn = state.ui.protoScenario !== 'empty' && state.healthChecks.some(h => h.status === 'warn');
    const route = state.ui.route;

    appEl.innerHTML = `
        <nav class="hk-rail" aria-label="Main places">
            <div class="hk-rail-places">
                <a class="hk-place" href="#sessions" data-route="sessions" ${route === 'sessions' ? 'aria-current="page"' : ''}>
                    ${iconSvg('messages')}
                    <span>Sessions</span>
                </a>
                <a class="hk-place" href="#accounts" data-route="accounts" ${route === 'accounts' ? 'aria-current="page"' : ''}>
                    ${iconSvg('library')}
                    <span>Accounts</span>
                </a>
                <a class="hk-place" href="#usage" data-route="usage" ${route === 'usage' ? 'aria-current="page"' : ''}>
                    ${iconSvg('content')}
                    <span>Usage</span>
                </a>
            </div>
            <div class="hk-rail-foot">
                <button type="button" class="hk-place ag-rail-badge-host" data-menu="bell-panel" aria-label="Needs you${needs.length ? `, ${needs.length}` : ''}">
                    <span class="ag-icon-wrap">
                        ${iconSvg('needs-you')}
                        <span class="hk-badge hk-on-icon" ${needs.length ? '' : 'hidden'}>${needs.length}</span>
                    </span>
                    <span>Bell</span>
                </button>
                <a class="hk-place ag-rail-badge-host" href="#settings" data-route="settings" ${route === 'settings' ? 'aria-current="page"' : ''}>
                    <span class="ag-icon-wrap">
                        ${iconSvg('settings')}
                        ${hasHealthWarn ? '<span class="ag-health-dot" title="A health check needs attention"></span>' : ''}
                    </span>
                    <span>Settings</span>
                </a>
            </div>
        </nav>

        <main class="ag-main" id="main-screen"></main>

        <hk-popover id="bell-panel" class="hk-popover ag-bell-panel" label="Needs your attention"></hk-popover>

        <dialog class="hk-dialog" id="quit-dialog" aria-labelledby="quit-dialog-title">
            <div class="hk-dialog-body">
                <div class="hk-dialog-head">
                    <h2 class="hk-dialog-title" id="quit-dialog-title">Quit Agora?</h2>
                    <button type="button" class="hk-icon-button small" data-close aria-label="Close">${iconSvg('close')}</button>
                </div>
                <p id="quit-dialog-desc"></p>
                <div class="hk-dialog-actions">
                    <button type="button" class="hk-button" data-close>Cancel</button>
                    <button type="button" class="hk-button danger primary" id="quit-confirm-btn">Quit</button>
                </div>
            </div>
        </dialog>

        <dialog class="hk-dialog" id="next-screen-dialog" aria-labelledby="next-screen-title">
            <div class="hk-dialog-body">
                <div class="hk-dialog-head">
                    <h2 class="hk-dialog-title" id="next-screen-title">Next screen in Part 1</h2>
                    <button type="button" class="hk-icon-button small" data-close aria-label="Close">${iconSvg('close')}</button>
                </div>
                <p id="next-screen-desc"></p>
                <div class="hk-dialog-actions">
                    <button type="button" class="hk-button primary" data-close>Close</button>
                </div>
            </div>
        </dialog>
    `;

    // Wire rail links with normal anchor semantics (middle-click opens a new tab; plain click navigates).
    for (const link of appEl.querySelectorAll('.hk-rail a[data-route]')) {
        link.addEventListener('click', e => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            actions.navigate(link.dataset.route);
        });
    }

    const bellPanel = appEl.querySelector('#bell-panel');
    drawBellPanel(bellPanel, store, actions);

    const quitConfirm = appEl.querySelector('#quit-confirm-btn');
    quitConfirm?.addEventListener('click', () => {
        const dialog = appEl.querySelector('#quit-dialog');
        closeDialog(dialog, 'done');
        say('All managed CLI processes ended cleanly; terminal sessions left running');
    });

    const mainEl = appEl.querySelector('#main-screen');
    renderMain(mainEl);
}

function drawBellPanel(panel, store, actions) {
    const state = store.get();
    const needs = collectNeedsAttention(state);
    const now = Date.now();

    const rowsHtml = needs.length
        ? needs.map(item => `
            <div class="ag-bell-row">
                <div class="ag-bell-row-main">
                    <span class="ag-bell-row-title">${esc(item.title)}</span>
                    <span class="hk-note">${esc(item.detail)} · ${esc(fmtAgo(item.time, now))}</span>
                </div>
                <button type="button" class="hk-button small" data-bell-session="${esc(item.sessionId ?? '')}" data-bell-route="${esc(item.route ?? 'sessions')}">
                    ${esc(item.actionLabel)}
                </button>
            </div>
        `).join('')
        : `<div class="hk-empty"><p class="hk-note">Nothing needs you right now.</p></div>`;

    panel.innerHTML = `
        <div class="ag-bell-head">
            <h2 class="hk-heading">Needs you</h2>
            <span class="hk-list-count">${needs.length}</span>
        </div>
        <div class="ag-bell-list hk-scroll">
            ${rowsHtml}
        </div>
    `;

    panel.onclick = e => {
        const btn = e.target.closest('button[data-bell-route]');
        if (!btn) return;
        close(panel, 'pick');
        if (btn.dataset.bellSession) actions.openSession(btn.dataset.bellSession);
        else actions.navigate(btn.dataset.bellRoute);
    };
}

export function openQuitDialog(appEl, store) {
    const state = store.get();
    const running = state.ui.protoScenario === 'empty'
        ? 0
        : state.sessions.filter(s => ['starting', 'working', 'waiting', 'idle', 'stopped-limit'].includes(s.state)).length;
    const inTerm = state.ui.protoScenario === 'empty'
        ? 0
        : state.sessions.filter(s => s.state === 'in-terminal').length;
    if (running === 0) {
        say('No managed sessions running — Agora would quit at once');
        return;
    }
    const dialog = appEl.querySelector('#quit-dialog');
    const desc = appEl.querySelector('#quit-dialog-desc');
    const btn = appEl.querySelector('#quit-confirm-btn');
    desc.textContent = `Ending ${running} running ${running === 1 ? 'session' : 'sessions'} interrupts each cleanly so every turn is recorded.`
        + (inTerm ? ` ${inTerm} session in the terminal is not counted and keeps running.` : '');
    btn.textContent = `Quit and end ${running} ${running === 1 ? 'session' : 'sessions'}`;
    openDialog(dialog);
}

export function openNextScreenNote(appEl, title, description) {
    const dialog = appEl.querySelector('#next-screen-dialog');
    appEl.querySelector('#next-screen-title').textContent = title;
    appEl.querySelector('#next-screen-desc').textContent = description;
    openDialog(dialog);
}
