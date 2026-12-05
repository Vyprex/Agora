// Prototype bar outside the app (manifest: The interface; gated by isPrototype).
// Slim and collapsible so the real workspace silhouette can be judged cleanly, while keeping
// scenario switching, accounts-only tray preview, and reset one click away.

import { iconSvg } from '../house-kit/icons.js';
import { close, say } from '../house-kit/layers.js';
import { accountStatusText, collectNeedsAttention, esc } from '../format.js';

export function renderProtoBar(host, store, actions) {
    const state = store.get();
    const hasAttention = collectNeedsAttention(state).length > 0;
    const collapsed = state.ui.protoBarCollapsed;

    if (collapsed) {
        host.innerHTML = `
            <button type="button" class="ag-proto-pill" id="proto-expand-btn" data-proto title="Show prototype controls" aria-label="Show prototype controls">
                <span class="ag-tray-dot ${hasAttention ? 'warn' : ''}" aria-hidden="true"></span>
                <span>Prototype</span>
            </button>
        `;
        host.querySelector('#proto-expand-btn')?.addEventListener('click', () => {
            store.update(s => { s.ui.protoBarCollapsed = false; });
        });
        return;
    }

    host.innerHTML = `
        <aside class="ag-proto-bar" data-proto aria-label="Prototype controls">
            <span class="ag-proto-tag">Prototype · Part 1</span>

            <div class="ag-proto-group">
                <span class="ag-proto-label">State</span>
                <hk-segmented class="hk-segmented hk-own-widths" id="proto-scenario" value="${esc(state.ui.protoScenario)}">
                    <button type="button" data-value="full">Full (12)</button>
                    <button type="button" data-value="empty">Empty</button>
                    <button type="button" data-value="all-refused">All refused</button>
                    <button type="button" data-value="error">Signed out</button>
                </hk-segmented>
            </div>

            <div class="ag-proto-end">
                <button type="button" class="hk-button small quiet" data-menu="proto-tray-popover" id="proto-tray-btn">
                    <span class="ag-tray-dot ${hasAttention ? 'warn' : ''}" aria-hidden="true"></span>
                    Tray preview
                </button>
                <button type="button" class="hk-button small quiet" id="proto-reset-btn">
                    ${iconSvg('reset')}
                    Reset
                </button>
                <button type="button" class="hk-icon-button small" id="proto-collapse-btn" title="Hide prototype bar" aria-label="Hide prototype bar">
                    ${iconSvg('close')}
                </button>
            </div>
        </aside>
        <hk-popover id="proto-tray-popover" class="hk-popover ag-tray-popover" label="Windows tray menu preview"></hk-popover>
    `;

    host.querySelector('#proto-scenario')?.addEventListener('change', e => {
        applyScenario(store, e.detail.value);
    });

    host.querySelector('#proto-reset-btn')?.addEventListener('click', () => {
        store.reset();
        say('Prototype data reset');
    });

    host.querySelector('#proto-collapse-btn')?.addEventListener('click', () => {
        store.update(s => { s.ui.protoBarCollapsed = true; });
    });

    const trayPopover = host.querySelector('#proto-tray-popover');
    host.querySelector('#proto-tray-btn')?.addEventListener('click', () => {
        drawTrayMenu(trayPopover, store, actions);
    });
    drawTrayMenu(trayPopover, store, actions);
}

