// Top-bar desktop shell with three prototype variants for comparison (Top bar, Top bar + Ctrl+K,
// and Slim bar), fixed Sessions list toggle, Quick Jump dialog, and Quit confirmation dialog.

import { iconSvg } from './house-kit/icons.js';
import { closeDialog, openDialog, say } from './house-kit/layers.js';
import { collectNeedsAttention, esc, fmtPercent, fmtRemaining, stateTone } from './format.js';

let mountedVariant = null;

function sidebarToggleIcon() {
    // Panel-left glyph on the same 24-unit grid and 1.8 stroke as the house icons.
    return `<svg class="hk-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/></svg>`;
}

function headerMarkup(variant, route, drawerOpen, needsCount, hasHealthWarn) {
    const toggleHidden = route !== 'sessions' ? 'hidden' : '';
    const toggleLabel = drawerOpen ? 'Hide sessions list (Ctrl+B)' : 'Show sessions list (Ctrl+B)';
    const toggleBtnClass = variant === 'slim'
        ? 'hk-icon-button small ag-sidebar-toggle'
        : 'hk-icon-button ag-sidebar-toggle';

    const toggleHtml = `
        <button type="button" class="${toggleBtnClass}" id="shell-drawer-toggle" aria-label="${esc(toggleLabel)}" aria-pressed="${drawerOpen}" ${toggleHidden}>
            ${sidebarToggleIcon()}
            <span class="ag-toggle-dot ${!drawerOpen && needsCount > 0 ? 'is-shown' : ''}" aria-hidden="true"></span>
        </button>
    `;

    const healthDot = `<span class="ag-health-dot ${hasHealthWarn ? '' : 'is-hidden'}" title="A health check needs attention"></span>`;

    if (variant === 'slim') {
        return `
            <header class="ag-slim-bar" data-shell-bar>
                <div class="ag-slim-start">
                    ${toggleHtml}
                    <nav class="hk-place-switch ag-slim-switch" aria-label="Main places">
                        <a href="#sessions" data-route="sessions" ${route === 'sessions' ? 'aria-current="page"' : ''}>
                            ${iconSvg('messages')}
                            <span>Sessions</span>
                        </a>
                        <a href="#overview" data-route="overview" ${route === 'overview' ? 'aria-current="page"' : ''}>
                            ${iconSvg('patterns')}
                            <span>Overview</span>
                        </a>
                        <a href="#statistics" data-route="statistics" ${route === 'statistics' ? 'aria-current="page"' : ''}>
                            ${iconSvg('highest-first')}
                            <span>Statistics</span>
                        </a>
                    </nav>
                </div>

                <div class="ag-slim-end">
                    <button type="button" class="hk-icon-button small" id="shell-quick-jump-btn" aria-label="Jump to session or account (Ctrl+K)">
                        ${iconSvg('search')}
                    </button>
                    <a class="hk-icon-button small ag-rail-health-host" href="#settings" data-route="settings" aria-label="Settings" ${route === 'settings' ? 'aria-current="page"' : ''}>
                        ${iconSvg('settings')}
                        ${healthDot}
                    </a>
                </div>
            </header>
        `;
    }

    const withSearch = variant === 'topbar-search';
    return `
        <header class="hk-topbar ${withSearch ? '' : 'ag-topbar-calm'}" data-shell-bar>
            <div class="hk-topbar-start">
                ${toggleHtml}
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
            </div>

            ${withSearch ? `
                <div class="hk-topbar-field">
                    <button type="button" class="hk-search hk-pill hk-opens" id="shell-search-trigger" data-dialog="quick-jump-dialog" aria-label="Jump to session or account" aria-keyshortcuts="Control+K">
                        ${iconSvg('search')}
                        <span>Jump to session or account…</span>
                        <kbd class="hk-key-sign">Ctrl K</kbd>
                    </button>
                </div>
            ` : ''}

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
    const variant = state.ui.shellVariant || 'topbar';
    const route = state.ui.route;
    const needsCount = state.ui.protoScenario === 'empty' ? 0 : collectNeedsAttention(state).length;
    const hasHealthWarn = state.ui.protoScenario !== 'empty' && state.healthChecks.some(h => h.status === 'warn');

    mountedVariant = variant;
    appEl.dataset.shellVariant = variant;

    appEl.innerHTML = `
        ${headerMarkup(variant, route, state.ui.drawerOpen, needsCount, hasHealthWarn)}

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

    appEl.querySelector('#shell-quick-jump-btn')?.addEventListener('click', () => {
        openQuickJump(appEl, store, actions);
    });

    appEl.querySelector('#shell-search-trigger')?.addEventListener('click', () => {
        drawQuickJumpResults(appEl, store, actions, '');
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

/** Updates header link active states, drawer toggle state, and health mark without remounting. */
export function syncShellHeader(appEl, store) {
    const state = store.get();
    const route = state.ui.route;
    const drawerOpen = state.ui.drawerOpen;
    const needsCount = state.ui.protoScenario === 'empty' ? 0 : collectNeedsAttention(state).length;
    const hasHealthWarn = state.ui.protoScenario !== 'empty' && state.healthChecks.some(h => h.status === 'warn');

    for (const link of appEl.querySelectorAll('[data-shell-bar] a[data-route]')) {
        if (link.classList.contains('hk-app-name')) continue;
        if (link.dataset.route === route) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    }

    const toggleBtn = appEl.querySelector('#shell-drawer-toggle');
    if (toggleBtn) {
        toggleBtn.hidden = route !== 'sessions' || state.ui.protoScenario === 'empty';
        toggleBtn.setAttribute('aria-pressed', String(drawerOpen));
        toggleBtn.setAttribute('aria-label', drawerOpen ? 'Hide sessions list (Ctrl+B)' : 'Show sessions list (Ctrl+B)');
        const dot = toggleBtn.querySelector('.ag-toggle-dot');
        dot?.classList.toggle('is-shown', !drawerOpen && needsCount > 0);
    }

    const healthDot = appEl.querySelector('[data-shell-bar] .ag-health-dot');
    healthDot?.classList.toggle('is-hidden', !hasHealthWarn);
}

export function renderShell(appEl, store, actions, renderMain) {
    const variant = store.get().ui.shellVariant || 'topbar';
    if (!appEl.querySelector('#main-screen') || mountedVariant !== variant) {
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
