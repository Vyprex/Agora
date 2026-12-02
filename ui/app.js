// Agora UI entry point: boots the house kit, routes between places, wires the prototype bar
// (when isPrototype is true), and ticks clock-anchored countdowns.

import './house-kit/controls.js';
import './house-kit/layers.js';
import './house-kit/marker.js';
import './house-kit/scrollbar.js';
import './house-kit/tooltip.js';
import { motionStore, themeStore } from './house-kit/theme.js';
import { placeOfStep, settle, startPlaces, stepTo } from './house-kit/places.js';
import { say } from './house-kit/layers.js';
import { createStore, isPrototype } from './data.js';
import { renderProtoBar } from './proto/bar.js';
import { openNextScreenNote, openQuitDialog, renderShell } from './shell.js';
import { renderSessionsScreen, tickLiveCountdowns } from './screens/sessions.js';

themeStore('agora');
motionStore('agora');
startPlaces('agora');

const store = createStore();
const appEl = document.getElementById('app');
const protoHost = document.getElementById('proto-bar-host');

const validRoutes = new Set(['sessions', 'accounts', 'usage', 'settings']);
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
            if (route === 'sessions' && s.ui.layoutVariant === 'list') s.ui.listOpenSessionId = null;
        });
        settle(0);
    },
    openSession(sessionId) {
        stepTo('#sessions');
        store.update(s => {
            s.ui.route = 'sessions';
            s.ui.activeSessionId = sessionId;
            if (s.ui.layoutVariant === 'list') s.ui.listOpenSessionId = sessionId;
        });
        settle(0);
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
        } else if (route === 'accounts') {
            renderPlaceholderScreen(mainEl, 'Accounts, rules & identities', 'Planned for Screen 3 of Part 1: account limit figures & pace, CLI sign-in flow, default accounts, folder rules, identities to assign, and the status-line step.');
        } else if (route === 'usage') {
            renderPlaceholderScreen(mainEl, 'Usage', 'Planned for Screen 4 of Part 1: a year of usage across 3 PCs by account, CLI, model, folder and session, cache share, API cost vs subscription price, and each session\'s detail page.');
        } else if (route === 'settings') {
            renderPlaceholderScreen(mainEl, 'Settings & Health', 'Planned for Screen 5 of Part 1: Health checks at top, refresh intervals, switching & automations, notification toggles, sharing between PCs, and themes & animations.');
        }
    });
}

store.update(s => { s.ui.route = routeFromHash(); });
store.subscribe(render);
render();
settle(placeOfStep());

addEventListener('popstate', () => {
    const next = routeFromHash();
    if (store.get().ui.route !== next) {
        store.update(s => { s.ui.route = next; });
    }
    settle(placeOfStep());
});

// Clock-anchored countdown ticker (runs only in prototype mode to demonstrate live countdowns).
if (isPrototype) {
    setInterval(() => {
        const state = store.get();
        const now = Date.now();
        let expired = false;
        for (const cd of state.countdowns) {
            if (cd.active && cd.endsAt <= now) expired = true;
        }
        if (expired) {
            store.update(s => {
                for (const cd of s.countdowns) {
                    if (cd.active && cd.endsAt <= now) {
                        cd.endsAt = now + cd.durationMs;
                    }
                }
            });
            return;
        }
        tickLiveCountdowns(appEl, state);
    }, 1000);
}
