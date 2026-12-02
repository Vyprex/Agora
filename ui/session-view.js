// Calm, progressive-disclosure Session View shared across tiled panes and pop-out windows.
// Identical across CLIs (adapter-lacked controls omitted). Every popover/menu ID is scoped by
// paneId so up to four tiled panes stay independent without colliding.

import { iconSvg } from './house-kit/icons.js';
import { close, say } from './house-kit/layers.js';
import { esc, fmtAgo, fmtClock, fmtNumber, fmtPercent, fmtRemaining, fmtTokens, stateLabel, stateTone } from './format.js';

const expandedItems = new Set();
const expandedDiffs = new Set();
const composerDrafts = new Map();
const composerAttachments = new Map();
const findStates = new Map(); // paneId -> { open, query, activeIndex }
const findRangesByPane = new Map(); // paneId -> { doc, streamInner, allRanges, currentRange }

function getFindState(paneId) {
    if (!findStates.has(paneId)) {
        findStates.set(paneId, { open: false, query: '', activeIndex: 0 });
    }
    return findStates.get(paneId);
}

/** Rebuilds CSS Custom Highlights for `doc` from all currently connected panes (zero DOM mutations). */
function syncFindHighlights(doc) {
    const win = doc?.defaultView;
    const registry = win?.CSS?.highlights;
    const HighlightCtor = win?.Highlight;
    if (!registry || !HighlightCtor) return;

    const hitRanges = [];
    const currentRanges = [];
    for (const [id, entry] of findRangesByPane) {
        if (!entry.streamInner?.isConnected) {
            findRangesByPane.delete(id);
            continue;
        }
        if (entry.doc !== doc) continue;
        for (const r of entry.allRanges) {
            if (r !== entry.currentRange) hitRanges.push(r);
        }
        if (entry.currentRange) currentRanges.push(entry.currentRange);
    }

    if (hitRanges.length) {
        const hitHighlight = new HighlightCtor(...hitRanges);
        hitHighlight.priority = 1;
        registry.set('ag-find-hit', hitHighlight);
    } else {
        registry.delete('ag-find-hit');
    }

    if (currentRanges.length) {
        const curHighlight = new HighlightCtor(...currentRanges);
        curHighlight.priority = 2;
        registry.set('ag-find-current', curHighlight);
    } else {
        registry.delete('ag-find-current');
    }
}

/** Removes highlights for any panes that were unmounted or navigated away from `doc`. */
export function pruneFindHighlights(doc = document) {
    syncFindHighlights(doc);
}

/** Clears CSS Custom Highlights belonging to a single pane. */
function clearPaneFindHighlights(paneId, doc = document) {
    findRangesByPane.delete(paneId);
    syncFindHighlights(doc);
}

/** Highlights all case-insensitive occurrences of the current find query via CSS Custom Highlights. */
function applyFindHighlights(host, paneId, { scrollToCurrent = false } = {}) {
    const doc = host.ownerDocument;
    const streamEl = host.querySelector('[data-stream]');
    const streamInner = host.querySelector('.ag-stream-inner');
    const countEl = host.querySelector('[data-find-count]');
    const prevBtn = host.querySelector('[data-find-prev]');
    const nextBtn = host.querySelector('[data-find-next]');

    const st = getFindState(paneId);
    const rawQuery = st.query.trim();
    if (!st.open || !rawQuery || !streamInner) {
        clearPaneFindHighlights(paneId, doc);
        if (countEl) {
            countEl.textContent = '';
            countEl.classList.remove('is-empty');
        }
        if (prevBtn) prevBtn.disabled = true;
        if (nextBtn) nextBtn.disabled = true;
        return;
    }

    const needle = rawQuery.toLowerCase();
    const walker = doc.createTreeWalker(streamInner, NodeFilter.SHOW_TEXT);
    const ranges = [];
    let curNode;
    while ((curNode = walker.nextNode())) {
        const text = curNode.nodeValue;
        if (!text) continue;
        const lower = text.toLowerCase();
        let pos = 0;
        let idx = lower.indexOf(needle, pos);
        while (idx !== -1) {
            const range = doc.createRange();
            range.setStart(curNode, idx);
            range.setEnd(curNode, idx + rawQuery.length);
            if (range.getClientRects().length > 0) {
                ranges.push(range);
            }
            pos = idx + rawQuery.length;
            idx = lower.indexOf(needle, pos);
        }
    }

    if (ranges.length === 0) {
        st.activeIndex = 0;
        clearPaneFindHighlights(paneId, doc);
        if (countEl) {
            countEl.textContent = '0 matches';
            countEl.classList.add('is-empty');
        }
        if (prevBtn) prevBtn.disabled = true;
        if (nextBtn) nextBtn.disabled = true;
        return;
    }

    st.activeIndex = ((st.activeIndex % ranges.length) + ranges.length) % ranges.length;
    const currentRange = ranges[st.activeIndex];
    findRangesByPane.set(paneId, { doc, streamInner, allRanges: ranges, currentRange });
    syncFindHighlights(doc);

    if (countEl) {
        countEl.textContent = `${st.activeIndex + 1} / ${ranges.length}`;
        countEl.classList.remove('is-empty');
    }
    if (prevBtn) prevBtn.disabled = false;
    if (nextBtn) nextBtn.disabled = false;
    if (scrollToCurrent && streamEl) {
        const rangeRect = currentRange.getBoundingClientRect();
        const streamRect = streamEl.getBoundingClientRect();
        if (rangeRect.width || rangeRect.height) {
            const targetTop = streamEl.scrollTop + (rangeRect.top - streamRect.top) - (streamRect.height - rangeRect.height) / 2;
            streamEl.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
        }
    }
}

/** Opens and focuses the floating in-session Find bar for `paneId` inside `rootEl`. */
export function openSessionFind(rootEl, paneId) {
    const bar = rootEl.querySelector(`[data-find-bar="${CSS.escape(paneId)}"]`);
    if (!bar) return false;
    const host = bar.closest('.ag-pane-inner') ?? rootEl;
    const st = getFindState(paneId);
    st.open = true;
    bar.classList.remove('is-hidden');
    host.querySelector('[data-act="find-in-session"]')?.classList.add('ag-icon-lit');
    applyFindHighlights(host, paneId, { scrollToCurrent: true });
    const input = bar.querySelector('[data-find-input]');
    if (input) {
        input.focus();
        input.select();
    }
    return true;
}

function attachmentsOf(sessionId) {
    if (!composerAttachments.has(sessionId)) composerAttachments.set(sessionId, []);
    return composerAttachments.get(sessionId);
}

export function modelShortName(state, session) {
    const acc = state.accounts.find(a => a.id === session.accountId);
    const fromOffer = acc?.offer.models.find(m => m.id === session.model)?.label;
    if (fromOffer) return fromOffer;
    for (const a of state.accounts) {
        const found = a.offer.models.find(m => m.id === session.model)?.label;
        if (found) return found;
    }
    return session.model;
}