function applyScenario(store, scenario) {
    store.reset();
    store.update(s => {
        s.ui.protoScenario = scenario;
        if (scenario === 'empty') {
            for (const cd of s.countdowns) cd.active = false;
        } else if (scenario === 'all-refused') {
            const baseNow = Date.now();
            const offsets = [96, 124, 82, 135];
            s.accounts.forEach((acc, idx) => {
                acc.state = 'refused';
                acc.creditsUntil = null;
                acc.refusedUntil = baseNow + (offsets[idx] ?? 96) * 60_000;
                if (acc.limits[0]) {
                    acc.limits[0].used = 1.0;
                    acc.limits[0].state = 'refused';
                    acc.limits[0].resetsAt = acc.refusedUntil;
                }
            });
            for (const cd of s.countdowns) cd.active = false;
            for (const sess of s.sessions) {
                if (sess.continueAtReset) {
                    const earliest = s.accounts
                        .filter(a => a.cli === sess.cli && a.refusedUntil)
                        .sort((a, b) => a.refusedUntil - b.refusedUntil)[0];
                    if (earliest) {
                        sess.continueAtReset = {
                            ...sess.continueAtReset,
                            accountId: earliest.id,
                            resetsAt: earliest.refusedUntil,
                        };
                    }
                }
            }
            const target = s.sessions.find(x => x.id === 's-sync-engine');
            if (target) {
                target.countdownId = null;
                target.continueAtReset = null;
                target.limitReason = null;
            }
            s.ui.layout = { type: 'pane', id: 'pane-1', sessionId: 's-sync-engine' };
        } else if (scenario === 'error') {
            const work = s.accounts.find(a => a.id === 'acc-claude-work');
            if (work) work.state = 'signed-out';
            const loginCheck = s.healthChecks.find(h => h.id === 'h-logins');
            if (loginCheck) {
                loginCheck.status = 'warn';
                loginCheck.detail = 'Claude Code / Work is signed out — sign in again through the CLI';
            }
            for (const cd of s.countdowns) {
                if (cd.fromAccountId === 'acc-claude-work') cd.active = false;
            }
            for (const sess of s.sessions) {
                if (sess.accountId === 'acc-claude-work' && sess.state !== 'ended') {
                    sess.state = 'ended';
                    sess.waitingKind = null;
                    sess.countdownId = null;
                    sess.continueAtReset = null;
                    sess.switchAtNextStop = null;
                    sess.backgroundTasks = [];
                    sess.signedOutError = 'Claude Code reported no active login on Work. Sign in again through the CLI.';
                }
            }
            s.ui.layout = { type: 'pane', id: 'pane-1', sessionId: 's-sync-engine' };
        }
    });
}

function drawTrayMenu(popover, store, actions) {
    const state = store.get();
    const now = Date.now();
    const runningForQuit = state.ui.protoScenario === 'empty'
        ? 0
        : state.sessions.filter(s => ['starting', 'working', 'waiting', 'idle', 'stopped-limit'].includes(s.state)).length;

    const accountsHtml = state.ui.protoScenario === 'empty'
        ? ''
        : `
            <div class="ag-tray-section">Accounts</div>
            ${state.accounts.map(acc => {
                const cliName = state.clis[acc.cli].name;
                const statusText = accountStatusText(acc, now);
                return `
                    <button type="button" class="ag-tray-account" data-tray-route="overview">
                        <span>${esc(cliName)} · ${esc(acc.name)}</span>
                        <span class="hk-figures ${acc.state !== 'ready' ? 'ag-warn-text' : 'ag-muted-text'}">${esc(statusText)}</span>
                    </button>
                `;
            }).join('')}
            <hr class="ag-tray-sep">
        `;

    popover.innerHTML = `
        <div class="ag-tray-menu">
            <button type="button" class="ag-tray-item ag-tray-primary" data-tray-route="sessions">
                <span class="ag-tray-item-main">Open Agora</span>
            </button>
            <hr class="ag-tray-sep">
            ${accountsHtml}
            <button type="button" class="ag-tray-item" data-tray-action="new-session">
                <span class="ag-tray-item-main">New session…</span>
            </button>
            <button type="button" class="ag-tray-item" data-tray-action="refresh">
                <span class="ag-tray-item-main">Refresh limits</span>
            </button>
            <hr class="ag-tray-sep">
            <button type="button" class="ag-tray-item ag-tray-danger" data-tray-action="quit">
                <span class="ag-tray-item-main">Quit Agora${runningForQuit ? ` (${runningForQuit} running)` : ''}</span>
            </button>
        </div>
    `;

    popover.onclick = e => {
        const btn = e.target.closest('button');
        if (!btn) return;
        close(popover, 'pick');
        const act = btn.dataset.trayAction;
        if (act === 'new-session') actions.openNewSessionStub();
        else if (act === 'refresh') actions.refreshLimits();
        else if (act === 'quit') actions.requestQuit();
        else if (btn.dataset.trayRoute) actions.navigate(btn.dataset.trayRoute);
    };
}
