// Calm house Top-bar desktop shell (60 px), Quick Jump dialog (Ctrl+K), and Quit confirmation.
// The Sessions list toggle supports three prototype placements (after-nav, edge-tab, pane-corner)
// while keeping Agora, main navigation, and right-end icons 100% motionless across every route.

import { iconSvg } from './house-kit/icons.js';
import { closeDialog, openDialog, say } from './house-kit/layers.js';
import { collectNeedsAttention, esc, fmtPercent, fmtRemaining, stateTone } from './format.js';

let mountedToggleVariant = null;

/** Panel-left glyph on the same 24-unit grid and 1.8 stroke as the house icons. */
export function sidebarToggleIcon() {
    return `<svg class="hk-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/></svg>`;
}

function headerMarkup(toggleVariant, route, drawerOpen, needsCount, hasHealthWarn, isEmptyScenario) {
    const inTopBar = toggleVariant === 'after-nav';
    const onSessions = route === 'sessions' && !isEmptyScenario;
    const toggleLabel = drawerOpen ? 'Hide sessions list (Ctrl+B)' : 'Show sessions list (Ctrl+B)';

    const toggleHtml = inTopBar ? `
        <button
            type="button"
            class="hk-icon-button ag-sidebar-toggle ${onSessions ? '' : 'is-inactive'}"
            id="shell-drawer-toggle"
            aria-label="${esc(toggleLabel)}"
            aria-pressed="${drawerOpen}"
            ${onSessions ? '' : 'tabindex="-1" aria-hidden="true"'}
        >
            ${sidebarToggleIcon()}
            <span class="ag-toggle-dot ${!drawerOpen && needsCount > 0 ? 'is-shown' : ''}" aria-hidden="true"></span>
        </button>
    ` : '';

    const healthDot = `<span class="ag-health-dot ${hasHealthWarn ? '' : 'is-hidden'}" title="A health check needs attention"></span>`;

    return `
        <header class="hk-topbar ag-topbar-calm" data-shell-bar>
            <div class="hk-topbar-start">
                <a class="hk-app-name" href="#sessions" data-route="sessions">Agora</a>
                <nav class="hk-place-switch" aria-label="Main places">
                    <a href="#sessions" data-route="sessions" ${route === 'sessions' ? 'aria-current="page"' : ''}>
                        ${iconSvg('messages')}
                        <span>Sessions</span>
                    </a>
                    <a href="#overview" data-route="overview" ${route === 'overview' ? 'aria-current="page"' : ''}>
                        ${iconSvg('patterns')}
                        <span>Overview</span>
                    </a>
                </nav>
                ${toggleHtml}
            </div>

            <div class="hk-topbar-end">
                <a class="hk-icon-button" href="#statistics" data-route="statistics" aria-label="Statistics" ${route === 'statistics' ? 'aria-current="page"' : ''}>
                    ${iconSvg('highest-first')}
                </a>
                <a class="hk-icon-button ag-rail-health-host" href="#settings" data-route="settings" aria-label="Settings" ${route === 'settings' ? 'aria-current="page"' : ''}>
                    ${iconSvg('settings')}
                    ${healthDot}
                </a>
            </div>
        </header>
    `;
}

