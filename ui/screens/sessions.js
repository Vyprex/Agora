// Screen 1: Sessions & Session view (STATUS.md Part 1, §6.3, §7, §14).
// Renders both layout variants side by side via the prototype bar:
//   - Variant A ('split'): session list column beside the active session view
//   - Variant B ('list'): full-width sessions list drilling into a full-width session view

import { iconSvg } from '../house-kit/icons.js';
import { close, say } from '../house-kit/layers.js';
import { esc, fmtAgo, fmtClock, fmtNumber, fmtPercent, fmtRemaining, fmtTokens, stateLabel, stateTone } from '../format.js';

const expandedItems = new Set();
const expandedDiffs = new Set();
const composerDrafts = new Map();
const composerAttachments = new Map();

function attachmentsOf(sessionId) {
    if (!composerAttachments.has(sessionId)) composerAttachments.set(sessionId, []);
    return composerAttachments.get(sessionId);
}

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

    if (state.ui.layoutVariant === 'split') {
        renderSplitVariant(container, store, actions);
    } else {
        renderListVariant(container, store, actions);
    }
}

function filteredSessions(state) {
    const q = state.ui.sessionSearch.trim().toLowerCase();
    const cli = state.ui.sessionCliFilter;
    const st = state.ui.sessionStateFilter;
    return state.sessions.filter(s => {
        if (cli !== 'all' && s.cli !== cli) return false;
        if (st === 'attention' && !['waiting', 'stopped-limit'].includes(s.state) && !s.failedResume) return false;
        if (st === 'running' && !['starting', 'working', 'idle', 'in-terminal'].includes(s.state)) return false;
        if (st === 'ended' && s.state !== 'ended') return false;
        if (q) {
            const hay = `${s.title} ${s.repoLabel} ${s.folder} ${s.branch} ${s.model}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });
}

function groupSessions(list) {
    const groups = [
        { id: 'attention', label: 'Needs attention', items: [] },
        { id: 'active', label: 'Running & idle', items: [] },
        { id: 'ended', label: 'Ended today', items: [] },
    ];
    for (const s of list) {
        if (s.state === 'waiting' || s.state === 'stopped-limit' || s.failedResume) groups[0].items.push(s);
        else if (s.state === 'ended') groups[2].items.push(s);
        else groups[1].items.push(s);
    }
    return groups.filter(g => g.items.length > 0);
}

// --- Variant A: Split list + active session ------------------------------------------------------

function renderSplitVariant(container, store, actions) {
    const state = store.get();
    const accountsById = new Map(state.accounts.map(a => [a.id, a]));
    const activeCountdowns = new Map(state.countdowns.filter(c => c.active).map(c => [c.id, c]));
    const list = filteredSessions(state);
    const groups = groupSessions(list);
    const active = state.sessions.find(s => s.id === state.ui.activeSessionId) ?? state.sessions[0];

    container.innerHTML = `
        <div class="ag-split">
            <aside class="ag-session-pane" aria-label="Sessions">
                <div class="ag-pane-head">
                    <div class="ag-pane-title-row">
                        <h1 class="hk-heading">Sessions</h1>
                        <span class="hk-list-count">${state.sessions.length}</span>
                        <button type="button" class="hk-button small primary ag-push-end" id="btn-new-session">
                            ${iconSvg('add')}
                            New
                        </button>
                    </div>
                    <div class="hk-search small ag-pane-search">
                        ${iconSvg('search')}
                        <input type="search" id="session-search" placeholder="Filter sessions or folders" value="${esc(state.ui.sessionSearch)}">
                        <button type="button" class="hk-search-clear" id="session-search-clear" aria-label="Clear search">${iconSvg('close')}</button>
                    </div>
                    <div class="ag-pane-filters">
                        <hk-segmented class="hk-segmented" id="cli-filter" value="${esc(state.ui.sessionCliFilter)}">
                            <button type="button" data-value="all">All</button>
                            <button type="button" data-value="claude">Claude</button>
                            <button type="button" data-value="agy">agy</button>
                        </hk-segmented>
                    </div>
                </div>
                <div class="ag-pane-list hk-scroll" id="session-pane-list">
                    ${groups.length ? groups.map(g => `
                        <div class="ag-pane-group">
                            <div class="ag-pane-group-label">${esc(g.label)} <span class="hk-figures">${g.items.length}</span></div>
                            ${g.items.map(s => renderSessionListCard(s, s.id === active?.id, state, accountsById, activeCountdowns)).join('')}
                        </div>
                    `).join('') : `<div class="hk-empty"><p class="hk-note">No matching sessions.</p></div>`}
                </div>
            </aside>
            <section class="ag-detail-pane" id="session-detail-host"></section>
        </div>
    `;

    wireSessionListControls(container, store, actions);
    for (const btn of container.querySelectorAll('[data-select-session]')) {
        btn.addEventListener('click', () => {
            store.update(s => { s.ui.activeSessionId = btn.dataset.selectSession; });
        });
    }

    if (active) {
        renderSessionView(container.querySelector('#session-detail-host'), active, store, actions, { showBack: false });
    }
}

function renderSessionListCard(session, isSelected, state, accountsById, activeCountdowns) {
    const acc = accountsById.get(session.accountId);
    const cli = state.clis[session.cli];
    const tone = stateTone(session);
    const cd = session.countdownId ? activeCountdowns.get(session.countdownId) : null;
    const now = Date.now();
    let badgeText = stateLabel(session);
    if (cd) badgeText = `Switching in ${fmtRemaining(cd.endsAt, now)}`;
    else if (session.continueAtReset) badgeText = `Reset in ${fmtRemaining(session.continueAtReset.resetsAt, now)}`;
    else if (session.switchAtNextStop) badgeText = 'Switch queued';

    return `
        <button type="button" class="ag-session-item ${isSelected ? 'selected' : ''}" data-select-session="${esc(session.id)}" aria-current="${isSelected ? 'true' : 'false'}">
            <div class="ag-session-item-top">
                <span class="ag-state-dot tone-${tone}" aria-hidden="true"></span>
                <span class="ag-session-item-title">${esc(session.title)}</span>
            </div>
            <div class="ag-session-item-meta">
                <span class="ag-session-item-repo" title="${esc(session.folder)}">${esc(session.repoLabel)}</span>
            </div>
            <div class="ag-session-item-foot">
                <span class="ag-mini-tag">${esc(cli.name)} · ${esc(acc?.name ?? 'Unknown')}</span>
                <span class="ag-state-pill tone-${tone} hk-figures" data-live-session-badge="${esc(session.id)}">${esc(badgeText)}</span>
            </div>
        </button>
    `;
}

// --- Variant B: Full-width Sessions list -> Session view -----------------------------------------

function renderListVariant(container, store, actions) {
    const state = store.get();
    const openId = state.ui.listOpenSessionId;
    if (openId) {
        const session = state.sessions.find(s => s.id === openId);
        if (session) {
            container.innerHTML = `<section class="ag-detail-full" id="session-detail-host"></section>`;
            renderSessionView(container.querySelector('#session-detail-host'), session, store, actions, { showBack: true });
            return;
        }
    }

    const accountsById = new Map(state.accounts.map(a => [a.id, a]));
    const activeCountdowns = new Map(state.countdowns.filter(c => c.active).map(c => [c.id, c]));
    const list = filteredSessions(state);
    const now = Date.now();
    const attentionCount = state.sessions.filter(s => s.state === 'waiting' || s.state === 'stopped-limit' || s.failedResume).length;

    container.innerHTML = `
        <section class="ag-page">
            <div class="hk-list-top">
                <div class="hk-list-title">
                    <h1 class="hk-title">Sessions</h1>
                    <span class="hk-list-count">${list.length}</span>
                    ${attentionCount ? `
                        <div class="hk-state warn">
                            ${iconSvg('fault')}
                            <span class="hk-state-text">${attentionCount} ${attentionCount === 1 ? 'session needs' : 'sessions need'} attention</span>
                        </div>
                    ` : ''}
                    <button type="button" class="hk-button primary ag-push-end" id="btn-new-session">
                        ${iconSvg('add')}
                        New session
                    </button>
                </div>
                <div class="hk-list-tools">
                    <div class="hk-search small hk-fill">
                        ${iconSvg('search')}
                        <input type="search" id="session-search" placeholder="Search title, folder, branch or model" value="${esc(state.ui.sessionSearch)}">
                        <button type="button" class="hk-search-clear" id="session-search-clear" aria-label="Clear search">${iconSvg('close')}</button>
                    </div>
                    <hk-segmented class="hk-segmented" id="cli-filter" value="${esc(state.ui.sessionCliFilter)}">
                        <button type="button" data-value="all">All CLIs</button>
                        <button type="button" data-value="claude">Claude Code</button>
                        <button type="button" data-value="agy">agy</button>
                    </hk-segmented>
                    <hk-segmented class="hk-segmented" id="state-filter" value="${esc(state.ui.sessionStateFilter)}">
                        <button type="button" data-value="all">All</button>
                        <button type="button" data-value="attention">Needs attention</button>
                        <button type="button" data-value="running">Running</button>
                        <button type="button" data-value="ended">Ended</button>
                    </hk-segmented>
                </div>
            </div>

            <div class="hk-list ag-sessions-table">
                <div class="hk-list-head ag-sessions-grid">
                    <span>Session</span>
                    <span>Account</span>
                    <span>Model</span>
                    <span>State</span>
                    <span class="hk-end">Context</span>
                    <span class="hk-end">Updated</span>
                </div>
                ${list.length ? list.map(s => {
                    const acc = accountsById.get(s.accountId);
                    const cli = state.clis[s.cli];
                    const tone = stateTone(s);
                    const cd = s.countdownId ? activeCountdowns.get(s.countdownId) : null;
                    let badgeText = stateLabel(s);
                    if (cd) badgeText = `Switching in ${fmtRemaining(cd.endsAt, now)}`;
                    else if (s.continueAtReset) badgeText = `Reset in ${fmtRemaining(s.continueAtReset.resetsAt, now)}`;
                    const pct = Math.round((s.contextUsed / s.contextMax) * 100);
                    return `
                        <div class="hk-row ag-sessions-grid ag-session-table-row" data-open-list-session="${esc(s.id)}" tabindex="0" role="button">
                            <div class="hk-row-main">
                                <span class="ag-state-dot tone-${tone}" aria-hidden="true"></span>
                                <div class="hk-row-text">
                                    <span class="ag-row-title-link">${esc(s.title)}</span>
                                    <span class="hk-note" title="${esc(s.folder)}">${esc(s.repoLabel)} · ${esc(s.branch)}</span>
                                </div>
                            </div>
                            <span class="ag-cell-text">${esc(cli.name)} · ${esc(acc?.name ?? 'Unknown')}</span>
                            <span class="ag-cell-text">
                                ${esc(modelShortName(state, s))}
                                ${s.modelChangedByCli ? '<span class="hk-badge small warn" title="Model changed by CLI">Fallback</span>' : ''}
                            </span>
                            <span><span class="ag-state-pill tone-${tone} hk-figures" data-live-session-badge="${esc(s.id)}">${esc(badgeText)}</span></span>
                            <span class="hk-end hk-figures ag-cell-muted">${pct}%</span>
                            <span class="hk-end hk-figures ag-cell-faint">${esc(fmtAgo(s.updatedAt, now))}</span>
                        </div>
                    `;
                }).join('') : `<div class="hk-empty"><p class="hk-note">No sessions match these filters.</p></div>`}
            </div>
        </section>
    `;

    wireSessionListControls(container, store, actions);
    for (const row of container.querySelectorAll('[data-open-list-session]')) {
        const open = () => store.update(s => {
            s.ui.activeSessionId = row.dataset.openListSession;
            s.ui.listOpenSessionId = row.dataset.openListSession;
        });
        row.addEventListener('click', open);
        row.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    }
}

function wireSessionListControls(container, store, actions) {
    container.querySelector('#btn-new-session')?.addEventListener('click', () => actions.openNewSessionStub());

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

    container.querySelector('#cli-filter')?.addEventListener('change', e => {
        store.update(s => { s.ui.sessionCliFilter = e.detail.value; });
    });
    container.querySelector('#state-filter')?.addEventListener('change', e => {
        store.update(s => { s.ui.sessionStateFilter = e.detail.value; });
    });
}

function modelShortName(state, session) {
    const acc = state.accounts.find(a => a.id === session.accountId);
    const fromOffer = acc?.offer.models.find(m => m.id === session.model)?.label;
    if (fromOffer) return fromOffer;
    for (const a of state.accounts) {
        const found = a.offer.models.find(m => m.id === session.model)?.label;
        if (found) return found;
    }
    return session.model;
}

// --- Session View (shared by Variant A and Variant B, identical across CLIs) ---------------------

function renderSessionView(host, session, store, actions, { showBack }) {
    const state = store.get();
    const cli = state.clis[session.cli];
    const acc = state.accounts.find(a => a.id === session.accountId);
    const otherAccounts = state.accounts.filter(a => a.cli === session.cli && a.id !== session.accountId);
    const firstReadyOther = otherAccounts.find(a => a.state === 'ready');
    const countdown = session.countdownId ? state.countdowns.find(c => c.id === session.countdownId && c.active) : null;
    const now = Date.now();
    const tone = stateTone(session);
    const takesCommands = !['ended', 'in-terminal', 'stopped-restart'].includes(session.state);
    const contextRatio = Math.min(1, session.contextUsed / session.contextMax);
    const offerModels = acc?.offer.models ?? [];
    const currentModelObj = offerModels.find(m => m.id === session.model) ?? offerModels[0];
    const efforts = currentModelObj?.efforts ?? ['low', 'medium', 'high'];
    const modes = acc?.offer.modes ?? ['default', 'plan'];
    const draft = composerDrafts.get(session.id) ?? '';
    const attached = attachmentsOf(session.id);

    const stoppedSameAccount = state.sessions.filter(
        s => s.state === 'stopped-limit' && s.accountId === session.accountId
    );
    const sharedCdCount = countdown
        ? state.sessions.filter(s => s.countdownId === countdown.id && !s.exemptFromAutomations).length
        : 0;

    // Limit strip: show up to 2 key windows for this account, clock-anchored reset + pace.
    const limitStripHtml = acc ? renderAccountLimitStrip(acc, now) : '';

    // Notice bars for session states & automations
    const noticesHtml = renderSessionNotices({
        session, state, acc, cli, firstReadyOther, countdown, sharedCdCount, stoppedSameAccount, now,
    });

    // Background work strip
    const bgHtml = session.backgroundTasks.length ? `
        <div class="ag-bg-strip" aria-label="Running background work">
            <span class="ag-bg-label">${iconSvg('syncing')} Background work (${session.backgroundTasks.length})</span>
            <div class="ag-bg-items">
                ${session.backgroundTasks.map(t => `
                    <div class="ag-bg-chip">
                        <span class="ag-bg-kind">${esc(t.kind)}</span>
                        <span class="ag-bg-text" title="${esc(t.label)}">${esc(t.label)}</span>
                        <span class="hk-note hk-figures">${esc(fmtAgo(t.startedAt, now))}</span>
                        <button type="button" class="hk-button small quiet" data-stop-bg="${esc(t.id)}">Stop</button>
                    </div>
                `).join('')}
            </div>
        </div>
    ` : '';

    const streamHtml = session.items.map(item => renderStreamItem(item, session, cli, now)).filter(Boolean).join('');

    host.innerHTML = `
        <div class="ag-session-shell">
            <header class="ag-session-header">
                <div class="ag-session-head-row">
                    ${showBack ? `
                        <button type="button" class="hk-button small quiet" id="btn-back-sessions">
                            ${iconSvg('back')}
                            Sessions
                        </button>
                        <button type="button" class="hk-button small" data-menu="quick-switch-session-menu">
                            Switch session
                            ${iconSvg('opens-here')}
                        </button>
                    ` : ''}
                    <div class="ag-session-title-wrap">
                        <div class="ag-session-title-line">
                            <h1 class="ag-session-title">${esc(session.title)}</h1>
                            <span class="ag-state-pill tone-${tone}">${esc(stateLabel(session))}</span>
                            ${session.previousAccounts.length ? `<span class="hk-badge small seen" title="Switched ${session.previousAccounts.length} times">Switched ×${session.previousAccounts.length}</span>` : ''}
                        </div>
                        <div class="ag-session-path-line">
                            <span class="ag-folder-path" title="${esc(session.folder)}">${esc(session.folder)}</span>
                            <span class="hk-note">· ${esc(session.branch)} · ${esc(session.pc)}</span>
                        </div>
                    </div>
                    <div class="ag-session-head-actions">
                        ${session.state === 'working' ? `
                            <button type="button" class="hk-button small" id="btn-interrupt">
                                ${iconSvg('pause')}
                                Interrupt
                            </button>
                        ` : ''}
                        ${session.state === 'in-terminal' ? `
                            <button type="button" class="hk-button small primary" id="btn-resume-here">
                                ${iconSvg('resume')}
                                Resume here
                            </button>
                        ` : session.state === 'ended' && !session.failedResume && !session.signedOutError ? `
                            <button type="button" class="hk-button small primary" id="btn-resume-ended">
                                ${iconSvg('resume')}
                                Resume
                            </button>
                        ` : `
                            <button type="button" class="hk-button small" id="btn-switch-account" ${takesCommands ? '' : 'disabled'}>
                                ${iconSvg('switch-mode')}
                                ${session.state === 'working' ? 'Switch at next stop…' : 'Switch…'}
                            </button>
                            <button type="button" class="hk-button small" id="btn-open-cli" ${session.state === 'working' ? 'disabled title="Wait for a stopping point or interrupt first"' : ''}>
                                ${iconSvg('leaves-app')}
                                Open in the real CLI
                            </button>
                        `}
                    </div>
                </div>

                <div class="ag-session-controls-row">
                    <div class="ag-control-chip-group">
                        <span class="ag-account-pill">
                            <strong>${esc(cli.name)}</strong> · ${esc(acc?.name ?? 'Unknown')}
                            ${acc?.plan ? `<span class="hk-note">${esc(acc.plan)}</span>` : ''}
                        </span>

                        <button type="button" class="hk-button small" data-menu="model-menu" ${takesCommands ? '' : 'disabled'}>
                            <span>${esc(modelShortName(state, session))}</span>
                            ${iconSvg('opens-here')}
                        </button>
                        ${session.modelChangedByCli ? `
                            <span class="hk-badge small warn" title="${esc(session.modelChangeNote)}">Changed by CLI</span>
                        ` : ''}

                        <button type="button" class="hk-button small" data-menu="effort-menu" ${takesCommands ? '' : 'disabled'}>
                            <span>Effort: ${esc(session.effort)}</span>
                            ${iconSvg('opens-here')}
                        </button>

                        <button type="button" class="hk-button small" data-menu="mode-menu" ${takesCommands ? '' : 'disabled'}>
                            <span>Mode: ${esc(session.permissionMode)}</span>
                            ${iconSvg('opens-here')}
                        </button>
                    </div>

                    <div class="ag-control-right-group">
                        <div class="ag-context-meter" title="${fmtNumber(session.contextUsed)} of ${fmtNumber(session.contextMax)} tokens · ${fmtPercent(session.cacheShare)} read from cache">
                            <span class="hk-note hk-figures">Context ${fmtTokens(session.contextUsed)} / ${fmtTokens(session.contextMax)} · ${fmtPercent(session.cacheShare)} cached</span>
                            <span class="hk-progress ag-mini-progress"><span style="--value: ${contextRatio.toFixed(3)}"></span></span>
                        </div>

                        <label class="ag-exempt-toggle" title="Exempt this session from automatic switching and reset continuation">
                            <span class="hk-note">Automations</span>
                            <hk-switch class="hk-switch" id="auto-switch" ${session.exemptFromAutomations ? '' : 'checked'} label="Allow automations on this session"></hk-switch>
                        </label>

                        <hk-segmented class="hk-segmented" id="verbosity-control" value="${esc(session.verbosity)}" aria-label="Session verbosity">
                            <button type="button" data-value="quiet">Quiet</button>
                            <button type="button" data-value="standard">Standard</button>
                            <button type="button" data-value="full">Full</button>
                        </hk-segmented>
                    </div>
                </div>

                ${limitStripHtml}
            </header>

            ${noticesHtml ? `<div class="ag-notices-stack">${noticesHtml}</div>` : ''}
            ${bgHtml}

            <div class="ag-stream hk-scroll" id="session-stream">
                <div class="ag-stream-inner">
                    ${streamHtml}
                </div>
            </div>

            ${renderComposer(session, cli, acc, takesCommands, draft, attached)}
        </div>

        <hk-menu id="model-menu" class="hk-menu" label="Model" value="${esc(session.model)}">
            ${offerModels.map(m => `<button type="button" data-value="${esc(m.id)}">${esc(m.label)}</button>`).join('')}
        </hk-menu>
        <hk-menu id="effort-menu" class="hk-menu" label="Effort" value="${esc(session.effort)}">
            ${efforts.map(ef => `<button type="button" data-value="${esc(ef)}">${esc(ef)}</button>`).join('')}
        </hk-menu>
        <hk-menu id="mode-menu" class="hk-menu" label="Permission mode" value="${esc(session.permissionMode)}">
            ${modes.map(md => `<button type="button" data-value="${esc(md)}">${esc(md)}</button>`).join('')}
        </hk-menu>
        ${showBack ? `
            <hk-menu id="quick-switch-session-menu" class="hk-menu" label="Switch session" value="${esc(session.id)}">
                ${state.sessions.map(s => `<button type="button" data-value="${esc(s.id)}">${esc(s.title)}</button>`).join('')}
            </hk-menu>
        ` : ''}
    `;

    wireSessionViewEvents(host, session, store, actions);
}

function renderAccountLimitStrip(acc, now) {
    const stale = now - acc.lastReadAt > 60 * 60_000;
    const windows = acc.limits.slice(0, 2);
    return `
        <div class="ag-limit-strip" data-account-limit="${esc(acc.id)}">
            <div class="ag-limit-windows">
                ${windows.map(w => `
                    <div class="ag-limit-cell">
                        <span class="ag-limit-name">${esc(w.label)}</span>
                        <span class="hk-progress ${w.state === 'refused' ? 'halted' : ''} ag-limit-bar">
                            <span style="--value: ${Math.min(1, w.used).toFixed(3)}"></span>
                        </span>
                        <span class="hk-figures ${w.state === 'refused' ? 'ag-warn-text' : ''}">${fmtPercent(w.used)}</span>
                        <span class="hk-note hk-figures" data-live-reset="${w.resetsAt}">resets in ${esc(fmtRemaining(w.resetsAt, now))}</span>
                        ${w.pace ? `<span class="hk-note ag-limit-pace">· ${esc(w.pace)}</span>` : ''}
                    </div>
                `).join('')}
            </div>
            <span class="hk-note hk-figures ${stale ? 'ag-warn-text' : ''}" title="Last read on ${esc(acc.lastReadPc)}">
                Read ${esc(fmtAgo(acc.lastReadAt, now))}${acc.lastReadPc !== 'Desktop' ? ` (${esc(acc.lastReadPc)})` : ''}
            </span>
        </div>
    `;
}

function renderSessionNotices({ session, state, acc, firstReadyOther, countdown, sharedCdCount, stoppedSameAccount, now }) {
    const parts = [];

    if (session.signedOutError) {
        parts.push(`
            <div class="hk-notice warn">
                ${iconSvg('fault')}
                <span class="hk-notice-text">${esc(session.signedOutError)}</span>
                <button type="button" class="hk-button small tint" data-action="sign-in-again">Sign in through CLI</button>
            </div>
        `);
    }

    if (session.failedResume) {
        const prevAcc = state.accounts.find(a => a.id === session.failedResume.fromAccountId);
        parts.push(`
            <div class="hk-notice warn">
                ${iconSvg('fault')}
                <span class="hk-notice-text">
                    <strong>Resume failed on ${esc(acc?.name ?? 'new account')}:</strong> ${esc(session.failedResume.error)}
                    ${session.failedResume.automationsPaused ? ' Automations paused for this session until you act.' : ''}
                </span>
                <button type="button" class="hk-button small tint" data-action="switch-back" ${prevAcc?.state === 'ready' ? '' : 'disabled title="Previous account has no room right now"'}>
                    Switch back to ${esc(prevAcc?.name ?? 'previous')}
                </button>
                <button type="button" class="hk-button small tint" data-action="start-fresh">Fresh session</button>
                <button type="button" class="hk-button small tint" data-action="open-cli">Open in the real CLI</button>
            </div>
        `);
    }

    if (session.state === 'in-terminal') {
        parts.push(`
            <div class="hk-notice">
                ${iconSvg('leaves-app')}
                <span class="hk-notice-text">
                    Running in your terminal — this view takes no commands while handed over.
                    ${session.terminalStillRunning ? ' The CLI record shows it is still active there.' : ''}
                </span>
                <button type="button" class="hk-button small tint" data-action="resume-here">Resume here</button>
            </div>
        `);
    }

    if (session.state === 'stopped-limit') {
        if (countdown && !session.exemptFromAutomations) {
            const targetAcc = state.accounts.find(a => a.id === countdown.toAccountId);
            const remMs = Math.max(0, countdown.endsAt - now);
            const progress = Math.max(0, Math.min(1, 1 - remMs / countdown.durationMs));
            parts.push(`
                <div class="hk-notice warn" data-live-countdown="${esc(countdown.id)}">
                    ${iconSvg('waiting')}
                    <span class="hk-notice-text">
                        <strong>Switching ${sharedCdCount > 1 ? `${sharedCdCount} sessions` : 'this session'} to ${esc(targetAcc?.name ?? 'next account')}</strong>
                        in <span class="hk-figures" data-countdown-sec="${esc(countdown.id)}">${esc(fmtRemaining(countdown.endsAt, now))}</span>
                        (automation on ${esc(state.clis[session.cli].name)}).
                    </span>
                    <span class="hk-progress halted"><span data-countdown-bar="${esc(countdown.id)}" style="--value: ${progress.toFixed(3)}"></span></span>
                    <button type="button" class="hk-button small tint" data-action="cancel-countdown">Cancel</button>
                    <button type="button" class="hk-button small primary" data-action="switch-and-continue">Switch now</button>
                </div>
            `);
        } else if (session.continueAtReset) {
            const resetAcc = state.accounts.find(a => a.id === session.continueAtReset.accountId);
            parts.push(`
                <div class="hk-notice">
                    ${iconSvg('waiting')}
                    <span class="hk-notice-text">
                        <strong>Continue at reset queued</strong> on ${esc(resetAcc?.name ?? 'account')}
                        (resets in <span class="hk-figures" data-live-reset="${session.continueAtReset.resetsAt}">${esc(fmtRemaining(session.continueAtReset.resetsAt, now))}</span>
                        — reads the account first, then sends Continue once).
                    </span>
                    <button type="button" class="hk-button small tint" data-action="cancel-reset-continue">Cancel</button>
                </div>
            `);
        } else if (firstReadyOther) {
            parts.push(`
                <div class="hk-notice warn">
                    ${iconSvg('fault')}
                    <span class="hk-notice-text">
                        ${esc(session.limitReason || `${acc?.name ?? 'Account'} reached its limit.`)}
                    </span>
                    <button type="button" class="hk-button small primary" data-action="switch-and-continue">Switch and continue to ${esc(firstReadyOther.name)}</button>
                    <button type="button" class="hk-button small tint" data-action="switch-only">Switch only</button>
                    ${stoppedSameAccount.length > 1 ? `
                        <button type="button" class="hk-button small tint" data-action="switch-all">Switch all (${stoppedSameAccount.length})</button>
                    ` : ''}
                </div>
            `);
        } else {
            const cliAccounts = state.accounts.filter(a => a.cli === session.cli);
            const earliest = cliAccounts
                .filter(a => a.refusedUntil)
                .sort((a, b) => a.refusedUntil - b.refusedUntil)[0] ?? acc;
            const resetAt = earliest?.refusedUntil ?? (now + 90 * 60_000);
            parts.push(`
                <div class="hk-notice warn">
                    ${iconSvg('fault')}
                    <span class="hk-notice-text">
                        Every ${esc(state.clis[session.cli].name)} account is refused. Earliest reset: <strong>${esc(earliest?.name ?? 'account')}</strong> in <span class="hk-figures" data-live-reset="${resetAt}">${esc(fmtRemaining(resetAt, now))}</span>.
                    </span>
                    <button type="button" class="hk-button small tint" data-action="remind-reset">Remind me at reset</button>
                    <button type="button" class="hk-button small primary" data-action="queue-continue-reset">Continue at reset</button>
                </div>
            `);
        }
    }

    if (session.switchAtNextStop) {
        const targetAcc = state.accounts.find(a => a.id === session.switchAtNextStop.toAccountId);
        parts.push(`
            <div class="hk-notice">
                ${iconSvg('switch-mode')}
                <span class="hk-notice-text">
                    <strong>Switch at next stop</strong> to ${esc(targetAcc?.name ?? 'account')} — ${esc(session.switchAtNextStop.note)}.
                </span>
                <button type="button" class="hk-button small tint" data-action="cancel-next-stop">Cancel</button>
            </div>
        `);
    }

    if (session.lacksAfterSwitch?.length) {
        parts.push(`
            <div class="hk-notice">
                ${iconSvg('info')}
                <span class="hk-notice-text">
                    Not available on ${esc(acc?.name ?? 'this account')}: ${esc(session.lacksAfterSwitch.join(', '))}.
                </span>
            </div>
        `);
    }

    return parts.join('');
}

// --- Stream items (react live to Quiet / Standard / Full verbosity) ------------------------------

function renderStreamItem(item, session, cli, now) {
    const v = session.verbosity; // 'quiet' | 'standard' | 'full'

    if (item.kind === 'user') {
        return `
            <article class="ag-msg ag-msg-user">
                <div class="ag-msg-meta">
                    <span class="ag-msg-who">You</span>
                    <span class="hk-note hk-figures">${esc(fmtClock(item.time))}</span>
                    ${cli.supportsRewind && item.rewindable ? `
                        <button type="button" class="hk-button small quiet ag-msg-rewind" data-rewind-to="${esc(item.id)}">
                            ${iconSvg('reset')}
                            Rewind here
                        </button>
                    ` : ''}
                </div>
                <div class="ag-msg-body">${esc(item.text)}</div>
                ${item.files?.length ? `
                    <div class="ag-file-refs">
                        ${item.files.map(f => `<span class="ag-file-pill">@${esc(f)}</span>`).join('')}
                    </div>
                ` : ''}
                ${item.images?.length ? `
                    <div class="ag-file-refs">
                        ${item.images.map(img => `<span class="ag-file-pill">${iconSvg('view-cards')} ${esc(img)}</span>`).join('')}
                    </div>
                ` : ''}
            </article>
        `;
    }

    if (item.kind === 'assistant') {
        const tok = item.turnTokens;
        return `
            <article class="ag-msg ag-msg-assistant ${item.streaming ? 'streaming' : ''}">
                <div class="ag-msg-meta">
                    <span class="ag-msg-who">${esc(cli.name)}</span>
                    <span class="hk-note hk-figures">${esc(fmtClock(item.time))}</span>
                    ${item.streaming ? '<span class="hk-badge small">Streaming</span>' : ''}
                    ${tok && (tok.input || tok.output) ? `
                        <span class="hk-note hk-figures ag-push-end">${fmtTokens(tok.input)} in · ${fmtTokens(tok.output)} out · ${fmtTokens(tok.cacheRead)} cached</span>
                    ` : ''}
                    ${cli.supportsRewind && item.rewindable ? `
                        <button type="button" class="hk-button small quiet ag-msg-rewind" data-rewind-to="${esc(item.id)}">
                            ${iconSvg('reset')}
                            Rewind here
                        </button>
                    ` : ''}
                </div>
                <div class="ag-msg-body">${esc(item.text)}</div>
            </article>
        `;
    }

    if (item.kind === 'thinking') {
        if (v === 'quiet') return '';
        const open = v === 'full' || expandedItems.has(item.id);
        return `
            <div class="ag-fold-card ag-thinking ${open ? 'open' : ''}">
                <button type="button" class="ag-fold-head" data-toggle-item="${esc(item.id)}" aria-expanded="${open}">
                    <span class="ag-fold-chevron">${iconSvg(open ? 'opens-here' : 'opens-screen')}</span>
                    <span class="ag-fold-title">Thinking</span>
                    <span class="ag-fold-summary">${esc(item.summary)}</span>
                </button>
                ${open ? `<div class="ag-fold-body ag-thinking-body">${esc(item.text)}</div>` : ''}
            </div>
        `;
    }

    if (item.kind === 'plan') {
        const doneCount = item.steps.filter(st => st.done).length;
        return `
            <div class="ag-plan-card">
                <div class="ag-plan-head">
                    <span class="ag-fold-title">${esc(item.title)}</span>
                    <span class="hk-note hk-figures">${doneCount} / ${item.steps.length} done</span>
                </div>
                <ul class="ag-plan-steps">
                    ${item.steps.map(st => `
                        <li class="${st.done ? 'done' : ''}">
                            <span class="ag-step-icon">${iconSvg(st.done ? 'done' : 'waiting')}</span>
                            <span>${esc(st.text)}</span>
                        </li>
                    `).join('')}
                </ul>
            </div>
        `;
    }

    if (item.kind === 'tool') {
        const open = v === 'full' || expandedItems.has(item.id);
        if (v === 'quiet' && !expandedItems.has(item.id)) {
            return `
                <button type="button" class="ag-quiet-line" data-toggle-item="${esc(item.id)}">
                    ${iconSvg(item.status === 'running' ? 'syncing' : 'done')}
                    <span><strong>${esc(item.name)}</strong> ${esc(item.arg)}</span>
                    <span class="hk-note hk-figures ag-push-end">${esc(item.duration)}</span>
                </button>
            `;
        }
        return `
            <div class="ag-fold-card ag-tool ${open ? 'open' : ''}">
                <button type="button" class="ag-fold-head" data-toggle-item="${esc(item.id)}" aria-expanded="${open}">
                    <span class="ag-fold-chevron">${iconSvg(open ? 'opens-here' : 'opens-screen')}</span>
                    <span class="ag-tool-name">${esc(item.name)}</span>
                    <span class="ag-fold-summary ag-mono">${esc(item.arg)}</span>
                    <span class="hk-note hk-figures ag-push-end">${esc(item.duration)}</span>
                </button>
                ${open ? `
                    <div class="ag-fold-body">
                        <div class="ag-code-label">Input</div>
                        <pre class="ag-code-block">${esc(item.input)}</pre>
                        <div class="ag-code-label">Output</div>
                        <pre class="ag-code-block ag-code-scroll">${esc(item.output)}</pre>
                    </div>
                ` : ''}
            </div>
        `;
    }

    if (item.kind === 'subagent') {
        const open = v === 'full' || expandedItems.has(item.id);
        if (v === 'quiet' && !expandedItems.has(item.id)) {
            return `
                <button type="button" class="ag-quiet-line" data-toggle-item="${esc(item.id)}">
                    ${iconSvg('done')}
                    <span><strong>Subagent · ${esc(item.role)}</strong> — ${esc(item.summary)}</span>
                    <span class="hk-note hk-figures ag-push-end">${esc(item.duration)}</span>
                </button>
            `;
        }
        return `
            <div class="ag-fold-card ag-subagent ${open ? 'open' : ''}">
                <button type="button" class="ag-fold-head" data-toggle-item="${esc(item.id)}" aria-expanded="${open}">
                    <span class="ag-fold-chevron">${iconSvg(open ? 'opens-here' : 'opens-screen')}</span>
                    <span class="hk-badge small">Subagent</span>
                    <span class="ag-fold-title">${esc(item.role)}</span>
                    <span class="ag-fold-summary">${esc(item.summary)}</span>
                    <span class="hk-note hk-figures ag-push-end">${item.steps.length} calls · ${esc(item.duration)}</span>
                </button>
                ${open ? `
                    <div class="ag-fold-body">
                        <div class="hk-note ag-subagent-prompt">Task: ${esc(item.prompt)}</div>
                        <div class="ag-subagent-steps">
                            ${item.steps.map(st => `
                                <div class="ag-subagent-step">
                                    <span class="ag-tool-name">${esc(st.tool)}</span>
                                    <span class="ag-mono">${esc(st.arg)}</span>
                                    <span class="hk-note">${esc(st.result)}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                ` : ''}
            </div>
        `;
    }

    if (item.kind === 'diff') {
        if (v === 'quiet' && !expandedItems.has(item.id)) {
            return `
                <button type="button" class="ag-quiet-line" data-toggle-item="${esc(item.id)}">
                    ${iconSvg('edit')}
                    <span>Edited <strong>${esc(item.file)}</strong></span>
                    <span class="hk-figures ag-diff-stats ag-push-end"><span class="ag-good-text">+${item.added}</span> <span class="ag-danger-text">−${item.removed}</span></span>
                </button>
            `;
        }
        const showAll = v === 'full' || expandedDiffs.has(item.id) || item.lines.length <= 14;
        const shownLines = showAll ? item.lines : item.lines.slice(0, 14);
        return `
            <div class="ag-diff-card">
                <div class="ag-diff-head">
                    <span class="ag-mono">${esc(item.file)}</span>
                    <span class="hk-figures ag-diff-stats ag-push-end">
                        <span class="ag-good-text">+${item.added}</span>
                        <span class="ag-danger-text">−${item.removed}</span>
                    </span>
                </div>
                <pre class="ag-diff-body">${shownLines.map(line => {
                    const cls = line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : line.startsWith('@@') ? 'hunk' : '';
                    return `<span class="ag-diff-line ${cls}">${esc(line)}</span>`;
                }).join('\n')}</pre>
                ${item.lines.length > 14 && v !== 'full' ? `
                    <button type="button" class="hk-button small quiet ag-diff-more" data-toggle-diff="${esc(item.id)}">
                        ${showAll ? 'Collapse diff' : `Show all ${item.lines.length} lines`}
                    </button>
                ` : ''}
            </div>
        `;
    }

    if (item.kind === 'compaction') {
        return `
            <div class="ag-divider-event">
                <span class="ag-divider-line"></span>
                <span class="ag-divider-pill hk-figures">Compacted context · ${fmtTokens(item.beforeTokens)} → ${fmtTokens(item.afterTokens)} · ${esc(fmtClock(item.time))}</span>
                <span class="ag-divider-line"></span>
            </div>
        `;
    }

    if (item.kind === 'switch') {
        return `
            <div class="ag-divider-event ag-divider-switch">
                <span class="ag-divider-line"></span>
                <span class="ag-divider-pill">
                    ${iconSvg('switch-mode')}
                    Switched ${esc(item.from)} → ${esc(item.to)} · ${esc(item.reason)} · ${esc(fmtClock(item.time))}
                    ${item.automatic ? '<span class="hk-badge small">Auto</span>' : ''}
                </span>
                <span class="ag-divider-line"></span>
            </div>
        `;
    }

    if (item.kind === 'unknown') {
        if (v !== 'full') return '';
        return `
            <div class="ag-unknown-card">
                <div class="ag-unknown-head">
                    <span class="hk-badge small warn">Unknown CLI event</span>
                    <span class="ag-mono">${esc(item.eventType)}</span>
                    <span class="hk-note hk-figures ag-push-end">${esc(fmtClock(item.time))}</span>
                </div>
                <pre class="ag-code-block">${esc(item.raw)}</pre>
            </div>
        `;
    }

    if (item.kind === 'permission') {
        if (item.resolved) {
            return `
                <div class="ag-resolved-inline">
                    ${iconSvg(item.resolved === 'denied' ? 'close' : 'done')}
                    <span>Permission ${esc(item.resolved)}: <strong>${esc(item.summary)}</strong></span>
                </div>
            `;
        }
        return `
            <div class="ag-inline-card ag-permission-card" role="region" aria-label="Permission request">
                <div class="ag-inline-card-head">
                    <span class="hk-badge warn">Permission needed</span>
                    <span class="ag-fold-title">${esc(item.tool)} · ${esc(item.summary)}</span>
                </div>
                <pre class="ag-code-block">${esc(item.detail)}</pre>
                <div class="ag-inline-card-actions">
                    <button type="button" class="hk-button small primary" data-perm-id="${esc(item.id)}" data-perm-act="allowed once">Allow once</button>
                    <button type="button" class="hk-button small" data-perm-id="${esc(item.id)}" data-perm-act="always allowed" title="${esc(item.suggestedRule)}">
                        Always allow this rule
                    </button>
                    <button type="button" class="hk-button small danger" data-perm-id="${esc(item.id)}" data-perm-act="denied">Deny</button>
                    <span class="hk-note ag-push-end">${esc(item.suggestedRule)}</span>
                </div>
            </div>
        `;
    }

    if (item.kind === 'question') {
        if (item.answered) {
            return `
                <div class="ag-resolved-inline">
                    ${iconSvg('done')}
                    <span>Answered: <strong>${esc(item.answered)}</strong></span>
                </div>
            `;
        }
        return `
            <div class="ag-inline-card ag-question-card" role="region" aria-label="Question from session">
                <div class="ag-inline-card-head">
                    <span class="hk-badge warn">Waiting on your answer</span>
                    <span class="ag-fold-title">${esc(item.prompt)}</span>
                </div>
                <div class="hk-answers">
                    ${item.options.map(opt => `
                        <button type="button" class="hk-answer" data-question-id="${esc(item.id)}" data-answer-label="${esc(opt.label)}">
                            <span>${esc(opt.label)}</span>
                            <span class="hk-note">${esc(opt.detail)}</span>
                        </button>
                    `).join('')}
                    ${item.allowOwn ? `
                        <div class="hk-answer hk-own">
                            <span>Own answer</span>
                            <input type="text" class="ag-own-input" id="own-answer-${esc(item.id)}" placeholder="Type another answer…">
                            <button type="button" class="hk-button small primary" data-question-own="${esc(item.id)}">Send</button>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }

    return '';
}

// --- Composer (message box with queued message, / commands, @ files, images) ---------------------

function renderComposer(session, cli, acc, takesCommands, draft, attached) {
    const commands = acc?.offer.commands ?? [];
    const files = session.filesInFolder ?? [];
    const slashMatch = draft.startsWith('/') ? draft.split(/\s/)[0].toLowerCase() : null;
    const matchingCommands = slashMatch
        ? commands.filter(c => c.name.toLowerCase().startsWith(slashMatch))
        : [];
    const atMatch = /(?:^|\s)@([^\s]*)$/.exec(draft);
    const matchingFiles = atMatch
        ? files.filter(f => f.toLowerCase().includes(atMatch[1].toLowerCase()))
        : [];

    const queuedHtml = session.queuedMessage ? `
        <div class="ag-queued-banner">
            <span class="hk-badge small">Queued</span>
            <span class="ag-queued-text">${esc(session.queuedMessage.text)}</span>
            <button type="button" class="hk-button small primary" id="btn-send-now">Send now</button>
            <button type="button" class="hk-button small quiet" id="btn-take-back">Take back to box</button>
        </div>
    ` : '';

    const slashPopup = slashMatch ? `
        <div class="ag-composer-suggest" role="listbox" aria-label="Slash commands and skills">
            ${matchingCommands.length ? matchingCommands.map(c => `
                <button type="button" class="ag-suggest-row" data-pick-command="${esc(c.name)}">
                    <span class="ag-mono">${esc(c.name)}</span>
                    <span class="hk-note">${esc(c.desc)}</span>
                </button>
            `).join('') : `
                <div class="ag-suggest-warn">
                    ${iconSvg('fault')}
                    <span><strong>${esc(slashMatch)}</strong> is not in ${esc(cli.name)}'s structured-mode command list. Use <strong>Open in the real CLI</strong> for terminal-only commands.</span>
                </div>
            `}
        </div>
    ` : '';

    const atPopup = !slashMatch && atMatch ? `
        <div class="ag-composer-suggest" role="listbox" aria-label="Files in session folder">
            ${matchingFiles.length ? matchingFiles.map(f => `
                <button type="button" class="ag-suggest-row" data-pick-file="${esc(f)}">
                    <span class="ag-mono">@${esc(f)}</span>
                    <span class="hk-note">In ${esc(session.repoLabel)}</span>
                </button>
            `).join('') : `<div class="ag-suggest-warn"><span>No file matching "${esc(atMatch[1])}" in this folder.</span></div>`}
        </div>
    ` : '';

    return `
        <footer class="ag-composer-wrap">
            ${queuedHtml}
            ${slashPopup}
            ${atPopup}
            <div class="ag-composer ${takesCommands ? '' : 'disabled'}">
                ${attached.length ? `
                    <div class="ag-attachments">
                        ${attached.map((a, idx) => `
                            <span class="ag-attach-chip">
                                ${iconSvg(a.kind === 'image' ? 'view-cards' : 'content')}
                                <span>${esc(a.label)}</span>
                                <button type="button" class="ag-attach-remove" data-remove-attach="${idx}" aria-label="Remove ${esc(a.label)}">${iconSvg('close')}</button>
                            </span>
                        `).join('')}
                    </div>
                ` : ''}
                <textarea
                    id="composer-input"
                    class="ag-composer-input"
                    rows="2"
                    placeholder="${takesCommands ? (session.state === 'working' ? 'Type a message to queue for this turn (/ commands, @ files)…' : 'Message the session (/ commands & skills, @ files)…') : 'This session takes no commands in its current state.'}"
                    ${takesCommands ? '' : 'disabled'}
                >${esc(draft)}</textarea>
                <div class="ag-composer-foot">
                    <div class="ag-composer-tools">
                        <button type="button" class="hk-button small quiet" id="btn-insert-slash" ${takesCommands ? '' : 'disabled'}>/ Commands</button>
                        <button type="button" class="hk-button small quiet" id="btn-insert-at" ${takesCommands ? '' : 'disabled'}>@ File</button>
                        <button type="button" class="hk-button small quiet" id="btn-attach-image" ${takesCommands ? '' : 'disabled'}>
                            ${iconSvg('view-cards')}
                            Attach image
                        </button>
                    </div>
                    <div class="ag-composer-send">
                        <span class="hk-note">Enter to ${session.state === 'working' ? 'queue' : 'send'} · Shift+Enter for new line</span>
                        <button type="button" class="hk-button small primary" id="btn-send-message" ${takesCommands ? '' : 'disabled'}>
                            ${session.state === 'working' ? 'Queue message' : 'Send'}
                        </button>
                    </div>
                </div>
            </div>
        </footer>
    `;
}

// --- Event wiring for Session View ---------------------------------------------------------------

function wireSessionViewEvents(host, session, store, actions) {
    host.querySelector('#btn-back-sessions')?.addEventListener('click', () => {
        store.update(s => { s.ui.listOpenSessionId = null; });
    });

    host.querySelector('#quick-switch-session-menu')?.addEventListener('change', e => {
        store.update(s => {
            s.ui.activeSessionId = e.detail.value;
            s.ui.listOpenSessionId = e.detail.value;
        });
    });

    host.querySelector('#verbosity-control')?.addEventListener('change', e => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (target) target.verbosity = e.detail.value;
        });
    });

    host.querySelector('#auto-switch')?.addEventListener('change', e => {
        const allow = e.detail.value;
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target) return;
            target.exemptFromAutomations = !allow;
            if (target.exemptFromAutomations) {
                target.countdownId = null;
                if (target.continueAtReset?.automatic) target.continueAtReset = null;
            }
        });
        say(allow ? 'Automations allowed for this session' : 'Session exempted from automations');
    });

    host.querySelector('#model-menu')?.addEventListener('change', e => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target) return;
            target.model = e.detail.value;
            target.requestedModel = e.detail.value;
            target.modelChangedByCli = false;
        });
        say('Model changed for this session');
    });

    host.querySelector('#effort-menu')?.addEventListener('change', e => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (target) target.effort = e.detail.value;
        });
        say(`Effort set to ${e.detail.value}`);
    });

    host.querySelector('#mode-menu')?.addEventListener('change', e => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (target) target.permissionMode = e.detail.value;
        });
        say(`Permission mode set to ${e.detail.value}`);
    });

    host.querySelector('#btn-interrupt')?.addEventListener('click', () => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target) return;
            target.state = 'idle';
            for (const it of target.items) if (it.streaming) it.streaming = false;
            if (target.queuedMessage) {
                composerDrafts.set(target.id, target.queuedMessage.text);
                target.queuedMessage = null;
            }
        });
        say('Turn interrupted; queued message returned to box');
    });

    host.querySelector('#btn-switch-account')?.addEventListener('click', () => {
        actions.openSwitchDialogStub(session);
    });

    host.querySelector('#btn-open-cli')?.addEventListener('click', () => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target) return;
            target.state = 'in-terminal';
            target.terminalStillRunning = true;
            if (target.queuedMessage) {
                composerDrafts.set(target.id, target.queuedMessage.text);
                target.queuedMessage = null;
            }
        });
        say('Handed session over to your default terminal');
    });

    const resumeHere = () => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target) return;
            target.state = 'idle';
            target.terminalStillRunning = false;
        });
        say('Session resumed back in Agora');
    };
    host.querySelector('#btn-resume-here')?.addEventListener('click', resumeHere);
    host.querySelector('#btn-resume-ended')?.addEventListener('click', resumeHere);

    // Notice bar actions
    for (const btn of host.querySelectorAll('[data-action]')) {
        btn.addEventListener('click', () => {
            const act = btn.dataset.action;
            if (act === 'cancel-countdown') {
                store.update(s => {
                    const cd = s.countdowns.find(c => c.id === session.countdownId);
                    if (cd) cd.active = false;
                });
                say('Automatic switch cancelled — switch buttons stay available');
            } else if (act === 'switch-and-continue' || act === 'switch-only') {
                actions.switchSession(session.id, 'acc-claude-personal', act === 'switch-and-continue');
            } else if (act === 'switch-all') {
                actions.switchAll(session.accountId, 'acc-claude-personal');
            } else if (act === 'cancel-reset-continue') {
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (target) target.continueAtReset = null;
                });
                say('Continue at reset cancelled');
            } else if (act === 'queue-continue-reset') {
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    const earliest = s.accounts.filter(a => a.cli === session.cli && a.refusedUntil)
                        .sort((a, b) => a.refusedUntil - b.refusedUntil)[0];
                    if (target && earliest) {
                        target.continueAtReset = { accountId: earliest.id, resetsAt: earliest.refusedUntil, automatic: false, remind: false };
                    }
                });
                say('Queued Continue at reset');
            } else if (act === 'remind-reset') {
                say('Reminder set for the earliest account reset');
            } else if (act === 'cancel-next-stop') {
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (target) target.switchAtNextStop = null;
                });
                say('Queued switch at next stop cancelled');
            } else if (act === 'resume-here') {
                resumeHere();
            } else if (act === 'open-cli') {
                host.querySelector('#btn-open-cli')?.click();
            } else if (act === 'start-fresh') {
                actions.openNewSessionStub();
            } else if (act === 'switch-back') {
                actions.switchSession(session.id, session.failedResume.fromAccountId, false);
            } else if (act === 'sign-in-again') {
                actions.navigate('accounts');
                say('Open Accounts to start the CLI sign-in flow into this profile');
            }
        });
    }

    // Stop background work
    for (const btn of host.querySelectorAll('[data-stop-bg]')) {
        btn.addEventListener('click', () => {
            const id = btn.dataset.stopBg;
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                if (target) target.backgroundTasks = target.backgroundTasks.filter(t => t.id !== id);
            });
            say('Stopped background task');
        });
    }

    // Fold / unfold thinking, tools, subagents, diffs
    for (const btn of host.querySelectorAll('[data-toggle-item]')) {
        btn.addEventListener('click', () => {
            const id = btn.dataset.toggleItem;
            if (expandedItems.has(id)) expandedItems.delete(id);
            else expandedItems.add(id);
            store.update(() => {});
        });
    }
    for (const btn of host.querySelectorAll('[data-toggle-diff]')) {
        btn.addEventListener('click', () => {
            const id = btn.dataset.toggleDiff;
            if (expandedDiffs.has(id)) expandedDiffs.delete(id);
            else expandedDiffs.add(id);
            store.update(() => {});
        });
    }

    // Permission request resolution
    for (const btn of host.querySelectorAll('[data-perm-id]')) {
        btn.addEventListener('click', () => {
            const id = btn.dataset.permId;
            const act = btn.dataset.permAct;
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                const item = target?.items.find(i => i.id === id);
                if (item) item.resolved = act;
                if (target && target.state === 'waiting') {
                    target.state = act === 'denied' ? 'idle' : 'working';
                    target.waitingKind = null;
                }
            });
            say(`Permission ${act}`);
        });
    }

    // Question answers
    const submitAnswer = (qId, answerText) => {
        if (!answerText.trim()) return;
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            const item = target?.items.find(i => i.id === qId);
            if (item) item.answered = answerText.trim();
            if (target && target.state === 'waiting') {
                target.state = 'working';
                target.waitingKind = null;
            }
        });
        say(`Answered: ${answerText.trim()}`);
    };
    for (const btn of host.querySelectorAll('[data-question-id]')) {
        btn.addEventListener('click', () => submitAnswer(btn.dataset.questionId, btn.dataset.answerLabel));
    }
    for (const btn of host.querySelectorAll('[data-question-own]')) {
        btn.addEventListener('click', () => {
            const qId = btn.dataset.questionOwn;
            const inp = host.querySelector(`#own-answer-${qId}`);
            submitAnswer(qId, inp?.value ?? '');
        });
    }

    // Rewind
    for (const btn of host.querySelectorAll('[data-rewind-to]')) {
        btn.addEventListener('click', () => {
            say('Rewind would restore conversation and/or files to this point (wired in part 2)');
        });
    }

    // Queued message controls
    host.querySelector('#btn-send-now')?.addEventListener('click', () => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target?.queuedMessage) return;
            target.items.push({
                id: `u-${Date.now()}`,
                kind: 'user',
                time: Date.now(),
                text: target.queuedMessage.text,
                files: [],
                rewindable: s.clis[target.cli].supportsRewind,
            });
            target.queuedMessage = null;
        });
        say('Sent queued message now');
    });
    host.querySelector('#btn-take-back')?.addEventListener('click', () => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target?.queuedMessage) return;
            composerDrafts.set(target.id, target.queuedMessage.text);
            target.queuedMessage = null;
        });
        say('Queued message moved back into the box');
    });

    // Composer input & slash / @ suggestions
    const input = host.querySelector('#composer-input');
    const sendMessage = () => {
        const text = (composerDrafts.get(session.id) ?? '').trim();
        const att = attachmentsOf(session.id);
        if (!text && !att.length) return;
        const acc = store.get().accounts.find(a => a.id === session.accountId);
        if (text.startsWith('/')) {
            const cmd = text.split(/\s/)[0].toLowerCase();
            const ok = acc?.offer.commands.some(c => c.name.toLowerCase() === cmd);
            if (!ok) {
                say(`${cmd} is not supported in structured mode — use Open in the real CLI`, { fault: true });
                return;
            }
        }
        const files = att.filter(a => a.kind === 'file').map(a => a.label);
        const images = att.filter(a => a.kind === 'image').map(a => a.label);
        composerDrafts.set(session.id, '');
        composerAttachments.set(session.id, []);
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target) return;
            if (target.state === 'working') {
                target.queuedMessage = { id: `q-${Date.now()}`, text, queuedAt: Date.now() };
            } else {
                target.items.push({
                    id: `u-${Date.now()}`,
                    kind: 'user',
                    time: Date.now(),
                    text,
                    files,
                    images,
                    rewindable: s.clis[target.cli].supportsRewind,
                });
                target.state = 'working';
                target.updatedAt = Date.now();
            }
        });
        say(session.state === 'working' ? 'Message queued for the running turn' : 'Message sent');
    };

    input?.addEventListener('input', () => {
        const prev = composerDrafts.get(session.id) ?? '';
        const next = input.value;
        composerDrafts.set(session.id, next);
        const needsPopupRefresh = prev.startsWith('/') !== next.startsWith('/')
            || prev.startsWith('/') || next.startsWith('/')
            || /(?:^|\s)@/.test(prev) || /(?:^|\s)@/.test(next);
        if (needsPopupRefresh) {
            const pos = input.selectionStart;
            store.update(() => {});
            const re = document.getElementById('composer-input');
            if (re) { re.focus(); re.setSelectionRange(pos, pos); }
        }
    });
    input?.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });
    host.querySelector('#btn-send-message')?.addEventListener('click', sendMessage);

    host.querySelector('#btn-insert-slash')?.addEventListener('click', () => {
        composerDrafts.set(session.id, '/');
        store.update(() => {});
        const re = document.getElementById('composer-input');
        re?.focus();
    });
    host.querySelector('#btn-insert-at')?.addEventListener('click', () => {
        const cur = composerDrafts.get(session.id) ?? '';
        composerDrafts.set(session.id, cur + (cur && !cur.endsWith(' ') ? ' @' : '@'));
        store.update(() => {});
        const re = document.getElementById('composer-input');
        if (re) { re.focus(); re.setSelectionRange(re.value.length, re.value.length); }
    });
    host.querySelector('#btn-attach-image')?.addEventListener('click', () => {
        attachmentsOf(session.id).push({ kind: 'image', label: `screenshot-${attachmentsOf(session.id).length + 1}.png` });
        store.update(() => {});
    });

    for (const btn of host.querySelectorAll('[data-pick-command]')) {
        btn.addEventListener('click', () => {
            composerDrafts.set(session.id, `${btn.dataset.pickCommand} `);
            store.update(() => {});
            const re = document.getElementById('composer-input');
            if (re) { re.focus(); re.setSelectionRange(re.value.length, re.value.length); }
        });
    }
    for (const btn of host.querySelectorAll('[data-pick-file]')) {
        btn.addEventListener('click', () => {
            const cur = composerDrafts.get(session.id) ?? '';
            const replaced = cur.replace(/(^|\s)@[^\s]*$/, '$1');
            composerDrafts.set(session.id, replaced);
            attachmentsOf(session.id).push({ kind: 'file', label: btn.dataset.pickFile });
            store.update(() => {});
            document.getElementById('composer-input')?.focus();
        });
    }
    for (const btn of host.querySelectorAll('[data-remove-attach]')) {
        btn.addEventListener('click', () => {
            const idx = Number(btn.dataset.removeAttach);
            attachmentsOf(session.id).splice(idx, 1);
            store.update(() => {});
        });
    }
}

