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

export function fmtCurrency(usd) {
    if (!Number.isFinite(usd) || usd <= 0) return '$0.00';
    if (usd < 0.01) return '<$0.01';
    return `$${usd.toFixed(2)}`;
}

export function fmtElapsed(ms) {
    const sec = Math.max(0, Math.floor(ms / 1000));
    if (sec < 60) return `${sec} s`;
    const min = Math.floor(sec / 60);
    const remSec = sec % 60;
    if (min < 60) return remSec ? `${min} m ${remSec} s` : `${min} m`;
    const hr = Math.floor(min / 60);
    const remMin = min % 60;
    return remMin ? `${hr} h ${remMin} m` : `${hr} h`;
}

/** Human-friendly label for CLI-reported permission modes (keeps raw fallback for unknown modes). */
export function permissionModeLabel(mode) {
    switch (mode) {
        case 'default': return 'Ask before edits';
        case 'acceptEdits':
        case 'autoEdit': return 'Auto-edit';
        case 'plan': return 'Plan mode';
        case 'bypassPermissions': return 'Full auto';
        default: return mode || 'Ask before edits';
    }
}

export function effortLabel(effort) {
    if (!effort) return 'Medium';
    return effort.charAt(0).toUpperCase() + effort.slice(1);
}

/** Four transcript presets + independent toggle overrides for the session conversation stream. */
export const TRANSCRIPT_PRESETS = {
    clean: {
        label: 'Clean',
        desc: 'Answers, plans, and a single folded summary of work',
        showThinking: false,
        groupTools: true,
        expandDiffs: false,
        showTurnStats: false,
    },
    balanced: {
        label: 'Balanced',
        desc: 'Grouped read/search steps, folded thinking, compact diffs',
        showThinking: false,
        groupTools: true,
        expandDiffs: false,
        showTurnStats: false,
    },
    detailed: {
        label: 'Detailed',
        desc: 'Thinking visible, individual tool steps, full diffs open',
        showThinking: true,
        groupTools: false,
        expandDiffs: true,
        showTurnStats: false,
    },
    raw: {
        label: 'Raw trace',
        desc: 'All tool inputs/outputs, subagents, turn stats, and unknown events',
        showThinking: true,
        groupTools: false,
        expandDiffs: true,
        showTurnStats: true,
    },
};

export function normalizeTranscript(source) {
    const cfg = source?.ui?.transcript ?? source?.transcript ?? source;
    if (cfg && typeof cfg === 'object' && ('preset' in cfg || 'showThinking' in cfg)) {
        const preset = cfg.preset === 'custom'
            ? 'custom'
            : (TRANSCRIPT_PRESETS[cfg.preset] ? cfg.preset : 'balanced');
        const base = TRANSCRIPT_PRESETS[preset] ?? TRANSCRIPT_PRESETS.balanced;
        return {
            preset,
            showThinking: cfg.showThinking ?? base.showThinking,
            groupTools: cfg.groupTools ?? base.groupTools,
            expandDiffs: cfg.expandDiffs ?? base.expandDiffs,
            showTurnStats: cfg.showTurnStats ?? base.showTurnStats,
        };
    }
    return { preset: 'balanced', ...TRANSCRIPT_PRESETS.balanced };
}

/** Orders candidate switch accounts for `cliId` using the CLI's configured accountOrder (§7.2). */
export function orderAccountsForSwitch(state, cliId, excludeAccountId = null, { allowCredits = true, requiredModel = null } = {}) {
    const cli = state.clis?.[cliId];
    const order = cli?.accountOrder ?? 'most-room';
    const others = (state.accounts ?? []).filter(a => a.cli === cliId && a.id !== excludeAccountId);

    const eligible = [];
    const ineligible = [];
    for (const acc of others) {
        const usableState = acc.state === 'ready' || (allowCredits && acc.state === 'on-credits');
        const hasModel = !requiredModel || (acc.offer?.models ?? []).some(m => m.id === requiredModel);
        if (usableState && hasModel) eligible.push(acc);
        else ineligible.push(acc);
    }

    const primaryRoom = acc => {
        if (acc.state === 'on-credits') return -1;
        const w = acc.limits?.[0];
        return w ? (1 - (w.used ?? 0)) : 1;
    };
    const weeklyReset = acc => {
        const w = acc.limits?.find(l => l.id === '7d' || String(l.id).startsWith('7d-'));
        return w?.resetsAt ?? Number.POSITIVE_INFINITY;
    };

    if (order === 'most-room') {
        eligible.sort((a, b) => primaryRoom(b) - primaryRoom(a));
    } else if (order === 'weekly-reset') {
        eligible.sort((a, b) => {
            if ((a.state === 'on-credits') !== (b.state === 'on-credits')) {
                return a.state === 'on-credits' ? 1 : -1;
            }
            return weeklyReset(a) - weeklyReset(b);
        });
    } else if (order === 'my-order' && Array.isArray(cli?.accountRank)) {
        const rank = new Map(cli.accountRank.map((id, i) => [id, i]));
        eligible.sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
    }

    return { eligible, ineligible };
}

