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
import { capturePaneState, openSessionFind, renderSessionView, restorePaneFocus, setSharedComposerState, startSessionRename, tickLiveCountdowns, withPreservedPopover } from './session-view.js';

const themes = themeStore('agora');
const motions = motionStore('agora');
function applyThemeAndMotion() {
    const activePreset = chosenPreset(themes.load());
    paint(paletteOf(activePreset.background, activePreset.accent));
    const motion = motions.load();
    setMotion(motion.level, motion.off);
}
applyThemeAndMotion();
window.addEventListener('storage', e => {
    if (!e.key || e.key.startsWith('agora.')) applyThemeAndMotion();
});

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
    input.onkeydown = e => {
        if ((e.isComposing || e.keyCode === 229) && e.key === 'Enter') e.preventDefault();
    };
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

function renderDisconnected() {
    host.innerHTML = `
        <div class="hk-empty ag-popout-disconnected">
            <p>This session window is no longer connected to Agora.</p>
            <button type="button" class="hk-button primary" id="btn-close-win">Close window</button>
        </div>
    `;
    host.querySelector('#btn-close-win')?.addEventListener('click', () => window.close());
}

if (!bridge || !sessionId) {
    renderDisconnected();
} else {
    const { store, actions: openerActions, composerState } = bridge;
    if (composerState) setSharedComposerState(composerState);
    const localUi = { say };
    let dockedBack = false;
    let disconnected = false;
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
        if (disconnected) return;
        let state;
        try {
            state = store.get();
        } catch {
            handleDisconnect();
            return;
        }
        const session = state.sessions.find(s => s.id === sessionId);
        if (!session) {
            window.close();
            return;
        }
        document.title = `${session.title} — Agora`;
        const savedFocus = capturePaneState(host);
        withPreservedPopover(host, () => {
            renderSessionView(host, session, store, actions, {
                paneId: `popout-${sessionId}`,
                isPopout: true,
                onDockBack: () => {
                    dockedBack = true;
                    actions.dockBackSession(sessionId);
                    window.close();
                },
            });
        });
        restorePaneFocus(host, savedFocus);
    };

    const unsub = store.subscribe(draw);
    const handleDisconnect = () => {
        if (disconnected) return;
        disconnected = true;
        clearInterval(timer);
        try { unsub(); } catch { /* ignore */ }
        renderDisconnected();
    };

    const timer = setInterval(() => {
        if (!window.opener || window.opener.closed) {
            handleDisconnect();
            return;
        }
        try {
            tickLiveCountdowns(host, store);
        } catch {
            handleDisconnect();
        }
    }, 1000);
    try {
        window.opener?.addEventListener?.('pagehide', handleDisconnect);
    } catch { /* ignore */ }

    draw();

    const popPaneId = `popout-${sessionId}`;
    const isTypingTarget = el => {
        if (!el) return false;
        const t = el.tagName;
        return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || el.isContentEditable;
    };

    window.addEventListener('keydown', e => {
        if (disconnected) return;
        const mod = e.ctrlKey || e.metaKey;
        const key = e.key.toLowerCase();
        if (mod && !e.shiftKey && !e.altKey && key === 'f') {
            if (topLayer()) return;
            e.preventDefault();
            openSessionFind(host, popPaneId);
            return;
        }
        if (mod && !e.shiftKey && !e.altKey && key === 'i') {
            if (topLayer()) return;
            e.preventDefault();
            actions.toggleInspector(popPaneId, document);
            return;
        }
        if (e.key === 'Escape' && !e.defaultPrevented && !topLayer()) {
            const shell = host.querySelector(`[data-pane-root="${CSS.escape(popPaneId)}"]`);
            if (shell && shell.classList.contains('inspector-open') && shell.clientWidth > 0 && shell.clientWidth < 760) {
                e.preventDefault();
                actions.toggleInspector(popPaneId, document);
                shell.querySelector('.ag-pane-actions [data-act="toggle-inspector"]')?.focus({ preventScroll: true });
                return;
            }
        }
        if (e.defaultPrevented || mod || e.altKey || e.shiftKey || isTypingTarget(e.target) || topLayer()) return;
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

    window.addEventListener('beforeunload', () => {
        clearInterval(timer);
        try { window.opener?.removeEventListener?.('pagehide', handleDisconnect); } catch { /* ignore */ }
        try { unsub(); } catch { /* ignore */ }
        if (!dockedBack && !disconnected) {
            try { bridge.notifyPopoutClosed(sessionId); } catch { /* ignore */ }
        }
    });
}
