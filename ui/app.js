// Agora UI entry point: boots the house kit, routes between places, wires the prototype bar
// (when isPrototype is true), manages pop-out windows, and ticks clock-anchored countdowns.

import './house-kit/controls.js';
import './house-kit/layers.js';
import './house-kit/marker.js';
import './house-kit/scrollbar.js';
import './house-kit/tooltip.js';
import './house-kit/topbar.js';
import { chosenPreset, motionStore, paint, paletteOf, setMotion, themeStore } from './house-kit/theme.js';
import { placeOfStep, settle, startPlaces, stepTo } from './house-kit/places.js';
import { say, topLayer } from './house-kit/layers.js';
import { createStore, isPrototype } from './data.js';
import { esc, isLiveSession, normalizeTranscript, pruneEmptyCountdowns, TRANSCRIPT_PRESETS } from './format.js';
import { renderProtoBar } from './proto/bar.js';
import { openNewSectionDialog, openNextScreenNote, openQuickJump, openQuitDialog, openShortcutsDialog, renderShell } from './shell.js';
import { renderSessionsScreen } from './screens/sessions.js';
import { getSharedComposerState, isInspectorOpenForPane, openSessionFind, pruneFindHighlights, resetSessionViewState, returnQueuedToComposer, startSessionRename, syncSlideOverInspectorInert, tickLiveCountdowns, withPreservedPopover } from './session-view.js';
import { applyLayoutPreset, clickSessionInList, countPanes, findPaneById, listOccupiedPanes, listPanes, openSessionInLayout, removeSessionFromLayout } from './workspace.js';

const themes = themeStore('agora');
const activePreset = chosenPreset(themes.load());
paint(paletteOf(activePreset.background, activePreset.accent));
const motion = motionStore('agora').load();
setMotion(motion.level, motion.off);
startPlaces('agora');

const store = createStore();
const appEl = document.getElementById('app');
const protoHost = document.getElementById('proto-bar-host');
const popoutWindows = new Map();
let lastInteractedPaneId = null;

store.onReset?.(() => {
    resetSessionViewState();
    lastInteractedPaneId = null;
});

const LAYOUT_LABELS = {
    '1': 'Single pane',
    '2-cols': 'Two columns',
    '2-rows': 'Two rows',
    '4-grid': '2×2 grid',
};

function flashPane(paneId) {
    if (!paneId) return;
    requestAnimationFrame(() => {
        const el = appEl.querySelector(`.ag-pane[data-pane-id="${CSS.escape(paneId)}"]`);
        if (!el) return;
        el.classList.remove('is-focus-flash');
        void el.offsetWidth;
        el.classList.add('is-focus-flash');
        setTimeout(() => el.classList.remove('is-focus-flash'), 800);
    });
}

function isTypingTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function getTargetOccupiedPane(st) {
    const focusedPaneId = document.activeElement?.closest?.('[data-pane-root]')?.dataset?.paneRoot;
    if (focusedPaneId) {
        const focused = findPaneById(st.ui.layout, focusedPaneId);
        if (focused?.sessionId) return focused;
    }
    const maxPane = st.ui.maximizedPaneId ? findPaneById(st.ui.layout, st.ui.maximizedPaneId) : null;
    if (maxPane?.sessionId) return maxPane;
    const lastPane = lastInteractedPaneId ? findPaneById(st.ui.layout, lastInteractedPaneId) : null;
    if (lastPane?.sessionId) return lastPane;
    return listOccupiedPanes(st.ui.layout)[0] ?? null;
}

