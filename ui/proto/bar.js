// Prototype bar outside the app (manifest: The interface; gated by isPrototype).
// Switches layout variants and screen states side by side, and previews the Windows tray menu.

import { iconSvg } from '../house-kit/icons.js';
import { close, say } from '../house-kit/layers.js';
import { collectNeedsAttention, esc, fmtPercent, fmtRemaining } from '../format.js';

export function renderProtoBar(host, store, actions) {
    const state = store.get();
    const needs = collectNeedsAttention(state);
    const trayAmber = needs.length > 0;
    const isSessions = state.ui.route === 'sessions';

    host.innerHTML = `
        <aside class="ag-proto-bar" data-proto aria-label="Prototype controls">
            <span class="ag-proto-tag">Concept · Part 1</span>

            <div class="ag-proto-group" ${isSessions ? '' : 'hidden'}>
                <span class="ag-proto-label">Sessions layout</span>
                <hk-segmented class="hk-segmented" id="proto-variant" value="${esc(state.ui.layoutVariant)}">
                    <button type="button" data-value="split">A · Split</button>
                    <button type="button" data-value="list">B · List → View</button>
                </hk-segmented>
            </div>

            <div class="ag-proto-group">
                <span class="ag-proto-label">State</span>
                <hk-segmented class="hk-segmented" id="proto-scenario" value="${esc(state.ui.protoScenario)}">
                    <button type="button" data-value="full">Full (12)</button>
                    <button type="button" data-value="empty">Empty</button>
                    <button type="button" data-value="all-refused">All refused</button>
                    <button type="button" data-value="error">Signed out</button>
                </hk-segmented>
            </div>

            <div class="ag-proto-end">
                <button type="button" class="hk-button small" data-menu="proto-tray-popover" id="proto-tray-btn">
                    <span class="ag-tray-dot ${trayAmber ? 'warn' : ''}" aria-hidden="true"></span>
                    Tray preview${trayAmber ? ` (${needs.length})` : ''}
                </button>
                <button type="button" class="hk-button small quiet" id="proto-reset-btn">
                    ${iconSvg('reset')}
                    Reset data
                </button>
            </div>
        </aside>
        <hk-popover id="proto-tray-popover" class="hk-popover ag-tray-popover" label="Windows tray menu preview"></hk-popover>
    `;

    const variantEl = host.querySelector('#proto-variant');
    variantEl?.addEventListener('change', e => {
        store.update(s => {
            s.ui.layoutVariant = e.detail.value;
            if (s.ui.layoutVariant === 'list') s.ui.listOpenSessionId = null;
        });
    });

    const scenarioEl = host.querySelector('#proto-scenario');
    scenarioEl?.addEventListener('change', e => {
        applyScenario(store, e.detail.value);
    });

    host.querySelector('#proto-reset-btn')?.addEventListener('click', () => {
        store.reset();
        say('Prototype data reset');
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
            s.ui.activeSessionId = 's-sync-engine';
        } else if (scenario === 'error') {
            const work = s.accounts.find(a => a.id === 'acc-claude-work');
            if (work) work.state = 'signed-out';
            const sync = s.sessions.find(x => x.id === 's-sync-engine');
            if (sync) {
                sync.state = 'ended';
                sync.countdownId = null;
                sync.signedOutError = 'Claude Code reported no active login on Work. Sign in again through the CLI.';
            }
            s.ui.activeSessionId = 's-sync-engine';
        }
    });
}

function drawTrayMenu(popover, store, actions) {
    const state = store.get();
    const needs = collectNeedsAttention(state);
    const now = Date.now();
    const stoppedWork = state.sessions.filter(s => s.state === 'stopped-limit' && s.accountId === 'acc-claude-work');
    const runningForQuit = state.ui.protoScenario === 'empty'
        ? 0
        : state.sessions.filter(s => ['starting', 'working', 'waiting', 'idle', 'stopped-limit'].includes(s.state)).length;

    const needsHtml = needs.length
        ? `
            <div class="ag-tray-section">Needs attention</div>
            ${needs.slice(0, 5).map(item => `
                <button type="button" class="ag-tray-item" data-tray-jump="${esc(item.sessionId ?? '')}" data-tray-route="${esc(item.route ?? 'sessions')}">
                    <span class="ag-tray-item-main">${esc(item.title)}</span>
                    <span class="ag-tray-item-sub">${esc(item.detail)}</span>
                </button>
            `).join('')}
            ${stoppedWork.length >= 2 && state.ui.protoScenario === 'full' ? `
                <button type="button" class="ag-tray-item ag-tray-accent" data-tray-switch-all="acc-claude-work">
                    <span class="ag-tray-item-main">Switch all (${stoppedWork.length}) to Personal</span>
                </button>
            ` : ''}
            <hr class="ag-tray-sep">
        `
        : '';

    const accountsHtml = state.accounts.map(acc => {
        const tight = acc.limits[0];
        let summary = 'Ready';
        if (acc.state === 'signed-out') summary = 'Signed out';
        else if (acc.state === 'refused') summary = `Refused · resets in ${fmtRemaining(acc.refusedUntil, now)}`;
        else if (tight) summary = `${fmtPercent(tight.used)} 5h · resets in ${fmtRemaining(tight.resetsAt, now)}`;
        return `
            <button type="button" class="ag-tray-account" data-tray-route="accounts">
                <span>${esc(state.clis[acc.cli].name)} · ${esc(acc.name)}</span>
                <span class="hk-figures ${acc.state === 'refused' || acc.state === 'signed-out' ? 'ag-warn-text' : 'ag-muted-text'}">${esc(summary)}</span>
            </button>
        `;
    }).join('');

    popover.innerHTML = `
        <div class="ag-tray-menu">
            <button type="button" class="ag-tray-item ag-tray-primary" data-tray-open>
                <span class="ag-tray-item-main">Open Agora</span>
            </button>
            <hr class="ag-tray-sep">
            ${needsHtml}
            <div class="ag-tray-section">Accounts</div>
            ${accountsHtml}
            <hr class="ag-tray-sep">
            <button type="button" class="ag-tray-item" data-tray-new>
                <span class="ag-tray-item-main">New session…</span>
            </button>
            <button type="button" class="ag-tray-item" data-tray-refresh>
                <span class="ag-tray-item-main">Refresh limits</span>
            </button>
            <hr class="ag-tray-sep">
            <button type="button" class="ag-tray-item ag-tray-danger" data-tray-quit>
                <span class="ag-tray-item-main">Quit${runningForQuit ? ` (${runningForQuit} running)` : ''}</span>
            </button>
        </div>
    `;

    popover.onclick = e => {
        const btn = e.target.closest('button');
        if (!btn) return;
        close(popover, 'pick');
        if (btn.hasAttribute('data-tray-open')) {
            say('Agora window brought to front');
        } else if (btn.hasAttribute('data-tray-jump')) {
            const sid = btn.dataset.trayJump;
            const route = btn.dataset.trayRoute || 'sessions';
            if (sid) actions.openSession(sid);
            else actions.navigate(route);
        } else if (btn.hasAttribute('data-tray-route')) {
            actions.navigate(btn.dataset.trayRoute);
        } else if (btn.hasAttribute('data-tray-switch-all')) {
            actions.switchAll(btn.dataset.traySwitchAll, 'acc-claude-personal');
        } else if (btn.hasAttribute('data-tray-new')) {
            actions.openNewSessionStub();
        } else if (btn.hasAttribute('data-tray-refresh')) {
            actions.refreshLimits();
        } else if (btn.hasAttribute('data-tray-quit')) {
            actions.requestQuit();
        }
    };
}