/** Updates clock-anchored countdown bars and remaining times in place without rebuilding DOM. */
export function tickLiveCountdowns(root, state) {
    const now = Date.now();
    for (const cd of state.countdowns) {
        if (!cd.active) continue;
        const remMs = Math.max(0, cd.endsAt - now);
        const progress = Math.max(0, Math.min(1, 1 - remMs / cd.durationMs));
        for (const el of root.querySelectorAll(`[data-countdown-sec="${cd.id}"]`)) {
            el.textContent = fmtRemaining(cd.endsAt, now);
        }
        for (const bar of root.querySelectorAll(`[data-countdown-bar="${cd.id}"]`)) {
            bar.style.setProperty('--value', progress.toFixed(3));
        }
        for (const s of state.sessions) {
            if (s.countdownId === cd.id && !s.exemptFromAutomations) {
                for (const badge of root.querySelectorAll(`[data-live-session-badge="${s.id}"]`)) {
                    badge.textContent = `Switching in ${fmtRemaining(cd.endsAt, now)}`;
                }
            }
        }
    }
    for (const el of root.querySelectorAll('[data-live-reset]')) {
        const ts = Number(el.dataset.liveReset);
        if (ts) el.textContent = `resets in ${fmtRemaining(ts, now)}`;
    }
}