/**
 * Renders a single session into `host`.
 * Options: { paneId, paneCount, isMaximized, isPopout, onInteract, onClosePane,
 *            onToggleMaximize, onDockBack }.
 */
export function renderSessionView(host, session, store, actions, opts = {}) {
    const {
        paneId = 'pane-1',
        paneCount = 1,
        isMaximized = false,
        isPopout = false,
        onInteract = null,
        onClosePane = null,
        onToggleMaximize = null,
        onDockBack = null,
    } = opts;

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
    const contextPct = Math.round(contextRatio * 100);
    const contextWarn = contextPct >= 80;
    const offerModels = acc?.offer.models ?? [];
    const currentModelObj = offerModels.find(m => m.id === session.model) ?? offerModels[0];
    const efforts = currentModelObj?.efforts ?? ['low', 'medium', 'high'];
    const modes = acc?.offer.modes ?? ['default', 'plan'];
    const draft = composerDrafts.get(session.id) ?? '';
    const attached = attachmentsOf(session.id);

    const primaryWindow = acc?.limits?.[0];
    const accountChipWarn = acc && (acc.state !== 'ready' || (primaryWindow && primaryWindow.used >= 0.85));
    const accountChipPct = acc?.state === 'signed-out'
        ? 'Signed out'
        : primaryWindow
            ? fmtPercent(primaryWindow.used)
            : '';

    const stoppedSameAccount = state.sessions.filter(
        s => s.state === 'stopped-limit' && s.accountId === session.accountId
    );
    const sharedCdCount = countdown
        ? state.sessions.filter(s => s.countdownId === countdown.id && !s.exemptFromAutomations).length
        : 0;

    const noticesHtml = renderSessionNotices({
        session, state, acc, cli, firstReadyOther, countdown, sharedCdCount, stoppedSameAccount, now,
    });

    const bgHtml = session.backgroundTasks.length ? `
        <div class="ag-bg-strip" aria-label="Running background work">
            <span class="ag-bg-label">${iconSvg('syncing')} <span>${session.backgroundTasks.length} background</span></span>
            <div class="ag-bg-items">
                ${session.backgroundTasks.map(t => `
                    <span class="ag-bg-chip">
                        <span class="ag-bg-text" title="${esc(t.kind)}: ${esc(t.label)}">${esc(t.label)}</span>
                        <button type="button" class="ag-bg-stop" data-stop-bg="${esc(t.id)}" title="Stop background task">Stop</button>
                    </span>
                `).join('')}
            </div>
        </div>
    ` : '';

    const streamHtml = session.items.map(item => renderStreamItem(item, session, cli)).filter(Boolean).join('');
    const userMessages = session.items.filter(item => item.kind === 'user');
    const hasJumpRail = userMessages.length >= 2;

    const jumpRailHtml = hasJumpRail ? `
        <nav class="ag-jump-rail" data-jump-rail aria-label="Jump to your prompts">
            ${userMessages.map((msg, idx) => {
                const snippet = msg.text.replace(/\s+/g, ' ').trim();
                const shortLabel = snippet.length > 96 ? `${snippet.slice(0, 95)}…` : snippet;
                return `
                    <button
                        type="button"
                        class="ag-jump-dot-btn ${idx === 0 ? 'is-active' : ''}"
                        data-jump-msg="${esc(msg.id)}"
                        data-jump-index="${idx}"
                        data-jump-time="${esc(fmtClock(msg.time))}"
                        data-jump-text="${esc(shortLabel)}"
                        aria-label="Prompt ${idx + 1}: ${esc(shortLabel)}"
                        ${idx === 0 ? 'aria-current="true"' : ''}
                    >
                        <span class="ag-jump-dot" aria-hidden="true"></span>
                    </button>
                `;
            }).join('')}
        </nav>
        <div class="ag-jump-preview" data-jump-preview aria-hidden="true">
            <div class="ag-jump-preview-meta hk-figures" data-jump-preview-meta></div>
            <div class="ag-jump-preview-text" data-jump-preview-text></div>
        </div>
    ` : '';

    const idAccountPop = `${paneId}-account-pop`;
    const idOptionsPop = `${paneId}-options-pop`;
    const idModelMenu = `${paneId}-model-menu`;
    const idEffortMenu = `${paneId}-effort-menu`;
    const idModeMenu = `${paneId}-mode-menu`;

    const paneEl = host.querySelector('.ag-stream');
    const prevScroll = paneEl ? paneEl.scrollTop : null;
    const findSt = getFindState(paneId);

    host.innerHTML = `
        <div class="ag-session-shell" data-session-view="${esc(session.id)}">
            <header class="ag-pane-bar">
                <div class="ag-pane-drag-zone" ${isPopout ? '' : `draggable="true" data-drag-session="${esc(session.id)}" data-drag-pane="${esc(paneId)}"`} title="${isPopout ? esc(session.folder) : `${esc(session.folder)} — drag to move or split`}">
                    ${isPopout ? '' : `<span class="ag-pane-grip" aria-hidden="true">${iconSvg('move-handle')}</span>`}
                    <span class="ag-state-dot tone-${tone}" title="${esc(stateLabel(session))}" aria-hidden="true"></span>
                    <span class="ag-pane-title">${esc(session.title)}</span>
                    <span class="ag-pane-repo" title="${esc(session.folder)} (${esc(session.branch)})">${esc(session.repoLabel)}</span>
                </div>

                <div class="ag-pane-actions">
                    <button type="button" class="ag-account-chip ${accountChipWarn ? 'warn' : ''}" data-menu="${esc(idAccountPop)}" title="Account limits, details & switching">
                        <span>${esc(cli.name)} · ${esc(acc?.name ?? 'Unknown')}</span>
                        ${accountChipPct ? `<span class="ag-chip-stat hk-figures">${esc(accountChipPct)}</span>` : ''}
                        ${iconSvg('opens-here')}
                    </button>

                    <button type="button" class="hk-icon-button small ${findSt.open ? 'ag-icon-lit' : ''}" data-act="find-in-session" title="Find in session (Ctrl+F)" aria-label="Find in session">
                        ${iconSvg('search')}
                    </button>

                    ${isPopout ? `
                        <button type="button" class="hk-button small quiet" data-act="dock-back" title="Return this session to the main window">
                            ${iconSvg('back')}
                            Dock back
                        </button>
                    ` : ''}

                    <button type="button" class="hk-icon-button small" data-menu="${esc(idOptionsPop)}" title="Session options" aria-label="Session options">
                        ${iconSvg('more')}
                    </button>

                    ${!isPopout && (paneCount > 1 || isMaximized) ? `
                        <button type="button" class="hk-icon-button small ${isMaximized ? 'ag-icon-lit' : ''}" data-act="maximize" title="${isMaximized ? 'Restore split layout' : 'Maximize pane'}" aria-label="${isMaximized ? 'Restore split layout' : 'Maximize pane'}">
                            ${iconSvg('view-covers')}
                        </button>
                    ` : ''}

                    ${!isPopout && onClosePane ? `
                        <button type="button" class="hk-icon-button small" data-act="close-pane" title="Hide pane (session keeps running)" aria-label="Hide pane">
                            ${iconSvg('close')}
                        </button>
                    ` : ''}
                </div>
            </header>

            ${noticesHtml ? `<div class="ag-notices-stack">${noticesHtml}</div>` : ''}
            ${bgHtml}

            <div class="ag-stream-wrap">
                <div class="ag-find-bar ${findSt.open ? '' : 'is-hidden'}" data-find-bar="${esc(paneId)}" role="search" aria-label="Find in session">
                    ${iconSvg('search')}
                    <input type="search" class="ag-find-input" data-find-input placeholder="Find in session…" value="${esc(findSt.query)}">
                    <span class="ag-find-count hk-figures" data-find-count></span>
                    <button type="button" class="hk-icon-button small" data-find-prev title="Previous match (Shift+Enter)" aria-label="Previous match">${iconSvg('previous')}</button>
                    <button type="button" class="hk-icon-button small" data-find-next title="Next match (Enter)" aria-label="Next match">${iconSvg('next')}</button>
                    <button type="button" class="hk-icon-button small" data-find-close title="Close find (Esc)" aria-label="Close find">${iconSvg('close')}</button>
                </div>

                <div class="ag-stream hk-scroll ${hasJumpRail ? 'has-jump-rail' : ''}" data-stream>
                    <div class="ag-stream-inner">
                        ${streamHtml}
                    </div>
                </div>

                ${jumpRailHtml}
            </div>

            ${renderComposer({
                session, cli, acc, takesCommands, draft, attached,
                contextRatio, contextPct, contextWarn,
                idModelMenu, idEffortMenu, idModeMenu, state,
            })}
        </div>

        <hk-popover id="${esc(idAccountPop)}" class="hk-popover ag-account-popover" label="Account and session details">
            ${renderAccountPopover(session, cli, acc, now, takesCommands)}
        </hk-popover>

        <hk-popover id="${esc(idOptionsPop)}" class="hk-popover ag-options-popover" label="Session options">
            ${renderOptionsPopover(session, { isPopout })}
        </hk-popover>

        <hk-menu id="${esc(idModelMenu)}" class="hk-menu" label="Model" value="${esc(session.model)}">
            ${offerModels.map(m => `<button type="button" data-value="${esc(m.id)}">${esc(m.label)}</button>`).join('')}
        </hk-menu>
        <hk-menu id="${esc(idEffortMenu)}" class="hk-menu" label="Effort" value="${esc(session.effort)}">
            ${efforts.map(ef => `<button type="button" data-value="${esc(ef)}">${esc(ef)}</button>`).join('')}
        </hk-menu>
        <hk-menu id="${esc(idModeMenu)}" class="hk-menu" label="Permission mode" value="${esc(session.permissionMode)}">
            ${modes.map(md => `<button type="button" data-value="${esc(md)}">${esc(md)}</button>`).join('')}
        </hk-menu>
    `;

    if (prevScroll !== null) {
        const nextStream = host.querySelector('[data-stream]');
        if (nextStream) nextStream.scrollTop = prevScroll;
    }

    if (findSt.open) {
        applyFindHighlights(host, paneId, { scrollToCurrent: false });
    } else {
        clearPaneFindHighlights(paneId, host.ownerDocument);
    }

    wireSessionViewEvents(host, session, store, actions, {
        paneId, idAccountPop, idOptionsPop, idModelMenu, idEffortMenu, idModeMenu,
        onInteract, onClosePane, onToggleMaximize, onDockBack,
    });
}

