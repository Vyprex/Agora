// Agora UI entry point: boots the house kit, routes between places, wires the prototype bar
// (when isPrototype is true), manages pop-out windows, and ticks clock-anchored countdowns.

import './house-kit/controls.js';
import './house-kit/layers.js';
import './house-kit/marker.js';
import './house-kit/scrollbar.js';
import './house-kit/tooltip.js';
import './house-kit/topbar.js';
import { motionStore, themeStore } from './house-kit/theme.js';
import { placeOfStep, settle, startPlaces, stepTo } from './house-kit/places.js';
import { say, topLayer } from './house-kit/layers.js';
import { createStore, isPrototype } from './data.js';
import { renderProtoBar } from './proto/bar.js';
import { openNextScreenNote, openQuickJump, openQuitDialog, renderShell, syncShellHeader } from './shell.js';
import { renderSessionsScreen } from './screens/sessions.js';
import { openSessionFind, pruneFindHighlights, tickLiveCountdowns } from './session-view.js';
import { clickSessionInList, findPaneById, listOccupiedPanes, listPanes, openSessionInLayout, removeSessionFromLayout } from './workspace.js';

themeStore('agora');
motionStore('agora');
startPlaces('agora');

const store = createStore();
const appEl = document.getElementById('app');
const protoHost = document.getElementById('proto-bar-host');
const popoutWindows = new Map();
let lastInteractedPaneId = null;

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
            syncShellHeader(appEl, store);
        } else {
            store.update(() => {});
        }
    },
    notePaneInteraction(paneId) {
        lastInteractedPaneId = paneId;
    },
    clickSession(sessionId) {
        const existingWin = popoutWindows.get(sessionId);
        if (existingWin && !existingWin.closed) {
            existingWin.focus();
            return;
        }
        stepTo('#sessions');
        let actionTaken = null;
        store.update(s => {
            s.ui.route = 'sessions';
            s.ui.maximizedPaneId = null;
            const res = clickSessionInList(s.ui.layout, sessionId);
            s.ui.layout = res.layout;
            if (res.paneId) lastInteractedPaneId = res.paneId;
            actionTaken = res.action;
        });
        if (actionTaken === 'hidden') {
            say('Session hidden — still running in the Sessions list');
        } else if (actionTaken === 'full') {
            say('Workspace is full (4 panes) — drag onto a pane to replace it, or hide one first');
        }
        settle(0);
    },
    openSession(sessionId) {
        const existingWin = popoutWindows.get(sessionId);
        if (existingWin && !existingWin.closed) {
            existingWin.focus();
            return;
        }
        stepTo('#sessions');
        let actionTaken = null;
        store.update(s => {
            s.ui.route = 'sessions';
            s.ui.maximizedPaneId = null;
            const res = openSessionInLayout(s.ui.layout, sessionId);
            s.ui.layout = res.layout;
            if (res.paneId) lastInteractedPaneId = res.paneId;
            actionTaken = res.action;
        });
        if (actionTaken === 'full') {
            say('Workspace is full (4 panes) — drag onto a pane to replace it, or hide one first');
        }
        settle(0);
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
            const res = openSessionInLayout(s.ui.layout, sessionId);
            s.ui.layout = res.layout;
            if (res.paneId) lastInteractedPaneId = res.paneId;
            actionTaken = res.action;
        });
        window.focus();
        say(actionTaken === 'full'
            ? 'Session returned to the Sessions list (workspace already has 4 panes)'
            : 'Session docked back into workspace');
    },
    switchSession(sessionId, toAccountId, sendContinue) {
        const prevState = store.get();
        const targetAcc = prevState.accounts.find(a => a.id === toAccountId);
        store.update(s => {
            const sess = s.sessions.find(x => x.id === sessionId);
            if (!sess || !targetAcc) return;
            const fromAcc = s.accounts.find(a => a.id === sess.accountId);
            sess.previousAccounts.push({
                accountId: sess.accountId,
                from: sess.updatedAt - 20 * 60_000,
                to: Date.now(),
                reason: sess.state === 'stopped-limit' ? 'limit' : 'owner',
                automatic: false,
            });
            sess.accountId = toAccountId;
            sess.state = sendContinue ? 'working' : 'idle';
            sess.countdownId = null;
            sess.continueAtReset = null;
            sess.failedResume = null;
            sess.updatedAt = Date.now();
            sess.items.push({
                id: `sw-${Date.now()}`,
                kind: 'switch',
                time: Date.now(),
                from: fromAcc?.name ?? 'Previous',
                to: targetAcc.name,
                reason: sendContinue ? 'Switched and continued' : 'Switched by owner',
                automatic: false,
            });
        });
        say(sendContinue ? `Switched to ${targetAcc?.name ?? 'account'} and sent Continue` : `Switched to ${targetAcc?.name ?? 'account'}`);
    },
    switchAll(fromAccountId, toAccountId) {
        const targetAcc = store.get().accounts.find(a => a.id === toAccountId);
        let moved = 0;
        store.update(s => {
            for (const cd of s.countdowns) {
                if (cd.fromAccountId === fromAccountId) cd.active = false;
            }
            const fromAcc = s.accounts.find(a => a.id === fromAccountId);
            for (const sess of s.sessions) {
                if (sess.state !== 'stopped-limit' || sess.accountId !== fromAccountId) continue;
                sess.accountId = toAccountId;
                sess.state = 'working';
                sess.countdownId = null;
                sess.updatedAt = Date.now();
                sess.items.push({
                    id: `sw-${Date.now()}-${moved}`,
                    kind: 'switch',
                    time: Date.now(),
                    from: fromAcc?.name ?? 'Previous',
                    to: targetAcc?.name ?? 'Next',
                    reason: 'Switched all stopped sessions at limit',
                    automatic: false,
                });
                moved++;
            }
        });
        say(`Switched ${moved} stopped ${moved === 1 ? 'session' : 'sessions'} to ${targetAcc?.name ?? 'account'} and continued`);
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
    notifyPopoutClosed(sessionId) {
        popoutWindows.delete(sessionId);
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

function render() {
    if (isPrototype) renderProtoBar(protoHost, store, actions);
    renderShell(appEl, store, actions, mainEl => {
        const route = store.get().ui.route;
        if (route === 'sessions') {
            renderSessionsScreen(mainEl, store, actions);
        } else if (route === 'overview') {
            renderPlaceholderScreen(mainEl, 'Overview', 'Planned for Screen 3 of Part 1: accounts and live limit windows side by side, what needs attention, active sessions glance, folder rules & defaults, and unassigned outside sessions.');
        } else if (route === 'statistics') {
            renderPlaceholderScreen(mainEl, 'Statistics', 'Planned for Screen 4 of Part 1: historical usage, cache savings, per-account / per-CLI / per-PC breakdowns, and past session archive.');
        } else {
            renderPlaceholderScreen(mainEl, 'Settings', 'Planned for Screen 5 of Part 1: themes & animations, automations & countdowns, notifications, health checks, status-line setup, and sync.');
        }
    });
    pruneFindHighlights(document);
}

store.subscribe(render);

// Sync initial route from URL hash and listen to Back/Forward.
store.update(s => { s.ui.route = routeFromHash(); });

window.addEventListener('popstate', () => {
    const next = routeFromHash();
    store.update(s => { s.ui.route = next; });
    const saved = placeOfStep();
    settle(saved ?? 0);
});

// Keyboard shortcuts: Ctrl+B toggles the Sessions list; Ctrl+F opens in-session Find; Ctrl+K opens Quick Jump.
window.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        if (store.get().ui.route !== 'sessions') return;
        e.preventDefault();
        actions.toggleDrawer();
        return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
        const st = store.get();
        if (st.ui.route !== 'sessions' || st.ui.protoScenario === 'empty' || topLayer()) return;
        const maxPane = st.ui.maximizedPaneId ? findPaneById(st.ui.layout, st.ui.maximizedPaneId) : null;
        const lastPane = lastInteractedPaneId ? findPaneById(st.ui.layout, lastInteractedPaneId) : null;
        const target = (maxPane && maxPane.sessionId)
            ? maxPane
            : (lastPane && lastPane.sessionId)
                ? lastPane
                : listOccupiedPanes(st.ui.layout)[0];
        if (!target) return;
        e.preventDefault();
        openSessionFind(appEl, target.id);
        return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        if (e.defaultPrevented || topLayer()) return;
        e.preventDefault();
        openQuickJump(appEl, store, actions);
    }
});

// Live 1-second ticker for clock-anchored countdowns and auto-switch completions.
setInterval(() => {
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
        actions.switchAll(expiredCd.fromAccountId, expiredCd.toAccountId);
        return;
    }
    tickLiveCountdowns(appEl, store);
}, 1000);
