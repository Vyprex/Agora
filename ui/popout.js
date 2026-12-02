// Standalone pop-out window host for a single session.
// Connects directly to the opener's store in the browser prototype (and in Tauri v2, to the shared
// core over events) so actions stay synchronized in real time.

import './house-kit/controls.js';
import './house-kit/layers.js';
import './house-kit/marker.js';
import './house-kit/scrollbar.js';
import './house-kit/tooltip.js';
import { motionStore, themeStore } from './house-kit/theme.js';
import { openSessionFind, renderSessionView, tickLiveCountdowns } from './session-view.js';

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
        renderSessionView(host, session, store, actions, {
            paneId: `popout-${sessionId}`,
            isPopout: true,
            onDockBack: () => {
                actions.dockBackSession(sessionId);
                window.close();
            },
        });
    };

    const unsub = store.subscribe(draw);
    draw();

    window.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
            e.preventDefault();
            openSessionFind(host, `popout-${sessionId}`);
        }
    });

    const timer = setInterval(() => tickLiveCountdowns(host, store), 1000);
    window.addEventListener('beforeunload', () => {
        clearInterval(timer);
        unsub();
        bridge.notifyPopoutClosed(sessionId);
    });
}