const validRoutes = new Set(['overview', 'sessions', 'statistics', 'settings']);
function routeFromHash() {
    const r = location.hash.replace(/^#/, '').split('/')[0];
    return validRoutes.has(r) ? r : 'sessions';
}

const actions = {
    navigate(route) {
        if (!validRoutes.has(route)) return;
        stepTo(`#${route}`);
        store.update(s => {
            s.ui.route = route;
        });
        settle(0);
    },
    toggleDrawer() {
        const state = store.get();
        if (state.ui.route !== 'sessions' || state.ui.protoScenario === 'empty') return;
        state.ui.drawerOpen = !state.ui.drawerOpen;
        const ws = appEl.querySelector('.ag-sessions-workspace');
        if (ws) {
            ws.classList.toggle('drawer-open', state.ui.drawerOpen);
            ws.classList.toggle('drawer-closed', !state.ui.drawerOpen);
            const drawerWrap = ws.querySelector('.ag-drawer-wrap');
            const zone = ws.querySelector('#ag-edge-reveal-zone');
            const expandBtn = ws.querySelector('#btn-expand-drawer');
            const collapseBtn = ws.querySelector('#btn-collapse-drawer');
            const focusWasInDrawer = Boolean(drawerWrap?.contains(document.activeElement));
            const focusWasOnExpand = document.activeElement === expandBtn;
            if (drawerWrap) drawerWrap.inert = !state.ui.drawerOpen;
            if (zone) {
                zone.inert = state.ui.drawerOpen;
                zone.setAttribute('aria-hidden', String(state.ui.drawerOpen));
                if (state.ui.drawerOpen) zone.classList.remove('is-near');
            }
            if (expandBtn) {
                if (state.ui.drawerOpen) expandBtn.setAttribute('tabindex', '-1');
                else expandBtn.removeAttribute('tabindex');
            }
            if (!state.ui.drawerOpen) {
                zone?.classList.remove('is-near');
                if (focusWasInDrawer) {
                    expandBtn?.focus({ preventScroll: true });
                }
            } else if (state.ui.drawerOpen && focusWasOnExpand) {
                collapseBtn?.focus({ preventScroll: true });
            }
        } else {
            store.update(() => {});
        }
    },
    notePaneInteraction(paneId) {
        lastInteractedPaneId = paneId;
    },
    clickSession(sessionId, { split = false } = {}) {
        const existingWin = popoutWindows.get(sessionId);
        if (existingWin && !existingWin.closed) {
            existingWin.focus();
            return;
        }
        stepTo('#sessions');
        let actionTaken = null;
        let targetPaneId = null;
        store.update(s => {
            s.ui.route = 'sessions';
            const res = clickSessionInList(s.ui.layout, sessionId, { split });
            if (res.action === 'already-open') {
                if (s.ui.maximizedPaneId && s.ui.maximizedPaneId !== res.paneId) {
                    s.ui.maximizedPaneId = null;
                }
            } else if (res.action !== 'busy' && res.action !== 'full') {
                s.ui.maximizedPaneId = null;
            }
            s.ui.layout = res.layout;
            if (res.paneId) {
                lastInteractedPaneId = res.paneId;
                targetPaneId = res.paneId;
            }
            if (res.action !== 'busy' && res.action !== 'full' && res.action !== 'hidden') {
                const sess = s.sessions.find(x => x.id === sessionId);
                if (sess) sess.unread = false;
            }
            actionTaken = res.action;
        });
        if (actionTaken === 'already-open') {
            flashPane(targetPaneId);
        } else if (actionTaken === 'busy') {
            say('All panes are in use — click an open session to hide it, drag onto a pane to replace, or Ctrl+Click to split');
        } else if (actionTaken === 'full') {
            say('Workspace is full (4 panes) — click an open session to hide it, or drag onto a pane to replace');
        }
        settle(0);
    },
    hideSession(sessionId) {
        let hid = false;
        store.update(s => {
            const next = removeSessionFromLayout(s.ui.layout, sessionId);
            if (next !== s.ui.layout) {
                s.ui.layout = next;
                const maxPane = s.ui.maximizedPaneId ? findPaneById(s.ui.layout, s.ui.maximizedPaneId) : null;
                if (s.ui.maximizedPaneId && (!maxPane || maxPane.sessionId == null)) {
                    s.ui.maximizedPaneId = null;
                }
                hid = true;
            }
        });
        if (hid) say('Session hidden — still running in the Sessions list');
    },
    openSession(sessionId) {
        const existingWin = popoutWindows.get(sessionId);
        if (existingWin && !existingWin.closed) {
            existingWin.focus();
            return;
        }
        stepTo('#sessions');
        let actionTaken = null;
        let targetPaneId = null;
        store.update(s => {
            s.ui.route = 'sessions';
            const res = openSessionInLayout(s.ui.layout, sessionId);
            if (res.action === 'already-open') {
                if (s.ui.maximizedPaneId && s.ui.maximizedPaneId !== res.paneId) {
                    s.ui.maximizedPaneId = null;
                }
            } else if (res.action !== 'busy' && res.action !== 'full') {
                s.ui.maximizedPaneId = null;
            }
            s.ui.layout = res.layout;
            if (res.paneId) {
                lastInteractedPaneId = res.paneId;
                targetPaneId = res.paneId;
            }
            if (res.action !== 'busy' && res.action !== 'full') {
                const sess = s.sessions.find(x => x.id === sessionId);
                if (sess) sess.unread = false;
            }
            actionTaken = res.action;
        });
        if (actionTaken === 'already-open') {
            flashPane(targetPaneId);
        } else if (actionTaken === 'busy') {
            say('All panes are in use — drag onto a pane to replace it, hide one, or Ctrl+Click to split');
        } else if (actionTaken === 'full') {
            say('Workspace is full (4 panes) — drag onto a pane to replace it, or hide one first');
        }
        settle(0);
    },
    renameSession(sessionId, newTitle, ui = null) {
        const clean = String(newTitle ?? '').trim();
        if (!clean) return;
        store.update(s => {
            const sess = s.sessions.find(x => x.id === sessionId);
            if (!sess) return;
            sess.title = clean;
            sess.updatedAt = Date.now();
        });
        (ui?.say ?? say)('Session renamed');
    },
    togglePinSession(sessionId, ui = null) {
        let pinned = false;
        store.update(s => {
            const sess = s.sessions.find(x => x.id === sessionId);
            if (!sess) return;
            sess.pinned = !sess.pinned;
            pinned = sess.pinned;
        });
        (ui?.say ?? say)(pinned ? 'Pinned session to top' : 'Unpinned session');
    },
    toggleUnreadSession(sessionId, ui = null) {
        let unread = false;
        store.update(s => {
            const sess = s.sessions.find(x => x.id === sessionId);
            if (!sess) return;
            sess.unread = !sess.unread;
            unread = sess.unread;
        });
        (ui?.say ?? say)(unread ? 'Marked as unread' : 'Marked as read');
    },
    moveSessionToSection(sessionId, sectionId, ui = null) {
        let secName = null;
        store.update(s => {
            const sess = s.sessions.find(x => x.id === sessionId);
            if (!sess) return;
            sess.sectionId = sectionId || null;
            if (sectionId) {
                secName = s.ui.customSections.find(sec => sec.id === sectionId)?.name ?? null;
            }
        });
        (ui?.say ?? say)(secName ? `Moved to "${secName}"` : 'Removed from custom section');
    },
    promptNewSection(sessionId = null) {
        openNewSectionDialog(appEl, sessionId);
    },
    createSection(name, assignSessionId = null, ui = null) {
        const clean = String(name ?? '').trim();
        if (!clean) return;
        store.update(s => {
            const id = `sec-${Date.now()}`;
            if (!Array.isArray(s.ui.customSections)) s.ui.customSections = [];
            s.ui.customSections.push({ id, name: clean, collapsed: false });
            if (assignSessionId) {
                const sess = s.sessions.find(x => x.id === assignSessionId);
                if (sess) sess.sectionId = id;
            }
        });
        (ui?.say ?? say)(`Created section "${clean}"`);
    },
    renameSection(sectionId, newName, ui = null) {
        const clean = String(newName ?? '').trim();
        if (!clean) return;
        let renamed = false;
        store.update(s => {
            const sec = s.ui.customSections?.find(x => x.id === sectionId);
            if (!sec || sec.name === clean) return;
            sec.name = clean;
            renamed = true;
        });
        if (renamed) (ui?.say ?? say)(`Renamed section to "${clean}"`);
    },
    deleteSection(sectionId) {
        let removed = null;
        let removedIndex = -1;
        let affectedSessionIds = [];
        let savedOrder = null;
        store.update(s => {
            const idx = s.ui.customSections?.findIndex(x => x.id === sectionId) ?? -1;
            if (idx < 0) return;
            removedIndex = idx;
            removed = structuredClone(s.ui.customSections[idx]);
            const key = `sec:${sectionId}`;
            savedOrder = Array.isArray(s.ui.sessionOrderByGroup?.[key])
                ? [...s.ui.sessionOrderByGroup[key]]
                : null;
            s.ui.customSections = s.ui.customSections.filter(x => x.id !== sectionId);
            for (const sess of s.sessions) {
                if (sess.sectionId === sectionId) {
                    affectedSessionIds.push(sess.id);
                    sess.sectionId = null;
                }
            }
        });
        if (removed) {
            say(`Deleted section "${removed.name}" (sessions kept)`, {
                undo: () => {
                    store.update(s => {
                        if (!Array.isArray(s.ui.customSections)) s.ui.customSections = [];
                        if (!s.ui.customSections.some(x => x.id === removed.id)) {
                            const at = Math.max(0, Math.min(removedIndex, s.ui.customSections.length));
                            s.ui.customSections.splice(at, 0, removed);
                        }
                        for (const sid of affectedSessionIds) {
                            const sess = s.sessions.find(x => x.id === sid);
                            if (sess && !sess.sectionId) sess.sectionId = removed.id;
                        }
                        if (savedOrder) {
                            if (!s.ui.sessionOrderByGroup) s.ui.sessionOrderByGroup = {};
                            s.ui.sessionOrderByGroup[`sec:${removed.id}`] = savedOrder;
                        }
                    });
                },
            });
        }
    },
    forkSession(sessionId, ui = null) {
        let newId = null;
        store.update(s => {
            const idx = s.sessions.findIndex(x => x.id === sessionId);
            if (idx < 0) return;
            const orig = s.sessions[idx];
            newId = `s-fork-${Date.now()}`;
            const copy = structuredClone(orig);
            copy.id = newId;
            copy.title = `${orig.title} (copy)`;
            copy.state = 'idle';
            copy.waitingKind = null;
            copy.countdownId = null;
            copy.queuedMessages = [];
            copy.switchAtNextStop = null;
            copy.continueAtReset = null;
            copy.failedResume = null;
            copy.signedOutError = null;
            copy.backgroundTasks = [];
            copy.pinned = false;
            copy.unread = false;
            copy.updatedAt = Date.now();
            for (const it of copy.items ?? []) {
                if (it.streaming) it.streaming = false;
            }
            s.sessions.splice(idx + 1, 0, copy);
            s.ui.maximizedPaneId = null;
            const res = openSessionInLayout(s.ui.layout, newId, { split: true });
            s.ui.layout = res.layout;
            if (res.paneId) lastInteractedPaneId = res.paneId;
        });
        if (newId) (ui?.say ?? say)('Forked session as a copy');
    },
    endSession(sessionId, ui = null) {
        const win = popoutWindows.get(sessionId);
        const closedPopout = Boolean(win && !win.closed);
        if (closedPopout) {
            try { win.close(); } catch { /* ignore */ }
        }
        popoutWindows.delete(sessionId);
        store.update(s => {
            const sess = s.sessions.find(x => x.id === sessionId);
            if (!sess) return;
            sess.state = 'ended';
            sess.waitingKind = null;
            sess.countdownId = null;
            sess.queuedMessages = [];
            sess.switchAtNextStop = null;
            sess.continueAtReset = null;
            sess.failedResume = null;
            sess.signedOutError = null;
            sess.backgroundTasks = [];
            sess.unread = false;
            sess.updatedAt = Date.now();
            pruneEmptyCountdowns(s);
            s.ui.poppedOutIds = s.ui.poppedOutIds.filter(id => id !== sessionId);
            s.ui.layout = removeSessionFromLayout(s.ui.layout, sessionId);
            const panes = listPanes(s.ui.layout);
            if (s.ui.maximizedPaneId && !panes.some(p => p.id === s.ui.maximizedPaneId)) {
                s.ui.maximizedPaneId = null;
            }
        });
        // Show confirmation in the main window when ending closed the pop-out window.
        (closedPopout ? say : (ui?.say ?? say))('Session ended');
    },
    toggleInspector(paneId, rootEl = appEl) {
        if (!paneId) return;
        const state = store.get();
        if (!state.ui.inspectorOpenByPane) state.ui.inspectorOpenByPane = {};
        const isPopout = paneId.startsWith('popout-');
        const slotCount = countPanes(state.ui.layout);
        const isMax = state.ui.maximizedPaneId === paneId;
        const nextOpen = !isInspectorOpenForPane(state, paneId, slotCount, isMax, isPopout);
        state.ui.inspectorOpenByPane[paneId] = nextOpen;

        const scope = rootEl ?? appEl;
        const shell = scope?.querySelector?.(`[data-pane-root="${CSS.escape(paneId)}"]`);
        if (shell) {
            shell.classList.toggle('inspector-open', nextOpen);
            syncSlideOverInspectorInert(shell);
            const inspWrap = shell.querySelector('.ag-inspector-wrap');
            const toggleBtn = shell.querySelector('.ag-pane-actions [data-act="toggle-inspector"]');
            if (inspWrap) {
                const doc = shell.ownerDocument;
                const focusWasInInsp = Boolean(inspWrap.contains(doc.activeElement));
                inspWrap.inert = !nextOpen;
                if (!nextOpen && focusWasInInsp) {
                    toggleBtn?.focus({ preventScroll: true });
                }
            }
            if (toggleBtn) {
                toggleBtn.classList.toggle('ag-icon-lit', nextOpen);
                toggleBtn.setAttribute('aria-pressed', String(nextOpen));
                toggleBtn.title = nextOpen ? 'Hide inspector (Ctrl+I)' : 'Show inspector (Ctrl+I)';
            }
        } else {
            store.update(() => {});
        }
    },
    applyLayout(preset) {
        store.update(s => {
            const popped = new Set(s.ui.poppedOutIds);
            const availableIds = s.sessions
                .filter(x => isLiveSession(x) && !popped.has(x.id))
                .map(x => x.id);
            s.ui.maximizedPaneId = null;
            s.ui.layout = applyLayoutPreset(s.ui.layout, preset, availableIds);
            const first = listOccupiedPanes(s.ui.layout)[0];
            if (first) lastInteractedPaneId = first.id;
        });
        say(`Layout: ${LAYOUT_LABELS[preset] ?? preset}`);
    },
    openShortcuts() {
        openShortcutsDialog(appEl);
    },
    popOutSession(sessionId) {
        const existing = popoutWindows.get(sessionId);
        if (existing && !existing.closed) {
            existing.focus();
            return;
        }
        const features = 'width=760,height=840,menubar=no,toolbar=no,location=no,status=no,resizable=yes';
        const win = window.open(`./popout.html?session=${encodeURIComponent(sessionId)}`, `agora-popout-${sessionId}`, features);
        if (!win) {
            say('Popup blocked by browser — allow popups for localhost to test pop-out windows');
            return;
        }
        popoutWindows.set(sessionId, win);
        store.update(s => {
            const sess = s.sessions.find(x => x.id === sessionId);
            if (sess) sess.unread = false;
            if (!s.ui.poppedOutIds.includes(sessionId)) s.ui.poppedOutIds.push(sessionId);
            s.ui.layout = removeSessionFromLayout(s.ui.layout, sessionId);
            const panes = listPanes(s.ui.layout);
            if (s.ui.maximizedPaneId && !panes.some(p => p.id === s.ui.maximizedPaneId)) {
                s.ui.maximizedPaneId = null;
            }
        });
        say('Session popped out into its own window');
    },
    dockBackSession(sessionId) {
        const win = popoutWindows.get(sessionId);
        popoutWindows.delete(sessionId);
        if (win && !win.closed) {
            try { win.close(); } catch { /* ignore */ }
        }
        let actionTaken = null;
        store.update(s => {
            s.ui.poppedOutIds = s.ui.poppedOutIds.filter(id => id !== sessionId);
            const res = openSessionInLayout(s.ui.layout, sessionId, { split: true });
            s.ui.layout = res.layout;
            if (res.paneId) lastInteractedPaneId = res.paneId;
            actionTaken = res.action;
        });
        window.focus();
        say(actionTaken === 'full'
            ? 'Session returned to the Sessions list (workspace already has 4 panes)'
            : 'Session docked back into workspace');
    },
    switchSession(sessionId, toAccountId, sendContinue, opts = {}) {
        const notify = opts.say ?? say;
        const automatic = Boolean(opts.automatic);
        const prevState = store.get();
        const prevSess = prevState.sessions.find(x => x.id === sessionId);
        const targetAcc = prevState.accounts.find(a => a.id === toAccountId);
        if (!prevSess || !targetAcc) return;
        if (prevSess.backgroundTasks?.length > 0) {
            notify('Stop running background work before switching accounts');
            return;
        }
        if (targetAcc.state === 'refused' || targetAcc.state === 'signed-out') {
            notify(`${targetAcc.name} cannot accept switches right now`);
            return;
        }
        if (automatic && (targetAcc.state === 'on-credits' || !targetAcc.offer.models.some(m => m.id === prevSess.model))) {
            return;
        }
        let sentQueuedInstead = false;
        let returnedQueued = [];
        store.update(s => {
            const sess = s.sessions.find(x => x.id === sessionId);
            const toAcc = s.accounts.find(a => a.id === toAccountId);
            if (!sess || !toAcc) return;
            const fromAcc = s.accounts.find(a => a.id === sess.accountId);
            const targetCli = s.clis[sess.cli];
            const now = Date.now();
            const wasLimit = sess.state === 'stopped-limit';
            const reasonKey = wasLimit ? 'limit' : 'owner';

            // Cancel pending permission requests on switch (§7.2 step 1); questions remain shown.
            for (const it of sess.items ?? []) {
                if (it.kind === 'permission' && !it.resolved) it.resolved = 'cancelled';
            }

            // Model fallback when the target account's offer lacks the session's model (§7.2).
            let fallbackNote = null;
            const targetModels = toAcc.offer.models ?? [];
            if (targetModels.length && !targetModels.some(m => m.id === sess.model)) {
                const oldLabel = fromAcc?.offer.models?.find(m => m.id === sess.model)?.label ?? sess.model;
                const fallback = targetModels[0];
                sess.model = fallback.id;
                sess.modelChangedByCli = true;
                fallbackNote = `${oldLabel} unavailable on ${toAcc.name}, fell back to ${fallback.label}`;
                sess.modelChangeNote = fallbackNote;
                if (Array.isArray(fallback.efforts) && fallback.efforts.length && !fallback.efforts.includes(sess.effort)) {
                    sess.effort = fallback.efforts[fallback.efforts.length - 1];
                }
            } else {
                sess.modelChangedByCli = false;
                sess.modelChangeNote = null;
            }

            // Record skills the new account lacks compared to the old account (§7.2).
            const targetSkills = new Set(toAcc.offer.skills ?? []);
            sess.lacksAfterSwitch = (fromAcc?.offer.skills ?? [])
                .filter(sk => !targetSkills.has(sk))
                .map(sk => `Skill /${sk}`);

            sess.previousAccounts.push({
                accountId: sess.accountId,
                from: sess.updatedAt,
                to: now,
                reason: reasonKey,
                automatic,
            });
            sess.accountId = toAccountId;

            const queued = Array.isArray(sess.queuedMessages) ? sess.queuedMessages : [];
            let firstQueued = null;
            if (wasLimit && sendContinue && queued.length > 0) {
                firstQueued = queued.shift();
                sentQueuedInstead = true;
            } else if (queued.length > 0) {
                returnedQueued = [...queued];
                sess.queuedMessages = [];
            }

            const hasPendingQuestion = (sess.items ?? []).some(it => it.kind === 'question' && !it.answered);
            if (sendContinue) {
                sess.state = 'working';
                sess.activeStepStartedAt = now;
                sess.activeStepLabel = firstQueued ? 'Thinking' : `Continuing on ${toAcc.name}`;
                sess.waitingKind = null;
            } else if (hasPendingQuestion) {
                sess.state = 'waiting';
                sess.waitingKind = 'question';
            } else {
                sess.state = 'idle';
                sess.waitingKind = null;
            }

            sess.countdownId = null;
            sess.continueAtReset = null;
            sess.switchAtNextStop = null;
            sess.failedResume = null;
            sess.signedOutError = null;
            sess.limitReason = null;
            sess.remindAtReset = false;
            sess.updatedAt = now;
            const reasonText = opts.reason ?? (
                automatic
                    ? 'Automatic switch at limit'
                    : wasLimit
                        ? (sendContinue ? 'Stopped at limit (switched and continued)' : 'Stopped at limit (switched only)')
                        : 'Switched by owner'
            ) + (fallbackNote ? ` (${fallbackNote})` : '');
            sess.items.push({
                id: `sw-${now}`,
                kind: 'switch',
                time: now,
                from: fromAcc?.name ?? 'Previous',
                to: toAcc.name,
                reason: reasonText,
                automatic,
            });
            if (firstQueued) {
                sess.items.push({
                    id: `u-${now + 1}`,
                    kind: 'user',
                    time: now + 1,
                    text: firstQueued.text || '(image attached)',
                    files: firstQueued.files?.length ? [...firstQueued.files] : undefined,
                    images: firstQueued.images?.length ? [...firstQueued.images] : undefined,
                    rewindable: Boolean(targetCli?.supportsRewind),
                });
            }
            pruneEmptyCountdowns(s);
        });
        if (returnedQueued.length > 0) {
            returnQueuedToComposer(sessionId, returnedQueued);
            store.update(() => {});
        }
        notify(
            sentQueuedInstead
                ? `Switched to ${targetAcc.name} and sent queued message`
                : returnedQueued.length > 0
                    ? `Switched to ${targetAcc.name}; queued ${returnedQueued.length === 1 ? 'message' : 'messages'} returned to box`
                    : (sendContinue ? `Switched to ${targetAcc.name} and sent Continue` : `Switched to ${targetAcc.name}`)
        );
    },
    switchAll(fromAccountId, toAccountId, opts = {}) {
        const notify = opts.say ?? say;
        const automatic = Boolean(opts.automatic);
        const countdownId = opts.countdownId ?? null;
        const targetAcc = store.get().accounts.find(a => a.id === toAccountId);
        if (!targetAcc || targetAcc.state === 'refused' || targetAcc.state === 'signed-out') return;
        if (automatic && targetAcc.state === 'on-credits') return;
        let moved = 0;
        let skipped = 0;
        store.update(s => {
            const now = Date.now();
            for (const cd of s.countdowns) {
                if (cd.fromAccountId === fromAccountId && (!countdownId || cd.id === countdownId)) {
                    cd.active = false;
                }
            }
            const fromAcc = s.accounts.find(a => a.id === fromAccountId);
            const toAcc = s.accounts.find(a => a.id === toAccountId);
            if (!toAcc) return;
            const targetModels = toAcc.offer.models ?? [];
            const targetSkills = new Set(toAcc.offer.skills ?? []);

            for (const sess of s.sessions) {
                if (sess.state !== 'stopped-limit' || sess.accountId !== fromAccountId) continue;
                if (sess.backgroundTasks?.length > 0 || sess.queuedMessages?.length > 0) {
                    skipped++;
                    continue;
                }
                if (automatic) {
                    if (sess.exemptFromAutomations) { skipped++; continue; }
                    if (countdownId && sess.countdownId !== countdownId) continue;
                    if (targetModels.length && !targetModels.some(m => m.id === sess.model)) { skipped++; continue; }
                }

                for (const it of sess.items ?? []) {
                    if (it.kind === 'permission' && !it.resolved) it.resolved = 'cancelled';
                }

                let fallbackNote = null;
                if (targetModels.length && !targetModels.some(m => m.id === sess.model)) {
                    const oldLabel = fromAcc?.offer.models?.find(m => m.id === sess.model)?.label ?? sess.model;
                    const fallback = targetModels[0];
                    sess.model = fallback.id;
                    sess.modelChangedByCli = true;
                    fallbackNote = `${oldLabel} unavailable on ${toAcc.name}, fell back to ${fallback.label}`;
                    sess.modelChangeNote = fallbackNote;
                    if (Array.isArray(fallback.efforts) && fallback.efforts.length && !fallback.efforts.includes(sess.effort)) {
                        sess.effort = fallback.efforts[fallback.efforts.length - 1];
                    }
                } else {
                    sess.modelChangedByCli = false;
                    sess.modelChangeNote = null;
                }

                sess.lacksAfterSwitch = (fromAcc?.offer.skills ?? [])
                    .filter(sk => !targetSkills.has(sk))
                    .map(sk => `Skill /${sk}`);

                sess.previousAccounts.push({
                    accountId: sess.accountId,
                    from: sess.updatedAt,
                    to: now,
                    reason: 'limit',
                    automatic,
                });
                sess.accountId = toAccountId;
                sess.state = 'working';
                sess.activeStepStartedAt = now;
                sess.activeStepLabel = `Continuing on ${toAcc.name}`;
                sess.waitingKind = null;
                sess.countdownId = null;
                sess.continueAtReset = null;
                sess.switchAtNextStop = null;
                sess.limitReason = null;
                sess.remindAtReset = false;
                sess.updatedAt = now;
                sess.items.push({
                    id: `sw-${now}-${moved}`,
                    kind: 'switch',
                    time: now,
                    from: fromAcc?.name ?? 'Previous',
                    to: toAcc.name,
                    reason: (automatic ? 'Automatic switch at limit' : 'Switched all stopped sessions at limit')
                        + (fallbackNote ? ` (${fallbackNote})` : ''),
                    automatic,
                });
                moved++;
            }
            pruneEmptyCountdowns(s);
        });
        if (moved > 0) {
            const skipNote = skipped > 0 ? ` (${skipped} skipped)` : '';
            notify(
                automatic
                    ? `Automatically switched ${moved} stopped ${moved === 1 ? 'session' : 'sessions'} to ${targetAcc.name} and continued${skipNote}`
                    : `Switched ${moved} stopped ${moved === 1 ? 'session' : 'sessions'} to ${targetAcc.name} and continued${skipNote}`
            );
        } else if (skipped > 0 && !automatic) {
            notify(`No sessions switched (${skipped} skipped — stop background work or clear queued messages first)`);
        }
    },
    refreshLimits() {
        store.update(s => {
            const now = Date.now();
            for (const acc of s.accounts) acc.lastReadAt = now;
        });
        say('Refreshed limit figures for all accounts');
    },
    requestQuit() {
        openQuitDialog(appEl, store);
    },
    openNewSessionStub() {
        openNextScreenNote(
            appEl,
            'Start dialog — Screen 2',
            'The start dialog (folder, CLI, account auto-fill, model/effort/mode as the CLI\'s own, worktree/add-dir options, and resume from shared history) is built next in Screen 2 once Screen 1 is agreed.'
        );
    },
    openSwitchDialogStub(session) {
        openNextScreenNote(
            appEl,
            session.state === 'working' ? 'Switch at next stop — Screen 2' : 'Switch dialog — Screen 2',
            'The full switch dialog (account order, limit figures and age, context size, paid-from-credits label, and missing model/skills check) is built next in Screen 2. Meanwhile you can try Switch and continue / Switch all directly from any limit-stopped session.'
        );
    },
};

// Same-origin bridge for prototype pop-out windows.
window.__agoraPopoutBridge = {
    store,
    actions,
    composerState: getSharedComposerState(),
    notifyPopoutClosed(sessionId) {
        const hadWin = popoutWindows.delete(sessionId);
        const wasPopped = store.get().ui.poppedOutIds.includes(sessionId);
        if (!hadWin && !wasPopped) return;
        store.update(s => {
            s.ui.poppedOutIds = s.ui.poppedOutIds.filter(id => id !== sessionId);
        });
    },
};

function renderPlaceholderScreen(mainEl, title, summary) {
    mainEl.innerHTML = `
        <section class="ag-page">
            <div class="hk-list-top">
                <div class="hk-list-title">
                    <h1 class="hk-title">${title}</h1>
                </div>
            </div>
            <div class="hk-empty ag-empty-card">
                <p>${summary}</p>
                <button type="button" class="hk-button primary" id="back-to-sessions">Back to Sessions</button>
            </div>
        </section>
    `;
    mainEl.querySelector('#back-to-sessions')?.addEventListener('click', () => actions.navigate('sessions'));
}

function renderSettingsScreen(mainEl, store, actions) {
    const state = store.get();
    const transcript = normalizeTranscript(state);
    const presetEntries = Object.entries(TRANSCRIPT_PRESETS);

    mainEl.innerHTML = `
        <section class="ag-page ag-settings-page">
            <div class="hk-list-top">
                <div class="hk-list-title">
                    <h1 class="hk-title">Settings</h1>
                </div>
            </div>

            <div class="ag-settings-card" aria-labelledby="ag-set-transcript-title">
                <div class="ag-settings-card-head">
                    <h2 class="ag-settings-card-title" id="ag-set-transcript-title">Transcript view</h2>
                    <p class="hk-note">Applies globally to every session stream across all CLIs.</p>
                </div>

                <div class="ag-settings-preset-grid" role="group" aria-label="Transcript presets">
                    ${presetEntries.map(([key, def]) => `
                        <button type="button" class="ag-preset-btn ${transcript.preset === key ? 'is-active' : ''}" data-global-transcript-preset="${esc(key)}">
                            <span class="ag-preset-name">${esc(def.label)}</span>
                            <span class="hk-note">${esc(def.desc)}</span>
                        </button>
                    `).join('')}
                </div>

                <div class="ag-toggle-checks ag-settings-checks">
                    <label class="ag-check-row">
                        <input type="checkbox" data-global-transcript-flag="showThinking" ${transcript.showThinking ? 'checked' : ''}>
                        <span>Show thinking blocks open by default</span>
                    </label>
                    <label class="ag-check-row">
                        <input type="checkbox" data-global-transcript-flag="groupTools" ${transcript.groupTools ? 'checked' : ''}>
                        <span>Group consecutive read and search steps</span>
                    </label>
                    <label class="ag-check-row">
                        <input type="checkbox" data-global-transcript-flag="expandDiffs" ${transcript.expandDiffs ? 'checked' : ''}>
                        <span>Expand full diffs without truncation</span>
                    </label>
                    <label class="ag-check-row">
                        <input type="checkbox" data-global-transcript-flag="showTurnStats" ${transcript.showTurnStats ? 'checked' : ''}>
                        <span>Always show turn token counts and timing</span>
                    </label>
                </div>
            </div>

            <div class="hk-empty ag-empty-card">
                <p>Remaining settings (themes &amp; animations, automations &amp; countdowns, notifications, health checks, status-line setup, and sync) are planned for Screen 5 of Part 1.</p>
                <button type="button" class="hk-button primary" id="back-to-sessions">Back to Sessions</button>
            </div>
        </section>
    `;

    for (const btn of mainEl.querySelectorAll('[data-global-transcript-preset]')) {
        btn.addEventListener('click', () => {
            const key = btn.dataset.globalTranscriptPreset;
            const def = TRANSCRIPT_PRESETS[key];
            if (!def) return;
            store.update(s => {
                s.ui.transcript = {
                    preset: key,
                    showThinking: def.showThinking,
                    groupTools: def.groupTools,
                    expandDiffs: def.expandDiffs,
                    showTurnStats: def.showTurnStats,
                };
            });
            say(`Transcript view: ${def.label}`);
        });
    }

    for (const cb of mainEl.querySelectorAll('[data-global-transcript-flag]')) {
        cb.addEventListener('change', () => {
            const flag = cb.dataset.globalTranscriptFlag;
            const checked = cb.checked;
            store.update(s => {
                s.ui.transcript = { ...normalizeTranscript(s), preset: 'custom', [flag]: checked };
            });
        });
    }

    mainEl.querySelector('#back-to-sessions')?.addEventListener('click', () => actions.navigate('sessions'));
}

function render() {
    if (isPrototype) renderProtoBar(protoHost, store, actions);
    renderShell(appEl, store, actions, mainEl => {
        withPreservedPopover(mainEl, () => {
            const route = store.get().ui.route;
            if (route === 'sessions') {
                renderSessionsScreen(mainEl, store, actions);
            } else if (route === 'overview') {
                renderPlaceholderScreen(mainEl, 'Overview', 'Planned for Screen 3 of Part 1: accounts and live limit windows side by side, what needs attention, active sessions glance, folder rules & defaults, and unassigned outside sessions.');
            } else if (route === 'statistics') {
                renderPlaceholderScreen(mainEl, 'Statistics', 'Planned for Screen 4 of Part 1: historical usage, cache savings, per-account / per-CLI / per-PC breakdowns, and past session archive.');
            } else {
                renderSettingsScreen(mainEl, store, actions);
            }
        });
    });
    pruneFindHighlights(document);
}

store.subscribe(render);

// Sync initial route from URL hash and listen to Back/Forward.
store.update(s => { s.ui.route = routeFromHash(); });

window.addEventListener('popstate', () => {
    const next = routeFromHash();
    if (next === store.get().ui.route) return;
    store.update(s => { s.ui.route = next; });
    const saved = placeOfStep();
    settle(saved ?? 0);
});

// Keyboard shortcuts: Ctrl+B (drawer), Ctrl+F (find), Ctrl+K (quick jump), Ctrl+I (inspector),
// Alt+1..4 (layout presets), R/P/U (rename/pin/unread), ? (shortcuts cheat sheet).
window.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();

    if (mod && !e.shiftKey && !e.altKey && key === 'b') {
        const st = store.get();
        if (st.ui.route !== 'sessions' || st.ui.protoScenario === 'empty' || topLayer()) return;
        e.preventDefault();
        actions.toggleDrawer();
        return;
    }
    if (mod && !e.shiftKey && !e.altKey && key === 'f') {
        const st = store.get();
        if (st.ui.route !== 'sessions' || st.ui.protoScenario === 'empty' || topLayer()) return;
        const target = getTargetOccupiedPane(st);
        if (!target) return;
        e.preventDefault();
        openSessionFind(appEl, target.id);
        return;
    }
    if (mod && !e.shiftKey && !e.altKey && key === 'i') {
        const st = store.get();
        if (st.ui.route !== 'sessions' || st.ui.protoScenario === 'empty' || topLayer()) return;
        const target = getTargetOccupiedPane(st);
        if (!target) return;
        e.preventDefault();
        actions.toggleInspector(target.id);
        return;
    }
    if (mod && !e.shiftKey && !e.altKey && key === 'k') {
        if (e.defaultPrevented || topLayer()) return;
        e.preventDefault();
        openQuickJump(appEl, store, actions);
        return;
    }

    if (e.altKey && !mod && !e.shiftKey && ['1', '2', '3', '4'].includes(e.key)) {
        const st = store.get();
        if (st.ui.route !== 'sessions' || st.ui.protoScenario === 'empty' || topLayer()) return;
        const map = { '1': '1', '2': '2-cols', '3': '2-rows', '4': '4-grid' };
        e.preventDefault();
        actions.applyLayout(map[e.key]);
        return;
    }

    if (e.key === 'Escape' && !e.defaultPrevented && !topLayer()) {
        const st = store.get();
        if (st.ui.route === 'sessions' && st.ui.protoScenario !== 'empty') {
            const target = getTargetOccupiedPane(st);
            const shell = target ? appEl.querySelector(`[data-pane-root="${CSS.escape(target.id)}"]`) : null;
            if (shell && shell.classList.contains('inspector-open') && shell.clientWidth > 0 && shell.clientWidth < 760) {
                e.preventDefault();
                actions.toggleInspector(target.id);
                shell.querySelector('.ag-pane-actions [data-act="toggle-inspector"]')?.focus({ preventScroll: true });
                return;
            }
        }
    }

    if (e.defaultPrevented || mod || e.altKey || isTypingTarget(e.target) || topLayer()) return;

    if (e.key === '?') {
        e.preventDefault();
        actions.openShortcuts();
        return;
    }

    const st = store.get();
    if (e.shiftKey || st.ui.route !== 'sessions' || st.ui.protoScenario === 'empty') return;
    const target = getTargetOccupiedPane(st);
    if (!target) return;

    if (key === 'r') {
        e.preventDefault();
        startSessionRename(appEl, target.id);
    } else if (key === 'p') {
        e.preventDefault();
        actions.togglePinSession(target.sessionId);
    } else if (key === 'u') {
        e.preventDefault();
        actions.toggleUnreadSession(target.sessionId);
    }
});

// Live 1-second ticker for clock-anchored countdowns (and prototype auto-switch completions).
setInterval(() => {
    if (isPrototype) {
        const state = store.get();
        const now = Date.now();
        let expiredCd = null;
        for (const cd of state.countdowns) {
            if (cd.active && cd.endsAt <= now) {
                expiredCd = cd;
                break;
            }
        }
        if (expiredCd) {
            actions.switchAll(expiredCd.fromAccountId, expiredCd.toAccountId, {
                automatic: true,
                countdownId: expiredCd.id,
            });
            return;
        }
    }
    tickLiveCountdowns(appEl, store);
}, 1000);
