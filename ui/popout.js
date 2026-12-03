// Standalone pop-out window host for a single session.
// Connects directly to the opener's store in the browser prototype (and in Tauri v2, to the shared
// core over events) so actions stay synchronized in real time.

import './house-kit/controls.js';
import './house-kit/layers.js';
import './house-kit/marker.js';
import './house-kit/scrollbar.js';
import './house-kit/tooltip.js';
import { closeDialog, openDialog, say, topLayer } from './house-kit/layers.js';
import { iconSvg } from './house-kit/icons.js';
import { chosenPreset, motionStore, paint, paletteOf, setMotion, themeStore } from './house-kit/theme.js';
import { openSessionFind, renderSessionView, startSessionRename, tickLiveCountdowns, withPreservedPopover } from './session-view.js';

const themes = themeStore('agora');
const activePreset = chosenPreset(themes.load());
paint(paletteOf(activePreset.background, activePreset.accent));
const motion = motionStore('agora').load();
setMotion(motion.level, motion.off);

const host = document.getElementById('popout-host');
const params = new URLSearchParams(location.search);
const sessionId = params.get('session');
const bridge = window.opener?.__agoraPopoutBridge;

function openLocalNoteDialog(title, description) {
    let dlg = document.getElementById('popout-note-dialog');
    if (!dlg) {
        dlg = document.createElement('dialog');
        dlg.id = 'popout-note-dialog';
        dlg.className = 'hk-dialog';
        dlg.setAttribute('aria-labelledby', 'popout-note-title');
        dlg.innerHTML = `
            <div class="hk-dialog-body">
                <div class="hk-dialog-head">
                    <h2 class="hk-dialog-title" id="popout-note-title"></h2>
                    <button type="button" class="hk-icon-button small" data-close aria-label="Close">${iconSvg('close')}</button>
                </div>
                <p id="popout-note-desc"></p>
                <div class="hk-dialog-actions">
                    <button type="button" class="hk-button primary" data-close>Close</button>
                </div>
            </div>
        `;
        document.body.append(dlg);
    }
    dlg.querySelector('#popout-note-title').textContent = title;
    dlg.querySelector('#popout-note-desc').textContent = description;
    openDialog(dlg);
}

function openLocalNewSectionDialog(onCreate) {
    let dlg = document.getElementById('popout-section-dialog');
    if (!dlg) {
        dlg = document.createElement('dialog');
        dlg.id = 'popout-section-dialog';
        dlg.className = 'hk-dialog ag-section-dialog';
        dlg.setAttribute('aria-labelledby', 'popout-section-title');
        dlg.innerHTML = `
            <form class="hk-dialog-body" id="popout-section-form">
                <div class="hk-dialog-head">
                    <h2 class="hk-dialog-title" id="popout-section-title">New section</h2>
                    <button type="button" class="hk-icon-button small" data-close aria-label="Close">${iconSvg('close')}</button>
                </div>
                <p class="hk-note">Group related sessions in the drawer. You can drag sessions into it or reorder sections any time.</p>
                <input type="text" class="ag-dialog-input" id="popout-section-input" placeholder="e.g. Auth & release" maxlength="40" autocomplete="off" required>
                <div class="hk-dialog-actions">
                    <button type="button" class="hk-button" data-close>Cancel</button>
                    <button type="submit" class="hk-button primary">Create section</button>
                </div>
            </form>
        `;
        document.body.append(dlg);
    }
    const form = dlg.querySelector('#popout-section-form');
    const input = dlg.querySelector('#popout-section-input');
    input.value = '';
    form.onsubmit = e => {
        e.preventDefault();
        const name = input.value.trim();
        if (!name) return;
        closeDialog(dlg, 'done');
        onCreate(name);
    };
    openDialog(dlg);
    requestAnimationFrame(() => input.focus());
}