function renderAccountPopover(session, cli, acc, now, takesCommands) {
    const stale = acc && (now - acc.lastReadAt > 60 * 60_000);
    const windows = acc?.limits?.slice(0, 3) ?? [];

    return `
        <div class="ag-pop-section">
            <div class="ag-pop-head">
                <div>
                    <div class="ag-pop-title">${esc(cli.name)} · ${esc(acc?.name ?? 'Unknown')}</div>
                    <div class="hk-note">${esc(acc?.plan ?? '')}${acc ? ` · Read ${esc(fmtAgo(acc.lastReadAt, now))}${acc.lastReadPc !== 'Desktop' ? ` (${esc(acc.lastReadPc)})` : ''}` : ''}</div>
                </div>
                ${stale ? '<span class="hk-badge small warn">Stale</span>' : ''}
            </div>

            ${windows.length ? `
                <div class="ag-pop-limits">
                    ${windows.map(w => `
                        <div class="ag-pop-limit-row">
                            <div class="ag-pop-limit-top">
                                <span>${esc(w.label)}</span>
                                <span class="hk-figures ${w.state === 'refused' ? 'ag-warn-text' : ''}">${fmtPercent(w.used)}</span>
                            </div>
                            <span class="hk-progress ${w.state === 'refused' ? 'halted' : ''} ag-pop-bar">
                                <span style="--value: ${Math.min(1, w.used).toFixed(3)}"></span>
                            </span>
                            <div class="ag-pop-limit-foot hk-note hk-figures">
                                <span data-live-reset="${w.resetsAt}">Resets in ${esc(fmtRemaining(w.resetsAt, now))}</span>
                                ${w.pace ? `<span>${esc(w.pace)}</span>` : ''}
                            </div>
                        </div>
                    `).join('')}
                </div>
            ` : ''}
        </div>

        <hr class="ag-pop-sep">

        <div class="ag-pop-section ag-pop-facts">
            <div class="ag-pop-fact">
                <span class="hk-note">Folder</span>
                <span class="ag-mono ag-pop-path" title="${esc(session.folder)}">${esc(session.folder)}</span>
            </div>
            <div class="ag-pop-fact">
                <span class="hk-note">Branch · PC</span>
                <span>${esc(session.branch)} · ${esc(session.pc)}</span>
            </div>
            ${session.previousAccounts.length ? `
                <div class="ag-pop-fact">
                    <span class="hk-note">Switches</span>
                    <span>Switched ${session.previousAccounts.length} ${session.previousAccounts.length === 1 ? 'time' : 'times'}</span>
                </div>
            ` : ''}
            ${session.modelChangedByCli ? `
                <div class="ag-pop-fact">
                    <span class="hk-note ag-warn-text">Model note</span>
                    <span class="ag-warn-text">${esc(session.modelChangeNote)}</span>
                </div>
            ` : ''}
        </div>

        <hr class="ag-pop-sep">

        <div class="ag-pop-actions">
            ${session.state === 'in-terminal' ? `
                <button type="button" class="hk-button small primary" data-act="resume-here">
                    ${iconSvg('resume')}
                    Resume here
                </button>
            ` : session.state === 'ended' && !session.failedResume && !session.signedOutError ? `
                <button type="button" class="hk-button small primary" data-act="resume-ended">
                    ${iconSvg('resume')}
                    Resume session
                </button>
            ` : `
                <button type="button" class="hk-button small" data-act="switch-account" ${takesCommands ? '' : 'disabled'}>
                    ${iconSvg('switch-mode')}
                    ${session.state === 'working' ? 'Switch at next stop…' : 'Switch account…'}
                </button>
                <button type="button" class="hk-button small" data-act="open-cli" ${session.state === 'working' ? 'disabled title="Wait for a stopping point or interrupt first"' : ''}>
                    ${iconSvg('leaves-app')}
                    Open in real CLI
                </button>
            `}
        </div>
    `;
}

