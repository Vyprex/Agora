// Calm house Top-bar desktop shell (60 px), Quick Jump dialog (Ctrl+K), and Quit confirmation.

import { iconSvg } from './house-kit/icons.js';
import { closeDialog, openDialog, say } from './house-kit/layers.js';
import { accountStatusText, esc, isLiveSession, stateTone } from './format.js';

function headerMarkup(route, hasHealthWarn) {
    const healthDot = `<span class="ag-health-dot ${hasHealthWarn ? '' : 'is-hidden'}" title="A health check needs attention"></span>`;

    return `
        <header class="hk-topbar" data-shell-bar data-hk-give-way="words more search">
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
            </div>

            <div class="hk-topbar-field">
                <button
                    type="button"
                    class="hk-search hk-pill hk-opens"
                    id="topbar-search-btn"
                    data-dialog="quick-jump-dialog"
                    aria-label="Jump to session, folder, or account"
                    aria-keyshortcuts="Control+K"
                >
                    ${iconSvg('search')}
                    <span>Jump to session, folder, or account…</span>
                    <kbd class="ag-kbd ag-topbar-search-kbd" aria-hidden="true">Ctrl+K</kbd>
                </button>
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
    const route = state.ui.route;
    const isEmpty = state.ui.protoScenario === 'empty';
    const hasHealthWarn = !isEmpty && state.healthChecks.some(h => h.status === 'warn');

    appEl.innerHTML = `
        ${headerMarkup(route, hasHealthWarn)}

        <main class="ag-main" id="main-screen"></main>

        <dialog class="hk-dialog hk-wide hk-top hk-search-popup" id="quick-jump-dialog" aria-label="Jump to session or account">
            <div class="hk-search hk-large">
                ${iconSvg('search')}
                <input type="search" id="quick-jump-input" placeholder="Jump to a session, folder, or account…">
                <button type="button" class="hk-search-clear" id="quick-jump-clear" aria-label="Clear">${iconSvg('close')}</button>
            </div>
            <div class="hk-list hk-in-layer ag-jump-results" id="quick-jump-results"></div>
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

        <dialog class="hk-dialog ag-shortcuts-dialog" id="shortcuts-dialog" aria-labelledby="shortcuts-dialog-title">
            <div class="hk-dialog-body">
                <div class="hk-dialog-head">
                    <h2 class="hk-dialog-title" id="shortcuts-dialog-title">Keyboard shortcuts</h2>
                    <button type="button" class="hk-icon-button small" data-close aria-label="Close">${iconSvg('close')}</button>
                </div>
                <div class="ag-shortcuts-grid">
                    <div class="ag-shortcuts-group">
                        <div class="ag-shortcuts-head">Workspace</div>
                        <div class="ag-shortcut-row"><span>Toggle sessions drawer</span><kbd class="ag-kbd">Ctrl+B</kbd></div>
                        <div class="ag-shortcut-row"><span>Quick jump</span><kbd class="ag-kbd">Ctrl+K</kbd></div>
                        <div class="ag-shortcut-row"><span>Toggle inspector</span><kbd class="ag-kbd">Ctrl+I</kbd></div>
                        <div class="ag-shortcut-row"><span>Single pane</span><kbd class="ag-kbd">Alt+1</kbd></div>
                        <div class="ag-shortcut-row"><span>Two columns</span><kbd class="ag-kbd">Alt+2</kbd></div>
                        <div class="ag-shortcut-row"><span>Two rows</span><kbd class="ag-kbd">Alt+3</kbd></div>
                        <div class="ag-shortcut-row"><span>2×2 grid</span><kbd class="ag-kbd">Alt+4</kbd></div>
                        <div class="ag-shortcut-row"><span>Open session in split</span><kbd class="ag-kbd">Ctrl+Click</kbd></div>
                    </div>
                    <div class="ag-shortcuts-group">
                        <div class="ag-shortcuts-head">Active session &amp; list</div>
                        <div class="ag-shortcut-row"><span>Find in session</span><kbd class="ag-kbd">Ctrl+F</kbd></div>
                        <div class="ag-shortcut-row"><span>Rename session</span><kbd class="ag-kbd">R</kbd></div>
                        <div class="ag-shortcut-row"><span>Pin or unpin session</span><kbd class="ag-kbd">P</kbd></div>
                        <div class="ag-shortcut-row"><span>Mark read or unread</span><kbd class="ag-kbd">U</kbd></div>
                        <div class="ag-shortcut-row"><span>Move focused drawer item / card</span><kbd class="ag-kbd">Shift+↑ / ↓</kbd></div>
                        <div class="ag-shortcut-row"><span>Send / new line in box</span><kbd class="ag-kbd">Enter / Shift+Enter</kbd></div>
                        <div class="ag-shortcut-row"><span>Show this sheet</span><kbd class="ag-kbd">?</kbd></div>
                    </div>
                </div>
                <div class="hk-dialog-actions">
                    <button type="button" class="hk-button primary" data-close>Done</button>
                </div>
            </div>
        </dialog>

        <dialog class="hk-dialog ag-section-dialog" id="new-section-dialog" aria-labelledby="new-section-title">
            <form class="hk-dialog-body" id="new-section-form">
                <div class="hk-dialog-head">
                    <h2 class="hk-dialog-title" id="new-section-title">New section</h2>
                    <button type="button" class="hk-icon-button small" data-close aria-label="Close">${iconSvg('close')}</button>
                </div>
                <p class="hk-note" id="new-section-desc">Group related sessions in the drawer. You can drag sessions into it or reorder sections any time.</p>
                <input type="text" class="ag-dialog-input" id="new-section-input" placeholder="e.g. Auth & release" maxlength="40" autocomplete="off" required>
                <div class="hk-dialog-actions">
                    <button type="button" class="hk-button" data-close>Cancel</button>
                    <button type="submit" class="hk-button primary">Create section</button>
                </div>
            </form>
        </dialog>
    `;

    for (const link of appEl.querySelectorAll('[data-shell-bar] a[data-route]')) {
        link.addEventListener('click', e => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            actions.navigate(link.dataset.route);
        });
    }

    const jumpDialog = appEl.querySelector('#quick-jump-dialog');
    const jumpInput = appEl.querySelector('#quick-jump-input');
    const jumpResults = appEl.querySelector('#quick-jump-results');
    const activateJumpRow = row => {
        if (!row) return;
        closeDialog(jumpDialog, 'pick');
        if (row.dataset.jumpSession) actions.openSession(row.dataset.jumpSession);
        else if (row.dataset.jumpRoute) actions.navigate(row.dataset.jumpRoute);
    };
    if (jumpResults) {
        jumpResults.addEventListener('click', e => {
            const row = e.target.closest('.ag-jump-row');
            if (row) activateJumpRow(row);
        });
    }
    if (jumpDialog && jumpInput) {
        const obs = new MutationObserver(() => {
            if (!jumpDialog.open) return;
            jumpInput.value = '';
            drawQuickJumpResults(appEl, store, '');
            jumpInput.hkChooser?.choose(null);
            requestAnimationFrame(() => jumpInput.focus());
        });
        obs.observe(jumpDialog, { attributes: true, attributeFilter: ['open'] });
    }
    jumpInput?.addEventListener('input', () => {
        drawQuickJumpResults(appEl, store, jumpInput.value);
    });
    jumpInput?.addEventListener('keydown', e => {
        if ((e.isComposing || e.keyCode === 229) && e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
        }
    });
    appEl.querySelector('#quick-jump-clear')?.addEventListener('click', () => {
        if (jumpInput) {
            jumpInput.value = '';
            drawQuickJumpResults(appEl, store, '');
            jumpInput.hkChooser?.choose(null);
            jumpInput.focus();
        }
    });

    const quitConfirm = appEl.querySelector('#quit-confirm-btn');
    quitConfirm?.addEventListener('click', () => {
        const dialog = appEl.querySelector('#quit-dialog');
        closeDialog(dialog, 'done');
        say('All managed CLI processes ended cleanly; terminal sessions left running');
    });

    const secForm = appEl.querySelector('#new-section-form');
    const secInput = appEl.querySelector('#new-section-input');
    secInput?.addEventListener('keydown', e => {
        if ((e.isComposing || e.keyCode === 229) && e.key === 'Enter') e.preventDefault();
    });
    secForm?.addEventListener('submit', e => {
        e.preventDefault();
        const dialog = appEl.querySelector('#new-section-dialog');
        const input = appEl.querySelector('#new-section-input');
        const name = input?.value.trim();
        if (!name) return;
        const assignSessionId = dialog?.dataset.assignSessionId || null;
        closeDialog(dialog, 'done');
        actions.createSection(name, assignSessionId);
    });

    drawQuickJumpResults(appEl, store, '');
}

/** Updates header active states and health dot without remounting. */
export function syncShellHeader(appEl, store) {
    const state = store.get();
    const route = state.ui.route;
    const isEmpty = state.ui.protoScenario === 'empty';
    const hasHealthWarn = !isEmpty && state.healthChecks.some(h => h.status === 'warn');

    for (const link of appEl.querySelectorAll('[data-shell-bar] a[data-route]')) {
        if (link.classList.contains('hk-app-name')) continue;
        if (link.dataset.route === route) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    }

    const healthDot = appEl.querySelector('[data-shell-bar] .ag-health-dot');
    healthDot?.classList.toggle('is-hidden', !hasHealthWarn);
}

export function renderShell(appEl, store, actions, renderMain) {
    if (!appEl.querySelector('#main-screen')) {
        mountShell(appEl, store, actions);
    } else {
        syncShellHeader(appEl, store);
    }

    const mainEl = appEl.querySelector('#main-screen');
    renderMain(mainEl);
}

export function openQuickJump(appEl, store) {
    const dialog = appEl.querySelector('#quick-jump-dialog');
    if (!dialog) return;
    const input = dialog.querySelector('#quick-jump-input');
    if (input) input.value = '';
    drawQuickJumpResults(appEl, store, '');
    input?.hkChooser?.choose(null);
    openDialog(dialog);
    requestAnimationFrame(() => input?.focus());
}

function drawQuickJumpResults(appEl, store, query) {
    const host = appEl.querySelector('#quick-jump-results');
    const input = appEl.querySelector('#quick-jump-input');
    if (!host) return;
    const state = store.get();
    const q = query.trim().toLowerCase();
    const now = Date.now();

    if (state.ui.protoScenario === 'empty') {
        host.innerHTML = `<div class="hk-empty hk-in-layer"><p class="hk-note">No sessions or accounts yet.</p></div>`;
        input?.setAttribute('aria-expanded', 'false');
        return;
    }

    const matchedSessions = state.sessions.filter(s => {
        if (!q) return isLiveSession(s);
        return `${s.title} ${s.repoLabel} ${s.folder} ${s.branch} ${s.model}`.toLowerCase().includes(q);
    }).slice(0, 6);

    const matchedAccounts = state.accounts.filter(a => {
        const cli = state.clis[a.cli];
        if (!q) return true;
        return `${cli.name} ${a.name} ${a.plan}`.toLowerCase().includes(q);
    });

    const accountsById = new Map(state.accounts.map(a => [a.id, a]));

    host.innerHTML = `
        <div class="ag-jump-scroll">
            ${matchedSessions.length ? `
                <div class="ag-jump-group-head">Sessions</div>
                <div role="listbox" aria-label="Sessions">
                    ${matchedSessions.map(s => {
                        const acc = accountsById.get(s.accountId);
                        const cli = state.clis[s.cli];
                        return `
                            <div class="hk-row ag-jump-row" role="option" aria-selected="false" data-jump-session="${esc(s.id)}">
                                <button type="button" class="hk-row-main ag-jump-btn" tabindex="-1">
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
                        const stat = accountStatusText(a, now);
                        return `
                            <div class="hk-row ag-jump-row" role="option" aria-selected="false" data-jump-route="overview">
                                <button type="button" class="hk-row-main ag-jump-btn" tabindex="-1">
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
                <div class="hk-empty hk-in-layer"><p class="hk-note">No matches for “${esc(query)}”.</p></div>
            ` : ''}
        </div>
    `;

    input?.setAttribute('aria-expanded', String(matchedSessions.length + matchedAccounts.length > 0));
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

export function openShortcutsDialog(appEl) {
    const dialog = appEl.querySelector('#shortcuts-dialog');
    if (dialog) openDialog(dialog);
}

export function openNewSectionDialog(appEl, sessionId = null) {
    const dialog = appEl.querySelector('#new-section-dialog');
    const input = appEl.querySelector('#new-section-input');
    if (!dialog || !input) return;
    dialog.dataset.assignSessionId = sessionId || '';
    input.value = '';
    openDialog(dialog);
    requestAnimationFrame(() => input.focus());
}