/** Deactivates any countdown whose non-exempt limit-stopped sessions have all moved or cancelled. */
export function pruneEmptyCountdowns(state) {
    for (const cd of state.countdowns ?? []) {
        if (!cd.active) continue;
        const stillWaiting = (state.sessions ?? []).some(
            s => s.state === 'stopped-limit' && s.countdownId === cd.id && !s.exemptFromAutomations
        );
        if (!stillWaiting) cd.active = false;
    }
}

/** Computes live session figures, changed files, and context window breakdown from session data. */
export function computeSessionStats(session) {
    let turns = 0;
    let totalInput = 0;
    let totalOutput = 0;
    let totalCacheRead = 0;
    const filesMap = new Map();
    let latestPlan = null;

    for (const item of session.items ?? []) {
        if (item.kind === 'user') turns++;
        if (item.kind === 'assistant' && item.turnTokens) {
            totalInput += item.turnTokens.input || 0;
            totalOutput += item.turnTokens.output || 0;
            totalCacheRead += item.turnTokens.cacheRead || 0;
        }
        if (item.kind === 'diff') {
            const prev = filesMap.get(item.file) ?? { file: item.file, added: 0, removed: 0, itemId: item.id, itemIds: [] };
            prev.added += item.added || 0;
            prev.removed += item.removed || 0;
            prev.itemId = item.id;
            prev.itemIds.push(item.id);
            filesMap.set(item.file, prev);
        }
        if (item.kind === 'plan') latestPlan = item;
    }

    const totalPromptTok = totalInput + totalCacheRead;
    const cacheHit = totalPromptTok > 0 ? totalCacheRead / totalPromptTok : (session.cacheShare ?? 0);
    // Rough API-equivalent estimate per model family for prototype clarity.
    const isOpus = (session.model || '').includes('opus');
    const isHaiku = (session.model || '').includes('haiku') || (session.model || '').includes('flash');
    const inRate = isOpus ? 15 : isHaiku ? 0.8 : 3;
    const outRate = isOpus ? 75 : isHaiku ? 4 : 15;
    const cacheRate = inRate * 0.1;
    const estCost = ((totalInput * inRate) + (totalOutput * outRate) + (totalCacheRead * cacheRate)) / 1_000_000;

    const changedFiles = [...filesMap.values()];
    const totalAdded = changedFiles.reduce((a, f) => a + f.added, 0);
    const totalRemoved = changedFiles.reduce((a, f) => a + f.removed, 0);

    // Context breakdown (uses session.contextBreakdown if provided, else derives realistic shares).
    const used = session.contextUsed || 0;
    const max = session.contextMax || 200_000;
    const bd = session.contextBreakdown ?? {
        system: Math.round(used * 0.08),
        tools: Math.round(used * 0.14),
        messages: Math.round(used * 0.36),
        outputs: Math.max(0, used - Math.round(used * 0.08) - Math.round(used * 0.14) - Math.round(used * 0.36)),
    };
    const free = Math.max(0, max - used);

    return {
        turns,
        totalInput,
        totalOutput,
        totalCacheRead,
        cacheHit,
        estCost,
        changedFiles,
        totalAdded,
        totalRemoved,
        latestPlan,
        contextBreakdown: { ...bd, used, free, max },
    };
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

export function isLiveSession(session) {
    return session.state !== 'ended' || Boolean(session.failedResume) || Boolean(session.signedOutError);
}

export function accountStatusText(acc, now = Date.now()) {
    if (!acc) return 'Unknown';
    if (acc.state === 'signed-out') return 'Signed out';
    const primary = acc.limits?.[0];
    if (acc.state === 'on-credits') {
        const until = acc.creditsUntil ?? primary?.resetsAt;
        return until ? `On credits · resets in ${fmtRemaining(until, now)}` : 'On credits';
    }
    if (acc.state === 'refused') {
        const until = acc.refusedUntil ?? primary?.resetsAt;
        return until ? `Refused · resets in ${fmtRemaining(until, now)}` : 'Refused';
    }
    return primary ? `${fmtPercent(primary.used)} · resets in ${fmtRemaining(primary.resetsAt, now)}` : 'Ready';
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
        case 'ended': return session.signedOutError ? 'Signed out' : session.failedResume ? 'Resume failed' : 'Ended';
        default: return session.state;
    }
}

export function stateTone(session) {
    if (session.state === 'waiting' || session.state === 'stopped-limit' || session.state === 'stopped-restart' || session.failedResume || session.signedOutError) return 'warn';
    if (session.state === 'working' || session.state === 'starting') return 'active';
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
        } else if (s.state === 'stopped-restart') {
            items.push({
                id: `need-${s.id}`,
                kind: 'stopped-restart',
                sessionId: s.id,
                title: s.title,
                detail: 'Stopped when Agora restarted',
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
                route: 'overview',
                title: `${state.clis[acc.cli].name} · ${acc.name}`,
                detail: 'Signed out — sign in again through the CLI',
                actionLabel: 'Overview',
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