function mountShell(appEl, store, actions) {
    const state = store.get();
    const toggleVariant = state.ui.toggleVariant || 'after-nav';
    const route = state.ui.route;
    const isEmpty = state.ui.protoScenario === 'empty';
    const needsCount = isEmpty ? 0 : collectNeedsAttention(state).length;
    const hasHealthWarn = !isEmpty && state.healthChecks.some(h => h.status === 'warn');

    mountedToggleVariant = toggleVariant;
    appEl.dataset.toggleVariant = toggleVariant;

    appEl.innerHTML = `
        ${headerMarkup(toggleVariant, route, state.ui.drawerOpen, needsCount, hasHealthWarn, isEmpty)}

        <main class="ag-main" id="main-screen"></main>

        <dialog class="hk-dialog hk-wide hk-top hk-search-popup" id="quick-jump-dialog" aria-label="Jump to session or account">
            <div class="hk-search hk-large">
                ${iconSvg('search')}
                <input type="search" id="quick-jump-input" placeholder="Jump to a session, folder, or account…">
                <button type="button" class="hk-search-clear" id="quick-jump-clear" aria-label="Clear">${iconSvg('close')}</button>
            </div>
            <div class="hk-in-layer ag-jump-results" id="quick-jump-results"></div>
        </dialog>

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

    // Clicking non-interactive area of the top bar unfocuses any active session pane.
    const bar = appEl.querySelector('[data-shell-bar]');
    bar?.addEventListener('click', e => {
        if (e.target.closest('a, button, input')) return;
        actions.unfocusPane();
    });

    for (const link of appEl.querySelectorAll('[data-shell-bar] a[data-route]')) {
        link.addEventListener('click', e => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            actions.navigate(link.dataset.route);
        });
    }

    appEl.querySelector('#shell-drawer-toggle')?.addEventListener('click', () => {
        actions.toggleDrawer();
    });

    const jumpInput = appEl.querySelector('#quick-jump-input');
    jumpInput?.addEventListener('input', () => {
        drawQuickJumpResults(appEl, store, actions, jumpInput.value);
    });
    appEl.querySelector('#quick-jump-clear')?.addEventListener('click', () => {
        if (jumpInput) {
            jumpInput.value = '';
            drawQuickJumpResults(appEl, store, actions, '');
            jumpInput.focus();
        }
    });

    const quitConfirm = appEl.querySelector('#quit-confirm-btn');
    quitConfirm?.addEventListener('click', () => {
        const dialog = appEl.querySelector('#quit-dialog');
        closeDialog(dialog, 'done');
        say('All managed CLI processes ended cleanly; terminal sessions left running');
    });

    drawQuickJumpResults(appEl, store, actions, '');
}

/** Updates header active states, drawer toggle state (shell & workspace), and health dot without remounting. */
export function syncShellHeader(appEl, store) {
    const state = store.get();
    const route = state.ui.route;
    const drawerOpen = state.ui.drawerOpen;
    const isEmpty = state.ui.protoScenario === 'empty';
    const onSessions = route === 'sessions' && !isEmpty;
    const needsCount = isEmpty ? 0 : collectNeedsAttention(state).length;
    const hasHealthWarn = !isEmpty && state.healthChecks.some(h => h.status === 'warn');

    for (const link of appEl.querySelectorAll('[data-shell-bar] a[data-route]')) {
        if (link.classList.contains('hk-app-name')) continue;
        if (link.dataset.route === route) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    }

    const label = drawerOpen ? 'Hide sessions list (Ctrl+B)' : 'Show sessions list (Ctrl+B)';
    const shellToggle = appEl.querySelector('#shell-drawer-toggle');
    if (shellToggle) {
        shellToggle.classList.toggle('is-inactive', !onSessions);
        shellToggle.setAttribute('aria-pressed', String(drawerOpen));
        shellToggle.setAttribute('aria-label', label);
        if (onSessions) {
            shellToggle.removeAttribute('tabindex');
            shellToggle.removeAttribute('aria-hidden');
        } else {
            shellToggle.setAttribute('tabindex', '-1');
            shellToggle.setAttribute('aria-hidden', 'true');
        }
        shellToggle.querySelector('.ag-toggle-dot')?.classList.toggle('is-shown', !drawerOpen && needsCount > 0);
    }

    for (const wsToggle of appEl.querySelectorAll('[data-ws-drawer-toggle]')) {
        wsToggle.setAttribute('aria-pressed', String(drawerOpen));
        wsToggle.setAttribute('aria-label', label);
        wsToggle.querySelector('.ag-toggle-dot')?.classList.toggle('is-shown', !drawerOpen && needsCount > 0);
    }

    const healthDot = appEl.querySelector('[data-shell-bar] .ag-health-dot');
    healthDot?.classList.toggle('is-hidden', !hasHealthWarn);
}

export function renderShell(appEl, store, actions, renderMain) {
    const toggleVariant = store.get().ui.toggleVariant || 'after-nav';
    if (!appEl.querySelector('#main-screen') || mountedToggleVariant !== toggleVariant) {
        mountShell(appEl, store, actions);
    } else {
        syncShellHeader(appEl, store);
    }

    const mainEl = appEl.querySelector('#main-screen');
    renderMain(mainEl);
}

export function openQuickJump(appEl, store, actions) {
    const dialog = appEl.querySelector('#quick-jump-dialog');
    if (!dialog) return;
    const input = dialog.querySelector('#quick-jump-input');
    if (input) input.value = '';
    drawQuickJumpResults(appEl, store, actions, '');
    openDialog(dialog);
    requestAnimationFrame(() => input?.focus());
}

function drawQuickJumpResults(appEl, store, actions, query) {
    const host = appEl.querySelector('#quick-jump-results');
    const dialog = appEl.querySelector('#quick-jump-dialog');
    if (!host) return;
    const state = store.get();
    const q = query.trim().toLowerCase();
    const now = Date.now();

    if (state.ui.protoScenario === 'empty') {
        host.innerHTML = `<div class="hk-empty"><p class="hk-note">No sessions or accounts yet.</p></div>`;
        return;
    }

    const matchedSessions = state.sessions.filter(s => {
        if (!q) return s.state !== 'ended';
        return `${s.title} ${s.repoLabel} ${s.folder} ${s.branch} ${s.model}`.toLowerCase().includes(q);
    }).slice(0, 6);

    const matchedAccounts = state.accounts.filter(a => {
        const cli = state.clis[a.cli];
        if (!q) return true;
        return `${cli.name} ${a.name} ${a.plan}`.toLowerCase().includes(q);
    });

    const accountsById = new Map(state.accounts.map(a => [a.id, a]));

    host.innerHTML = `
        <div class="ag-jump-scroll hk-scroll">
            ${matchedSessions.length ? `
                <div class="ag-jump-group-head">Sessions</div>
                <div role="listbox" aria-label="Sessions">
                    ${matchedSessions.map(s => {
                        const acc = accountsById.get(s.accountId);
                        const cli = state.clis[s.cli];
                        return `
                            <div class="hk-row ag-jump-row" role="option" data-jump-session="${esc(s.id)}">
                                <button type="button" class="hk-row-main ag-jump-btn">
                                    <span class="ag-state-dot tone-${stateTone(s)}" aria-hidden="true"></span>
                                    <span class="ag-jump-title">${esc(s.title)}</span>
                                    <span class="ag-jump-sub">${esc(s.repoLabel)} · ${esc(cli.name)} · ${esc(acc?.name ?? '')}</span>
                                </button>
                            </div>
                        `;
                    }).join('')}
                </div>
            ` : ''}

            ${matchedAccounts.length ? `
                <div class="ag-jump-group-head">Accounts</div>
                <div role="listbox" aria-label="Accounts">
                    ${matchedAccounts.map(a => {
                        const cli = state.clis[a.cli];
                        const p = a.limits[0];
                        const stat = a.state === 'signed-out'
                            ? 'Signed out'
                            : p ? `${fmtPercent(p.used)} · resets in ${fmtRemaining(p.resetsAt, now)}` : 'Ready';
                        return `
                            <div class="hk-row ag-jump-row" role="option" data-jump-route="overview">
                                <button type="button" class="hk-row-main ag-jump-btn">
                                    <span class="ag-state-dot tone-${a.state === 'ready' ? 'good' : 'warn'}" aria-hidden="true"></span>
                                    <span class="ag-jump-title">${esc(cli.name)} · ${esc(a.name)}</span>
                                    <span class="ag-jump-sub hk-figures">${esc(stat)}</span>
                                </button>
                            </div>
                        `;
                    }).join('')}
                </div>
            ` : ''}

            ${!matchedSessions.length && !matchedAccounts.length ? `
                <div class="hk-empty"><p class="hk-note">No matches for “${esc(query)}”.</p></div>
            ` : ''}
        </div>
    `;

    host.onclick = e => {
        const row = e.target.closest('.ag-jump-row');
        if (!row) return;
        closeDialog(dialog, 'pick');
        if (row.dataset.jumpSession) actions.openSession(row.dataset.jumpSession);
        else if (row.dataset.jumpRoute) actions.navigate(row.dataset.jumpRoute);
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