function renderOptionsPopover(session, { isPopout }) {
    return `
        <div class="ag-pop-section">
            <div class="ag-pop-label">Conversation detail</div>
            <hk-segmented class="hk-segmented" data-verbosity value="${esc(session.verbosity)}" aria-label="Conversation verbosity">
                <button type="button" data-value="quiet">Quiet</button>
                <button type="button" data-value="standard">Standard</button>
                <button type="button" data-value="full">Full</button>
            </hk-segmented>
        </div>

        <div class="ag-pop-section ag-pop-row-between">
            <div>
                <div class="ag-pop-row-title">Automations</div>
                <div class="hk-note">Allow auto-switch & reset resume</div>
            </div>
            <hk-switch class="hk-switch" data-auto-switch ${session.exemptFromAutomations ? '' : 'checked'} label="Allow automations on this session"></hk-switch>
        </div>

        ${!isPopout ? `
            <hr class="ag-pop-sep">
            <div class="ag-pop-menu-list">
                <button type="button" class="ag-pop-menu-item" data-act="pop-out">
                    ${iconSvg('leaves-app')}
                    <span>Pop out into own window</span>
                </button>
            </div>
        ` : ''}

        ${session.state === 'working' ? `
            <hr class="ag-pop-sep">
            <div class="ag-pop-menu-list">
                <button type="button" class="ag-pop-menu-item" data-act="interrupt">
                    ${iconSvg('pause')}
                    <span>Interrupt current turn</span>
                </button>
            </div>
        ` : ''}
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
                </span>
                <button type="button" class="hk-button small tint" data-action="switch-back" ${prevAcc?.state === 'ready' ? '' : 'disabled title="Previous account has no room right now"'}>
                    Switch back
                </button>
                <button type="button" class="hk-button small tint" data-action="start-fresh">Fresh session</button>
                <button type="button" class="hk-button small tint" data-action="open-cli">Real CLI</button>
            </div>
        `);
    }

    if (session.state === 'in-terminal') {
        parts.push(`
            <div class="hk-notice">
                ${iconSvg('leaves-app')}
                <span class="hk-notice-text">
                    Running in your terminal — view only until resumed here.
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
                        in <span class="hk-figures" data-countdown-sec="${esc(countdown.id)}">${esc(fmtRemaining(countdown.endsAt, now))}</span>.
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
                        (resets in <span class="hk-figures" data-live-reset="${session.continueAtReset.resetsAt}">${esc(fmtRemaining(session.continueAtReset.resetsAt, now))}</span>).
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
                    <button type="button" class="hk-button small primary" data-action="switch-and-continue">Switch to ${esc(firstReadyOther.name)}</button>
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
                    <button type="button" class="hk-button small tint" data-action="remind-reset">Remind me</button>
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
                    <strong>Switch at next stop</strong> to ${esc(targetAcc?.name ?? 'account')}.
                </span>
                <button type="button" class="hk-button small tint" data-action="cancel-next-stop">Cancel</button>
            </div>
        `);
    }

    return parts.join('');
}