if (!bridge || !sessionId) {
    host.innerHTML = `
        <div class="hk-empty ag-popout-disconnected">
            <p>This session window is no longer connected to Agora.</p>
            <button type="button" class="hk-button primary" id="btn-close-win">Close window</button>
        </div>
    `;
    host.querySelector('#btn-close-win')?.addEventListener('click', () => window.close());
} else {
    const { store, actions: openerActions } = bridge;
    const localUi = { say };
    const actions = {
        ...openerActions,
        renameSession(sid, title) { openerActions.renameSession(sid, title, localUi); },
        togglePinSession(sid) { openerActions.togglePinSession(sid, localUi); },
        toggleUnreadSession(sid) { openerActions.toggleUnreadSession(sid, localUi); },
        moveSessionToSection(sid, secId) { openerActions.moveSessionToSection(sid, secId, localUi); },
        forkSession(sid) { openerActions.forkSession(sid, localUi); },
        endSession(sid) { openerActions.endSession(sid, localUi); },
        switchSession(sid, toAccId, sendContinue, opts = {}) {
            openerActions.switchSession(sid, toAccId, sendContinue, { ...opts, say });
        },
        switchAll(fromAccId, toAccId, opts = {}) {
            openerActions.switchAll(fromAccId, toAccId, { ...opts, say });
        },
        promptNewSection(sid = null) {
            openLocalNewSectionDialog(name => openerActions.createSection(name, sid, localUi));
        },
        openNewSessionStub() {
            openLocalNoteDialog(
                'Start dialog — Screen 2',
                'The start dialog (folder, CLI, account auto-fill, model/effort/mode as the CLI\'s own, worktree/add-dir options, and resume from shared history) is built next in Screen 2 once Screen 1 is agreed.'
            );
        },
        openSwitchDialogStub(sess) {
            openLocalNoteDialog(
                sess.state === 'working' || sess.backgroundTasks?.length ? 'Switch at next stop — Screen 2' : 'Switch dialog — Screen 2',
                'The full switch dialog (account order, limit figures and age, context size, paid-from-credits label, and missing model/skills check) is built next in Screen 2. Meanwhile you can try Switch and continue / Switch all directly from any limit-stopped session.'
            );
        },
    };

    const draw = () => {
        const state = store.get();
        const session = state.sessions.find(s => s.id === sessionId);
        if (!session) {
            window.close();
            return;
        }
        document.title = `${session.title} — Agora`;
        withPreservedPopover(host, () => {
            renderSessionView(host, session, store, actions, {
                paneId: `popout-${sessionId}`,
                isPopout: true,
                onDockBack: () => {
                    actions.dockBackSession(sessionId);
                    window.close();
                },
            });
        });
    };

    const unsub = store.subscribe(draw);
    draw();

    const popPaneId = `popout-${sessionId}`;
    const isTypingTarget = el => {
        if (!el) return false;
        const t = el.tagName;
        return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || el.isContentEditable;
    };

    window.addEventListener('keydown', e => {
        const mod = e.ctrlKey || e.metaKey;
        const key = e.key.toLowerCase();
        if (mod && !e.shiftKey && !e.altKey && key === 'f') {
            e.preventDefault();
            openSessionFind(host, popPaneId);
            return;
        }
        if (mod && !e.shiftKey && !e.altKey && key === 'i') {
            e.preventDefault();
            actions.toggleInspector(popPaneId);
            return;
        }
        if (mod || e.altKey || e.shiftKey || isTypingTarget(e.target) || topLayer()) return;
        if (key === 'r') {
            e.preventDefault();
            startSessionRename(host, popPaneId);
        } else if (key === 'p') {
            e.preventDefault();
            actions.togglePinSession(sessionId);
        } else if (key === 'u') {
            e.preventDefault();
            actions.toggleUnreadSession(sessionId);
        }
    });

    const timer = setInterval(() => tickLiveCountdowns(host, store), 1000);
    window.addEventListener('beforeunload', () => {
        clearInterval(timer);
        unsub();
        bridge.notifyPopoutClosed(sessionId);
    });
}
