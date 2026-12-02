// Narrow centered-rail desktop shell (INTERFACE.md, On the desktop: 80 px rail, three centered
// places — Overview, Sessions, Statistics — and Settings at the foot with an amber health mark).

import { iconSvg } from './house-kit/icons.js';
import { closeDialog, openDialog, say } from './house-kit/layers.js';

export function renderShell(appEl, store, actions, renderMain) {
    const state = store.get();
    const hasHealthWarn = state.ui.protoScenario !== 'empty' && state.healthChecks.some(h => h.status === 'warn');
    const route = state.ui.route;

    appEl.innerHTML = `
        <nav class="hk-rail hk-middle" aria-label="Main places">
            <div class="hk-rail-places">
                <a class="hk-place" href="#overview" data-route="overview" ${route === 'overview' ? 'aria-current="page"' : ''}>
                    ${iconSvg('patterns')}
                    <span>Overview</span>
                </a>
                <a class="hk-place" href="#sessions" data-route="sessions" ${route === 'sessions' ? 'aria-current="page"' : ''}>
                    ${iconSvg('messages')}
                    <span>Sessions</span>
                </a>
                <a class="hk-place" href="#statistics" data-route="statistics" ${route === 'statistics' ? 'aria-current="page"' : ''}>
                    ${iconSvg('highest-first')}
                    <span>Statistics</span>
                </a>
            </div>
            <div class="hk-rail-foot">
                <a class="hk-place ag-rail-health-host" href="#settings" data-route="settings" ${route === 'settings' ? 'aria-current="page"' : ''}>
                    ${iconSvg('settings')}
                    ${hasHealthWarn ? '<span class="ag-health-dot" title="A health check needs attention"></span>' : ''}
                    <span>Settings</span>
                </a>
            </div>
        </nav>

        <main class="ag-main" id="main-screen"></main>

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

    for (const link of appEl.querySelectorAll('.hk-rail a[data-route]')) {
        link.addEventListener('click', e => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            actions.navigate(link.dataset.route);
        });
    }

    const quitConfirm = appEl.querySelector('#quit-confirm-btn');
    quitConfirm?.addEventListener('click', () => {
        const dialog = appEl.querySelector('#quit-dialog');
        closeDialog(dialog, 'done');
        say('All managed CLI processes ended cleanly; terminal sessions left running');
    });

    const mainEl = appEl.querySelector('#main-screen');
    renderMain(mainEl);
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
