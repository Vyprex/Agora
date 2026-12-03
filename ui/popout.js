// Standalone pop-out window host for a single session.
// Connects directly to the opener's store in the browser prototype (and in Tauri v2, to the shared
// core over events) so actions stay synchronized in real time.

import './house-kit/controls.js';
import './house-kit/layers.js';
import './house-kit/marker.js';
import './house-kit/scrollbar.js';
import './house-kit/tooltip.js';
import { topLayer } from './house-kit/layers.js';
import { motionStore, themeStore } from './house-kit/theme.js';
import { openSessionFind, renderSessionView, startSessionRename, tickLiveCountdowns, withPreservedPopover } from './session-view.js';

themeStore('agora');
motionStore('agora');

const host = document.getElementById('popout-host');
const params = new URLSearchParams(location.search);
const sessionId = params.get('session');
const bridge = window.opener?.__agoraPopoutBridge;

if (!bridge || !sessionId) {
    host.innerHTML = `
        <div class="hk-empty ag-popout-disconnected">
            <p>This session window is no longer connected to Agora.</p>
            <button type="button" class="hk-button primary" id="btn-close-win">Close window</button>
        </div>
    `;
    host.querySelector('#btn-close-win')?.addEventListener('click', () => window.close());
} else {
    const { store, actions } = bridge;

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
