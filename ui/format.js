// Formatting helpers: English number form and clock-anchored relative times / countdowns
// (INTERFACE.md, Words; Novara's clock-anchored countdown approach).

const numFmt = new Intl.NumberFormat('en-US');

export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function fmtNumber(n) {
    return numFmt.format(Math.round(n));
}

export function fmtTokens(n) {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 10_000) return `${Math.round(n / 1000)}k`;
    if (n >= 1_000) return `${(n / 1000).toFixed(1)}k`;
    return fmtNumber(n);
}

export function fmtPercent(fraction) {
    return `${Math.round(fraction * 100)}%`;
}

export function fmtAgo(ts, now = Date.now()) {
    const diff = Math.max(0, now - ts);
    const min = Math.floor(diff / 60_000);
    if (min < 1) return 'just now';
    if (min < 60) return `${min} min ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr} h ago`;
    const day = Math.floor(hr / 24);
    if (day === 1) return 'yesterday';
    return `${day} days ago`;
}

export function fmtClock(ts) {
    const d = new Date(ts);
    return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/** Remaining time computed directly from a target wall-clock timestamp so reloads stay accurate. */
export function fmtRemaining(targetTs, now = Date.now()) {
    const ms = Math.max(0, targetTs - now);
    const totalSec = Math.ceil(ms / 1000);
    if (totalSec <= 0) return 'now';
    if (totalSec < 60) return `${totalSec} s`;
    const totalMin = Math.ceil(ms / 60_000);
    if (totalMin < 60) return `${totalMin} min`;
    const hr = Math.floor(totalMin / 60);
    const min = totalMin % 60;
    if (hr < 24) return min ? `${hr} h ${min} m` : `${hr} h`;
    const days = Math.floor(hr / 24);
    const remHr = hr % 24;
    return remHr ? `${days} d ${remHr} h` : `${days} d`;
}

export function stateLabel(session) {
    switch (session.state) {
        case 'starting': return 'Starting';
        case 'working': return 'Working';
        case 'waiting': return session.waitingKind === 'permission' ? 'Waiting on permission' : 'Waiting on answer';
        case 'idle': return 'Idle';
        case 'stopped-limit': return 'Stopped at limit';
        case 'in-terminal': return 'In the terminal';
        case 'stopped-restart': return 'Stopped by restart';
        case 'ended': return session.failedResume ? 'Resume failed' : 'Ended';
        default: return session.state;
    }
}

export function stateTone(session) {
    if (session.state === 'waiting' || session.state === 'stopped-limit' || session.state === 'stopped-restart' || session.failedResume) return 'warn';
    if (session.state === 'working') return 'active';
    if (session.state === 'in-terminal') return 'muted';
    if (session.state === 'ended') return 'faint';
    return 'good';
}

/** Whether something currently waits on the owner (drives the amber tray icon and bell count). */
export function collectNeedsAttention(state) {
    if (state.ui.protoScenario === 'empty') return [];
    const items = [];
    const accountsById = new Map(state.accounts.map(a => [a.id, a]));
    const activeCountdowns = new Set(state.countdowns.filter(c => c.active).map(c => c.id));

    for (const s of state.sessions) {
        if (s.state === 'waiting') {
            items.push({
                id: `need-${s.id}`,
                kind: s.waitingKind,
                sessionId: s.id,
                title: s.title,
                detail: s.waitingKind === 'permission' ? 'Permission requested' : 'Question waiting for your answer',
                actionLabel: 'Open',
                time: s.updatedAt,
            });
        } else if (s.state === 'stopped-limit' && !s.continueAtReset && !(s.countdownId && activeCountdowns.has(s.countdownId))) {
            items.push({
                id: `need-${s.id}`,
                kind: 'limit',
                sessionId: s.id,
                title: s.title,
                detail: `${accountsById.get(s.accountId)?.name ?? 'Account'} hit its limit`,
                actionLabel: 'Open',
                time: s.updatedAt,
            });
        } else if (s.failedResume) {
            items.push({
                id: `need-${s.id}`,
                kind: 'failed-resume',
                sessionId: s.id,
                title: s.title,
                detail: 'Resume failed after switching accounts',
                actionLabel: 'Open',
                time: s.updatedAt,
            });
        }
    }

    for (const acc of state.accounts) {
        if (acc.state === 'signed-out') {
            items.push({
                id: `need-${acc.id}`,
                kind: 'signed-out',
                route: 'accounts',
                title: `${state.clis[acc.cli].name} · ${acc.name}`,
                detail: 'Signed out — sign in again through the CLI',
                actionLabel: 'Accounts',
                time: acc.lastReadAt,
            });
        }
    }

    for (const h of state.healthChecks) {
        if (h.status === 'warn') {
            items.push({
                id: `need-${h.id}`,
                kind: 'health',
                route: 'settings',
                title: h.label,
                detail: h.detail,
                actionLabel: 'Settings',
                time: state.accounts[0]?.lastReadAt ?? Date.now(),
            });
        }
    }

    return items;
}