function renderStreamItem(item, session, cli) {
    const v = session.verbosity;

    if (item.kind === 'user') {
        return `
            <article class="ag-msg ag-msg-user" data-user-msg-id="${esc(item.id)}">
                <div class="ag-user-bubble">
                    <div class="ag-msg-body">${esc(item.text)}</div>
                    ${item.files?.length || item.images?.length ? `
                        <div class="ag-file-refs">
                            ${(item.files ?? []).map(f => `<span class="ag-file-pill">@${esc(f)}</span>`).join('')}
                            ${(item.images ?? []).map(img => `<span class="ag-file-pill">${iconSvg('view-cards')} ${esc(img)}</span>`).join('')}
                        </div>
                    ` : ''}
                </div>
                <div class="ag-msg-hover-bar">
                    <span class="hk-note hk-figures">${esc(fmtClock(item.time))}</span>
                    ${cli.supportsRewind && item.rewindable ? `
                        <button type="button" class="ag-inline-act" data-rewind-to="${esc(item.id)}">
                            ${iconSvg('reset')}
                            Rewind here
                        </button>
                    ` : ''}
                </div>
            </article>
        `;
    }

    if (item.kind === 'assistant') {
        const tok = item.turnTokens;
        return `
            <article class="ag-msg ag-msg-assistant ${item.streaming ? 'streaming' : ''}">
                <div class="ag-msg-body">${esc(item.text)}</div>
                <div class="ag-msg-hover-bar">
                    <span class="hk-note hk-figures">${esc(fmtClock(item.time))}</span>
                    ${item.streaming ? '<span class="ag-streaming-dot">Streaming…</span>' : ''}
                    ${tok && (tok.input || tok.output) ? `
                        <span class="hk-note hk-figures">${fmtTokens(tok.input)} in · ${fmtTokens(tok.output)} out · ${fmtTokens(tok.cacheRead)} cached</span>
                    ` : ''}
                    ${cli.supportsRewind && item.rewindable ? `
                        <button type="button" class="ag-inline-act" data-rewind-to="${esc(item.id)}">
                            ${iconSvg('reset')}
                            Rewind here
                        </button>
                    ` : ''}
                </div>
            </article>
        `;
    }

    if (item.kind === 'thinking') {
        if (v === 'quiet') return '';
        const open = v === 'full' || expandedItems.has(item.id);
        return `
            <div class="ag-fold ${open ? 'open' : ''}">
                <button type="button" class="ag-fold-line" data-toggle-item="${esc(item.id)}" aria-expanded="${open}">
                    <span class="ag-fold-chevron">${iconSvg(open ? 'opens-here' : 'opens-screen')}</span>
                    <span class="ag-fold-kind">Thought</span>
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
                    <span class="ag-plan-title">${esc(item.title)}</span>
                    <span class="hk-note hk-figures">${doneCount} / ${item.steps.length}</span>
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
        return `
            <div class="ag-fold ${open ? 'open' : ''}">
                <button type="button" class="ag-fold-line" data-toggle-item="${esc(item.id)}" aria-expanded="${open}">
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
        return `
            <div class="ag-fold ${open ? 'open' : ''}">
                <button type="button" class="ag-fold-line" data-toggle-item="${esc(item.id)}" aria-expanded="${open}">
                    <span class="ag-fold-chevron">${iconSvg(open ? 'opens-here' : 'opens-screen')}</span>
                    <span class="ag-tool-name">Subagent · ${esc(item.role)}</span>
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
                <button type="button" class="ag-fold-line" data-toggle-item="${esc(item.id)}">
                    <span class="ag-fold-chevron">${iconSvg('edit')}</span>
                    <span class="ag-mono">${esc(item.file)}</span>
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
                    <button type="button" class="ag-diff-more" data-toggle-diff="${esc(item.id)}">
                        ${showAll ? 'Show less' : `Show all ${item.lines.length} lines`}
                    </button>
                ` : ''}
            </div>
        `;
    }

    if (item.kind === 'compaction') {
        return `
            <div class="ag-divider-event">
                <span class="ag-divider-line"></span>
                <span class="ag-divider-text hk-figures">Compacted ${fmtTokens(item.beforeTokens)} → ${fmtTokens(item.afterTokens)}</span>
                <span class="ag-divider-line"></span>
            </div>
        `;
    }

    if (item.kind === 'switch') {
        return `
            <div class="ag-divider-event ag-divider-switch">
                <span class="ag-divider-line"></span>
                <span class="ag-divider-text">
                    ${iconSvg('switch-mode')}
                    Switched ${esc(item.from)} → ${esc(item.to)} · ${esc(fmtClock(item.time))}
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
                    <span class="hk-badge small warn">Unknown event</span>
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
            <div class="ag-inline-card" role="region" aria-label="Permission request">
                <div class="ag-inline-card-head">
                    <span class="ag-state-dot tone-warn" aria-hidden="true"></span>
                    <span class="ag-inline-card-title">Permission · ${esc(item.tool)}</span>
                    <span class="hk-note">${esc(item.summary)}</span>
                </div>
                <pre class="ag-code-block">${esc(item.detail)}</pre>
                <div class="ag-inline-card-actions">
                    <button type="button" class="hk-button small primary" data-perm-id="${esc(item.id)}" data-perm-act="allowed once">Allow once</button>
                    <button type="button" class="hk-button small" data-perm-id="${esc(item.id)}" data-perm-act="always allowed" title="${esc(item.suggestedRule)}">Always allow</button>
                    <button type="button" class="hk-button small danger" data-perm-id="${esc(item.id)}" data-perm-act="denied">Deny</button>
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
            <div class="ag-inline-card" role="region" aria-label="Question from session">
                <div class="ag-inline-card-head">
                    <span class="ag-state-dot tone-warn" aria-hidden="true"></span>
                    <span class="ag-inline-card-title">${esc(item.prompt)}</span>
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
                            <input type="text" class="ag-own-input" data-own-input="${esc(item.id)}" placeholder="Type another answer…">
                            <button type="button" class="hk-button small primary" data-question-own="${esc(item.id)}">Send</button>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }

    return '';
}

function buildSuggestHtml(draft, session, cli, acc) {
    const commands = acc?.offer.commands ?? [];
    const files = session.filesInFolder ?? [];
    const slashMatch = draft.startsWith('/') ? draft.split(/\s/)[0].toLowerCase() : null;
    if (slashMatch) {
        const matches = commands.filter(c => c.name.toLowerCase().startsWith(slashMatch));
        return `
            <div class="ag-composer-suggest" role="listbox" aria-label="Slash commands and skills">
                ${matches.length ? matches.map(c => `
                    <button type="button" class="ag-suggest-row" data-pick-command="${esc(c.name)}">
                        <span class="ag-mono">${esc(c.name)}</span>
                        <span class="hk-note">${esc(c.desc)}</span>
                    </button>
                `).join('') : `
                    <div class="ag-suggest-warn">
                        ${iconSvg('fault')}
                        <span><strong>${esc(slashMatch)}</strong> is not available in structured mode. Use <strong>Open in real CLI</strong> from the account menu.</span>
                    </div>
                `}
            </div>
        `;
    }
    const atMatch = /(?:^|\s)@([^\s]*)$/.exec(draft);
    if (atMatch) {
        const matches = files.filter(f => f.toLowerCase().includes(atMatch[1].toLowerCase()));
        return `
            <div class="ag-composer-suggest" role="listbox" aria-label="Files in folder">
                ${matches.length ? matches.map(f => `
                    <button type="button" class="ag-suggest-row" data-pick-file="${esc(f)}">
                        <span class="ag-mono">@${esc(f)}</span>
                        <span class="hk-note">${esc(session.repoLabel)}</span>
                    </button>
                `).join('') : `<div class="ag-suggest-warn"><span>No file matching "${esc(atMatch[1])}".</span></div>`}
            </div>
        `;
    }
    return '';
}

