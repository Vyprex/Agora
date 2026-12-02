// Prototype bar outside the app (manifest: The interface; gated by isPrototype).
// Slim and collapsible so the real workspace silhouette can be judged cleanly, while keeping
// Screen 1 variant comparison (sidebar toggle placement & drop preview style), scenario switching,
// accounts-only tray preview, and reset one click away.

import { iconSvg } from '../house-kit/icons.js';
import { close, say } from '../house-kit/layers.js';
import { esc, fmtPercent, fmtRemaining } from '../format.js';

export function renderProtoBar(host, store, actions) {
    const state = store.get();
    const anyAccountIssue = state.ui.protoScenario !== 'empty'
        && state.accounts.some(a => a.state !== 'ready');
    const collapsed = state.ui.protoBarCollapsed;

    if (collapsed) {
        host.innerHTML = `
            <button type="button" class="ag-proto-pill" id="proto-expand-btn" data-proto title="Show prototype controls">
                <span class="ag-tray-dot ${anyAccountIssue ? 'warn' : ''}" aria-hidden="true"></span>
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
                <span class="ag-proto-label">Toggle</span>
                <hk-segmented class="hk-segmented hk-own-widths" id="proto-toggle-variant" value="${esc(state.ui.toggleVariant)}">
                    <button type="button" data-value="after-nav">After nav</button>
                    <button type="button" data-value="edge-tab">Edge tab</button>
                    <button type="button" data-value="pane-corner">Pane corner</button>
                </hk-segmented>
            </div>

            <div class="ag-proto-group">
                <span class="ag-proto-label">Drop</span>
                <hk-segmented class="hk-segmented hk-own-widths" id="proto-drop-variant" value="${esc(state.ui.dropVariant)}">
                    <button type="button" data-value="grid-2x2">2×2 grid</button>
                    <button type="button" data-value="snap-bar">Snap bar</button>
                </hk-segmented>
            </div>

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
                    <span class="ag-tray-dot ${anyAccountIssue ? 'warn' : ''}" aria-hidden="true"></span>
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

    host.querySelector('#proto-toggle-variant')?.addEventListener('change', e => {
        store.update(s => { s.ui.toggleVariant = e.detail.value; });
    });

    host.querySelector('#proto-drop-variant')?.addEventListener('change', e => {
        store.update(s => { s.ui.dropVariant = e.detail.value; });
    });

    host.querySelector('#proto-scenario')?.addEventListener('change', e => {
        applyScenario(store, e.detail.value);
    });

    host.querySelector('#proto-reset-btn')?.addEventListener('click', () => {
        const cur = store.get().ui;
        const keepToggle = cur.toggleVariant;
        const keepDrop = cur.dropVariant;
        store.reset();
        store.update(s => {
            s.ui.toggleVariant = keepToggle;
            s.ui.dropVariant = keepDrop;
        });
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
    const cur = store.get().ui;
    const keepToggle = cur.toggleVariant;
    const keepDrop = cur.dropVariant;
    store.reset();
    store.update(s => {
        s.ui.toggleVariant = keepToggle;
        s.ui.dropVariant = keepDrop;
        s.ui.protoScenario = scenario;
        if (scenario === 'all-refused') {
            for (const acc of s.accounts) {
                acc.state = 'refused';
                acc.refusedUntil = Date.now() + 96 * 60_000;
                if (acc.limits[0]) {
                    acc.limits[0].used = 1.0;
                    acc.limits[0].state = 'refused';
                    acc.limits[0].resetsAt = acc.refusedUntil;
                }
            }
            for (const cd of s.countdowns) cd.active = false;
            const target = s.sessions.find(x => x.id === 's-sync-engine');
            if (target) {
                target.countdownId = null;
                target.limitReason = 'Every Claude Code account is refused — earliest reset in 1 h 36 m';
            }
            s.ui.layout = { type: 'pane', id: 'pane-1', sessionId: 's-sync-engine' };
            s.ui.activePaneId = 'pane-1';
        } else if (scenario === 'error') {
            const work = s.accounts.find(a => a.id === 'acc-claude-work');
            if (work) work.state = 'signed-out';
            const sync = s.sessions.find(x => x.id === 's-sync-engine');
            if (sync) {
                sync.state = 'ended';
                sync.countdownId = null;
                sync.signedOutError = 'Claude Code reported no active login on Work. Sign in again through the CLI.';
            }
            s.ui.layout = { type: 'pane', id: 'pane-1', sessionId: 's-sync-engine' };
            s.ui.activePaneId = 'pane-1';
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
                const primary = acc.limits[0];
                const cliName = state.clis[acc.cli].name;
                const statusText = acc.state === 'signed-out'
                    ? 'Signed out'
                    : primary
                        ? `${fmtPercent(primary.used)} · resets in ${fmtRemaining(primary.resetsAt, now)}`
                        : 'Ready';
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