function renderComposer({
    session, cli, acc, takesCommands, draft, attached,
    contextRatio, contextPct, contextWarn,
    idModelMenu, idEffortMenu, idModeMenu, state,
}) {
    const queuedHtml = session.queuedMessage ? `
        <div class="ag-queued-banner">
            <span class="hk-badge small">Queued</span>
            <span class="ag-queued-text">${esc(session.queuedMessage.text)}</span>
            <button type="button" class="hk-button small primary" data-act="send-now">Send now</button>
            <button type="button" class="hk-button small quiet" data-act="take-back">Edit</button>
        </div>
    ` : '';

    const circ = 2 * Math.PI * 6;
    const dashOffset = circ * (1 - contextRatio);

    return `
        <footer class="ag-composer-wrap">
            <div class="ag-composer-inner">
                ${queuedHtml}
                <div data-suggest-host>${buildSuggestHtml(draft, session, cli, acc)}</div>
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
                        class="ag-composer-input"
                        data-composer-input
                        rows="2"
                        placeholder="${takesCommands ? (session.state === 'working' ? 'Queue a message for this turn (/ commands, @ files)…' : 'Message session (/ commands, @ files)…') : 'Session is read-only in its current state.'}"
                        ${takesCommands ? '' : 'disabled'}
                    >${esc(draft)}</textarea>
                    <div class="ag-composer-foot">
                        <div class="ag-composer-selectors">
                            <button type="button" class="ag-quiet-select ${session.modelChangedByCli ? 'warn' : ''}" data-menu="${esc(idModelMenu)}" ${takesCommands ? '' : 'disabled'} title="${session.modelChangedByCli ? esc(session.modelChangeNote) : 'Model'}">
                                <span>${esc(modelShortName(state, session))}</span>
                                ${iconSvg('opens-here')}
                            </button>
                            <button type="button" class="ag-quiet-select" data-menu="${esc(idEffortMenu)}" ${takesCommands ? '' : 'disabled'} title="Reasoning effort">
                                <span>${esc(session.effort)}</span>
                                ${iconSvg('opens-here')}
                            </button>
                            <button type="button" class="ag-quiet-select" data-menu="${esc(idModeMenu)}" ${takesCommands ? '' : 'disabled'} title="Permission mode">
                                <span>${esc(session.permissionMode)}</span>
                                ${iconSvg('opens-here')}
                            </button>
                            <button type="button" class="ag-micro-btn" data-act="attach-image" ${takesCommands ? '' : 'disabled'} title="Attach image">
                                ${iconSvg('view-cards')}
                            </button>
                        </div>

                        <div class="ag-composer-right">
                            <span class="ag-context-pill hk-figures ${contextWarn ? 'warn' : ''}" title="${fmtNumber(session.contextUsed)} / ${fmtNumber(session.contextMax)} tokens · ${fmtPercent(session.cacheShare)} cached">
                                <svg class="ag-ring" viewBox="0 0 16 16" aria-hidden="true">
                                    <circle class="ag-ring-track" cx="8" cy="8" r="6" />
                                    <circle class="ag-ring-fill" cx="8" cy="8" r="6" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}" />
                                </svg>
                                <span>${contextPct}%</span>
                            </span>
                            ${session.state === 'working' ? `
                                <button type="button" class="hk-button small" data-act="interrupt" title="Interrupt turn">
                                    ${iconSvg('pause')}
                                    Stop
                                </button>
                            ` : ''}
                            <button type="button" class="hk-button small primary" data-act="send-message" ${takesCommands ? '' : 'disabled'}>
                                ${session.state === 'working' ? 'Queue' : 'Send'}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </footer>
    `;
}

function wireJumpRail(host) {
    const rail = host.querySelector('[data-jump-rail]');
    const streamEl = host.querySelector('[data-stream]');
    const wrapEl = host.querySelector('.ag-stream-wrap');
    const previewEl = host.querySelector('[data-jump-preview]');
    const previewMeta = host.querySelector('[data-jump-preview-meta]');
    const previewText = host.querySelector('[data-jump-preview-text]');
    if (!rail || !streamEl || !wrapEl) return;

    const dotBtns = [...rail.querySelectorAll('[data-jump-msg]')];
    const userEls = dotBtns.map(b => streamEl.querySelector(`[data-user-msg-id="${CSS.escape(b.dataset.jumpMsg)}"]`));
    if (dotBtns.length < 2) return;

    let pinnedUntil = 0;
    let rafId = 0;

    const setActive = idx => {
        for (let i = 0; i < dotBtns.length; i++) {
            const on = i === idx;
            dotBtns[i].classList.toggle('is-active', on);
            if (on) dotBtns[i].setAttribute('aria-current', 'true');
            else dotBtns[i].removeAttribute('aria-current');
        }
    };

    const syncActiveFromScroll = () => {
        rafId = 0;
        if (performance.now() < pinnedUntil) return;
        const streamRect = streamEl.getBoundingClientRect();
        const atBottom = streamEl.scrollTop > 0
            && (streamEl.scrollTop + streamEl.clientHeight >= streamEl.scrollHeight - 8);
        let activeIdx = 0;
        if (atBottom) {
            activeIdx = userEls.length - 1;
        } else {
            const cutoff = streamRect.top + Math.min(140, streamRect.height * 0.35);
            for (let i = 0; i < userEls.length; i++) {
                const el = userEls[i];
                if (!el) continue;
                if (el.getBoundingClientRect().top <= cutoff) activeIdx = i;
                else break;
            }
        }
        setActive(activeIdx);
    };

    streamEl.addEventListener('scroll', () => {
        if (!rafId) rafId = requestAnimationFrame(syncActiveFromScroll);
    }, { passive: true });
    requestAnimationFrame(syncActiveFromScroll);

    const showPreview = btn => {
        if (!previewEl || !previewMeta || !previewText) return;
        const idx = Number(btn.dataset.jumpIndex) + 1;
        previewMeta.textContent = `Prompt ${idx} · ${btn.dataset.jumpTime || ''}`;
        previewText.textContent = btn.dataset.jumpText || '';
        previewEl.classList.add('is-shown');
        const wrapRect = wrapEl.getBoundingClientRect();
        const btnRect = btn.getBoundingClientRect();
        const prevH = previewEl.offsetHeight || 52;
        const idealTop = (btnRect.top - wrapRect.top) + (btnRect.height - prevH) / 2;
        const clampedTop = Math.max(10, Math.min(wrapRect.height - prevH - 10, idealTop));
        previewEl.style.top = `${Math.round(clampedTop)}px`;
    };

    const hidePreview = () => {
        previewEl?.classList.remove('is-shown');
    };

    for (let i = 0; i < dotBtns.length; i++) {
        const btn = dotBtns[i];
        btn.addEventListener('pointerenter', () => showPreview(btn));
        btn.addEventListener('focus', () => showPreview(btn));
        btn.addEventListener('blur', hidePreview);
        btn.addEventListener('click', () => {
            const target = userEls[i];
            if (!target) return;
            pinnedUntil = performance.now() + 450;
            setActive(i);
            const targetTop = streamEl.scrollTop + (target.getBoundingClientRect().top - streamEl.getBoundingClientRect().top) - 18;
            streamEl.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
            target.classList.remove('is-jump-target');
            void target.offsetWidth;
            target.classList.add('is-jump-target');
            setTimeout(() => target.classList.remove('is-jump-target'), 950);
        });
    }

    rail.addEventListener('pointerleave', hidePreview);
}

function wireSessionViewEvents(host, session, store, actions, ctx) {
    const {
        paneId, idAccountPop, idOptionsPop, idModelMenu, idEffortMenu, idModeMenu,
        onInteract, onClosePane, onToggleMaximize, onDockBack,
    } = ctx;

    const accountPop = host.querySelector(`#${CSS.escape(idAccountPop)}`);
    const optionsPop = host.querySelector(`#${CSS.escape(idOptionsPop)}`);
    const findBar = host.querySelector('[data-find-bar]');
    const findInput = host.querySelector('[data-find-input]');

    wireJumpRail(host);

    const closeFind = () => {
        const st = getFindState(paneId);
        st.open = false;
        findBar?.classList.add('is-hidden');
        host.querySelector('[data-act="find-in-session"]')?.classList.remove('ag-icon-lit');
        clearPaneFindHighlights(paneId, host.ownerDocument);
    };

    const stepFind = delta => {
        const st = getFindState(paneId);
        st.activeIndex += delta;
        applyFindHighlights(host, paneId, { scrollToCurrent: true });
    };

    findInput?.addEventListener('input', () => {
        const st = getFindState(paneId);
        st.query = findInput.value;
        st.activeIndex = 0;
        applyFindHighlights(host, paneId, { scrollToCurrent: true });
    });
    findInput?.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
            e.preventDefault();
            stepFind(e.shiftKey ? -1 : 1);
        } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closeFind();
        }
    });
    host.querySelector('[data-find-prev]')?.addEventListener('click', () => stepFind(-1));
    host.querySelector('[data-find-next]')?.addEventListener('click', () => stepFind(1));
    host.querySelector('[data-find-close]')?.addEventListener('click', closeFind);

    host.querySelector('.ag-session-shell')?.addEventListener('pointerdown', () => {
        onInteract?.();
    });

    const closeAllPops = () => {
        if (accountPop) close(accountPop, 'pick');
        if (optionsPop) close(optionsPop, 'pick');
    };

    const doInterrupt = () => {
        closeAllPops();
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
    };

    const doOpenCli = () => {
        closeAllPops();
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
    };

    const doResumeHere = () => {
        closeAllPops();
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target) return;
            target.state = 'idle';
            target.terminalStillRunning = false;
        });
        say('Session resumed inside Agora');
    };

    host.addEventListener('click', e => {
        const actBtn = e.target.closest('[data-act]');
        if (actBtn) {
            const act = actBtn.dataset.act;
            if (act === 'find-in-session') {
                const st = getFindState(paneId);
                if (st.open) closeFind();
                else openSessionFind(host, paneId);
                return;
            }
            if (act === 'close-pane') { onClosePane?.(); return; }
            if (act === 'maximize') { onToggleMaximize?.(); return; }
            if (act === 'pop-out') { closeAllPops(); actions.popOutSession(session.id); return; }
            if (act === 'dock-back') { onDockBack?.(); return; }
            if (act === 'interrupt') { doInterrupt(); return; }
            if (act === 'switch-account') { closeAllPops(); actions.openSwitchDialogStub(session); return; }
            if (act === 'open-cli') { doOpenCli(); return; }
            if (act === 'resume-here' || act === 'resume-ended') { doResumeHere(); return; }
            if (act === 'attach-image') {
                const list = attachmentsOf(session.id);
                list.push({ kind: 'image', label: `screenshot-${list.length + 1}.png` });
                store.update(() => {});
                say('Attached screenshot preview');
                return;
            }
            if (act === 'send-message') { sendComposer(); return; }
            if (act === 'send-now') {
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (!target?.queuedMessage) return;
                    const text = target.queuedMessage.text;
                    target.queuedMessage = null;
                    for (const it of target.items) if (it.streaming) it.streaming = false;
                    target.items.push({ id: `u-${Date.now()}`, kind: 'user', time: Date.now(), text, rewindable: true });
                    target.updatedAt = Date.now();
                });
                say('Interrupted current turn and sent queued message');
                return;
            }
            if (act === 'take-back') {
                const text = session.queuedMessage?.text ?? '';
                composerDrafts.set(session.id, text);
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (target) target.queuedMessage = null;
                });
                return;
            }
        }

        const noticeBtn = e.target.closest('[data-action]');
        if (noticeBtn) {
            const act = noticeBtn.dataset.action;
            const state = store.get();
            const firstReady = state.accounts.find(a => a.cli === session.cli && a.id !== session.accountId && a.state === 'ready');
            if (act === 'switch-and-continue' && firstReady) actions.switchSession(session.id, firstReady.id, true);
            else if (act === 'switch-all' && firstReady) actions.switchAll(session.accountId, firstReady.id);
            else if (act === 'cancel-countdown') {
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (target) target.countdownId = null;
                });
                say('Automatic switch cancelled for this session');
            } else if (act === 'queue-continue-reset') {
                const earliest = state.accounts.filter(a => a.cli === session.cli && a.refusedUntil).sort((a, b) => a.refusedUntil - b.refusedUntil)[0];
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (target) target.continueAtReset = { accountId: earliest?.id ?? target.accountId, resetsAt: earliest?.refusedUntil ?? (Date.now() + 90 * 60_000), automatic: false };
                });
                say('Queued Continue at reset');
            } else if (act === 'cancel-reset-continue') {
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (target) target.continueAtReset = null;
                });
                say('Cancelled Continue at reset');
            } else if (act === 'remind-reset') {
                say('Reminder set for when the earliest account resets');
            } else if (act === 'cancel-next-stop') {
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (target) target.switchAtNextStop = null;
                });
                say('Cancelled queued switch');
            } else if (act === 'resume-here') {
                doResumeHere();
            } else if (act === 'open-cli') {
                doOpenCli();
            } else if (act === 'switch-back' && session.failedResume) {
                actions.switchSession(session.id, session.failedResume.fromAccountId, false);
            } else if (act === 'start-fresh') {
                actions.openNewSessionStub();
            } else if (act === 'sign-in-again') {
                store.update(s => {
                    const acc = s.accounts.find(a => a.id === session.accountId);
                    if (acc) acc.state = 'ready';
                    const target = s.sessions.find(x => x.id === session.id);
                    if (target) { target.signedOutError = null; target.state = 'idle'; }
                });
                say('CLI sign-in finished; session is ready again');
            }
            return;
        }

        const toggleBtn = e.target.closest('[data-toggle-item]');
        if (toggleBtn) {
            const id = toggleBtn.dataset.toggleItem;
            if (expandedItems.has(id)) expandedItems.delete(id);
            else expandedItems.add(id);
            store.update(() => {});
            return;
        }

        const diffBtn = e.target.closest('[data-toggle-diff]');
        if (diffBtn) {
            const id = diffBtn.dataset.toggleDiff;
            if (expandedDiffs.has(id)) expandedDiffs.delete(id);
            else expandedDiffs.add(id);
            store.update(() => {});
            return;
        }

        const permBtn = e.target.closest('[data-perm-id]');
        if (permBtn) {
            const id = permBtn.dataset.permId;
            const act = permBtn.dataset.permAct;
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                if (!target) return;
                const item = target.items.find(x => x.id === id);
                if (item) item.resolved = act;
                target.state = act === 'denied' ? 'idle' : 'working';
                target.waitingKind = null;
                target.updatedAt = Date.now();
            });
            say(`Permission ${act}`);
            return;
        }

        const qBtn = e.target.closest('[data-question-id]');
        if (qBtn) {
            const id = qBtn.dataset.questionId;
            const label = qBtn.dataset.answerLabel;
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                if (!target) return;
                const item = target.items.find(x => x.id === id);
                if (item) item.answered = label;
                target.state = 'working';
                target.waitingKind = null;
                target.updatedAt = Date.now();
            });
            say(`Sent answer: ${label}`);
            return;
        }

        const qOwnBtn = e.target.closest('[data-question-own]');
        if (qOwnBtn) {
            const id = qOwnBtn.dataset.questionOwn;
            const input = host.querySelector(`[data-own-input="${CSS.escape(id)}"]`);
            const text = input?.value.trim();
            if (!text) return;
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                if (!target) return;
                const item = target.items.find(x => x.id === id);
                if (item) item.answered = text;
                target.state = 'working';
                target.waitingKind = null;
                target.updatedAt = Date.now();
            });
            say('Sent custom answer');
            return;
        }

        const bgBtn = e.target.closest('[data-stop-bg]');
        if (bgBtn) {
            const bgId = bgBtn.dataset.stopBg;
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                if (target) target.backgroundTasks = target.backgroundTasks.filter(t => t.id !== bgId);
            });
            say('Stopped background task');
            return;
        }

        const rewindBtn = e.target.closest('[data-rewind-to]');
        if (rewindBtn) {
            const msgId = rewindBtn.dataset.rewindTo;
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                if (!target) return;
                const idx = target.items.findIndex(x => x.id === msgId);
                if (idx >= 0) target.items = target.items.slice(0, idx + 1);
                target.state = 'idle';
                target.waitingKind = null;
                target.updatedAt = Date.now();
            });
            say('Rewound session to that point');
            return;
        }

        const rmAttach = e.target.closest('[data-remove-attach]');
        if (rmAttach) {
            attachmentsOf(session.id).splice(Number(rmAttach.dataset.removeAttach), 1);
            store.update(() => {});
            return;
        }

        const pickCmd = e.target.closest('[data-pick-command]');
        if (pickCmd) {
            const ta = host.querySelector('[data-composer-input]');
            const val = `${pickCmd.dataset.pickCommand} `;
            composerDrafts.set(session.id, val);
            if (ta) {
                ta.value = val;
                ta.focus();
                refreshSuggest();
            }
            return;
        }

        const pickFile = e.target.closest('[data-pick-file]');
        if (pickFile) {
            const ta = host.querySelector('[data-composer-input]');
            const cur = composerDrafts.get(session.id) ?? '';
            const next = cur.replace(/@[^\s]*$/, `@${pickFile.dataset.pickFile} `);
            composerDrafts.set(session.id, next);
            if (ta) {
                ta.value = next;
                ta.focus();
                refreshSuggest();
            }
        }
    });

    host.querySelector('[data-verbosity]')?.addEventListener('change', e => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (target) target.verbosity = e.detail.value;
        });
    });

    host.querySelector('[data-auto-switch]')?.addEventListener('change', e => {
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

    host.querySelector(`#${CSS.escape(idModelMenu)}`)?.addEventListener('change', e => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target) return;
            target.model = e.detail.value;
            target.requestedModel = e.detail.value;
            target.modelChangedByCli = false;
        });
        say('Model updated for this session');
    });

    host.querySelector(`#${CSS.escape(idEffortMenu)}`)?.addEventListener('change', e => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (target) target.effort = e.detail.value;
        });
        say(`Effort set to ${e.detail.value}`);
    });

    host.querySelector(`#${CSS.escape(idModeMenu)}`)?.addEventListener('change', e => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (target) target.permissionMode = e.detail.value;
        });
        say(`Permission mode set to ${e.detail.value}`);
    });

    const inputEl = host.querySelector('[data-composer-input]');
    const suggestHost = host.querySelector('[data-suggest-host]');
    const refreshSuggest = () => {
        if (!suggestHost) return;
        const st = store.get();
        const curSess = st.sessions.find(x => x.id === session.id) ?? session;
        const curCli = st.clis[curSess.cli];
        const curAcc = st.accounts.find(a => a.id === curSess.accountId);
        suggestHost.innerHTML = buildSuggestHtml(composerDrafts.get(session.id) ?? '', curSess, curCli, curAcc);
    };

    const sendComposer = () => {
        const text = (composerDrafts.get(session.id) ?? '').trim();
        const files = attachmentsOf(session.id).filter(a => a.kind === 'file').map(a => a.label);
        const images = attachmentsOf(session.id).filter(a => a.kind === 'image').map(a => a.label);
        if (!text && !images.length) return;
        composerDrafts.set(session.id, '');
        composerAttachments.set(session.id, []);
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target) return;
            if (target.state === 'working') {
                target.queuedMessage = { text, createdAt: Date.now() };
            } else {
                target.items.push({
                    id: `u-${Date.now()}`,
                    kind: 'user',
                    time: Date.now(),
                    text: text || '(image attached)',
                    files: files.length ? files : undefined,
                    images: images.length ? images : undefined,
                    rewindable: true,
                });
                target.state = 'working';
                target.updatedAt = Date.now();
            }
        });
        say(session.state === 'working' ? 'Message queued for next stopping point' : 'Message sent');
    };

    inputEl?.addEventListener('input', () => {
        composerDrafts.set(session.id, inputEl.value);
        refreshSuggest();
    });
    inputEl?.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendComposer();
        }
    });
}

/** Updates wall-clock countdown labels and progress bars in place every second without rerendering. */
export function tickLiveCountdowns(root, store) {
    const state = store.get();
    const now = Date.now();

    for (const el of root.querySelectorAll('[data-live-reset]')) {
        const ts = Number(el.dataset.liveReset);
        if (ts) el.textContent = `Resets in ${fmtRemaining(ts, now)}`;
    }
    for (const cd of state.countdowns) {
        if (!cd.active) continue;
        const secEl = root.querySelector(`[data-countdown-sec="${CSS.escape(cd.id)}"]`);
        if (secEl) secEl.textContent = fmtRemaining(cd.endsAt, now);
        const barEl = root.querySelector(`[data-countdown-bar="${CSS.escape(cd.id)}"]`);
        if (barEl) {
            const remMs = Math.max(0, cd.endsAt - now);
            const prog = Math.max(0, Math.min(1, 1 - remMs / cd.durationMs));
            barEl.style.setProperty('--value', prog.toFixed(3));
        }
    }
    const activeCountdowns = new Map(state.countdowns.filter(c => c.active).map(c => [c.id, c]));
    for (const s of state.sessions) {
        const badge = root.querySelector(`[data-live-row-badge="${CSS.escape(s.id)}"]`);
        if (!badge) continue;
        const cd = s.countdownId ? activeCountdowns.get(s.countdownId) : null;
        if (cd) badge.textContent = fmtRemaining(cd.endsAt, now);
        else if (s.continueAtReset) badge.textContent = fmtRemaining(s.continueAtReset.resetsAt, now);
    }
}
