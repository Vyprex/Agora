// Polished Session View shared across tiled panes and standalone pop-out windows.
// Identical across CLIs (adapter-lacked controls omitted). Features inline title rename,
// session-specific Title menu, collapsible, resizable & pointer-FLIP reorderable right Session
// Inspector (docked when wide, slide-over when narrow), Full Context Overview, rich Markdown +
// copyable code blocks, grouped exploratory tool timelines, per-turn changed-files pills, sticky
// auto-scroll with Jump-to-latest, zero-DOM-mutation Find, and right-edge prompt jump rail.

import { iconSvg } from './house-kit/icons.js';
import { close, closeDialog, openDialog, say, topLayer } from './house-kit/layers.js';
import {
    computeSessionStats,
    effortLabel,
    esc,
    fmtAgo,
    fmtClock,
    fmtCurrency,
    fmtElapsed,
    fmtNumber,
    fmtPercent,
    fmtRemaining,
    fmtTokens,
    normalizeTranscript,
    orderAccountsForSwitch,
    permissionModeLabel,
    pruneEmptyCountdowns,
    stateLabel,
    stateTone,
} from './format.js';
import { renderMarkdown } from './markdown.js';
import { findPointerReorderTarget, flipAnimate, isReducedMotion } from './reorder.js';

const itemFoldOverrides = new Map(); // itemId -> boolean
const diffFoldOverrides = new Map(); // diffId -> boolean
const groupFoldOverrides = new Map(); // groupId -> boolean
const questionDrafts = new Map(); // `${sessionId}:${itemId}` -> string
const questionMultiDrafts = new Map(); // `${sessionId}:${itemId}` -> Set<string>
let composerDrafts = new Map();
let composerAttachments = new Map();
const findStates = new Map(); // paneId -> { open, query, activeIndex, sessionId, returnFocusEl, autoExpandedQuery }
const findRangesByPane = new Map(); // paneId -> { doc, streamInner, allRanges, currentRange }
const paneContextById = new Map(); // paneId -> { sessionId, store }
const scrollStateByPane = new Map(); // paneId -> { sessionId, atBottom, scrollTop }
const pendingInspectorFocusByPane = new Map(); // paneId -> cardId
const hostAbortControllers = new WeakMap();
const activeSessionCleanups = new Set();

/** Exposes composer draft/attachment maps so pop-out windows share live edits with the opener. */
export function getSharedComposerState() {
    return { composerDrafts, composerAttachments };
}

/** Binds this window's composer state to the opener's shared maps. */
export function setSharedComposerState(shared) {
    if (shared?.composerDrafts) composerDrafts = shared.composerDrafts;
    if (shared?.composerAttachments) composerAttachments = shared.composerAttachments;
}

/** Syncs inert on .ag-session-main when a narrow pane's slide-over Inspector covers it. */
export function syncSlideOverInspectorInert(shell) {
    if (!shell) return;
    const main = shell.querySelector('.ag-session-main');
    if (!main) return;
    const isOpen = shell.classList.contains('inspector-open');
    const isNarrow = shell.clientWidth > 0 && shell.clientWidth < 760;
    main.inert = isOpen && isNarrow;
}

function makeProtoImageThumb(label) {
    const short = String(label || 'IMG').slice(0, 10).replace(/[<>&'"]/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36"><rect width="36" height="36" rx="5" fill="#2b3344"/><path d="M5 27l8-9 6 6 4-4 8 7z" fill="#5e79a8"/><circle cx="24" cy="12" r="3" fill="#9fc0f7"/><text x="18" y="34" text-anchor="middle" font-size="6" fill="#cdd9ee">${short}</text></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const AT_BOTTOM_THRESHOLD = 48;
const scrollBehavior = () => (isReducedMotion() ? 'auto' : 'smooth');
const canSendSession = sess => Boolean(sess && !['ended', 'in-terminal', 'stopped-restart', 'stopped-limit'].includes(sess.state));
const canSwitchSession = sess => Boolean(sess && !['ended', 'in-terminal', 'stopped-restart'].includes(sess.state));
const isFoldOpen = (map, id, defaultOpen) => (map.has(id) ? map.get(id) : defaultOpen);

/** Clears transient per-pane/per-session UI state when prototype data resets. */
export function resetSessionViewState() {
    itemFoldOverrides.clear();
    diffFoldOverrides.clear();
    groupFoldOverrides.clear();
    questionDrafts.clear();
    questionMultiDrafts.clear();
    composerDrafts.clear();
    composerAttachments.clear();
    findStates.clear();
    findRangesByPane.clear();
    paneContextById.clear();
    scrollStateByPane.clear();
    pendingInspectorFocusByPane.clear();
    pruneFindHighlights(document);
}

/** Merges returned text and attachments into the session's composer without clobbering existing draft. */
function returnDraftToComposer(sessionId, text = '', files = [], images = []) {
    const incoming = String(text ?? '');
    const existing = composerDrafts.get(sessionId) ?? '';
    if (incoming.trim()) {
        if (existing.trim() && existing.trim() !== incoming.trim()) {
            composerDrafts.set(sessionId, `${incoming}\n\n${existing}`);
        } else {
            composerDrafts.set(sessionId, incoming);
        }
    }
    const list = attachmentsOf(sessionId);
    const hasPair = (kind, label) => list.some(a => a.kind === kind && a.label === label);
    for (const f of files ?? []) {
        if (f && !hasPair('file', f)) list.push({ kind: 'file', label: f });
    }
    for (const img of images ?? []) {
        if (img && !hasPair('image', img)) list.push({ kind: 'image', label: img });
    }
}

/** Returns dropped queued messages (with attachments) back to the composer box (§6.3). */
export function returnQueuedToComposer(sessionId, queuedList = []) {
    for (const q of queuedList ?? []) {
        if (!q) continue;
        returnDraftToComposer(sessionId, q.text ?? '', q.files ?? [], q.images ?? []);
    }
}

function recomputeWaitingState(target, fallbackState = 'idle', activeLabel = 'Working') {
    const pendingPerm = (target.items ?? []).some(it => it.kind === 'permission' && !it.resolved);
    if (pendingPerm) {
        target.state = 'waiting';
        target.waitingKind = 'permission';
        return;
    }
    const pendingQuestion = (target.items ?? []).some(it => it.kind === 'question' && !it.answered);
    if (pendingQuestion) {
        target.state = 'waiting';
        target.waitingKind = 'question';
        return;
    }
    target.state = fallbackState;
    target.waitingKind = null;
    if (fallbackState === 'working') {
        target.activeStepStartedAt = Date.now();
        target.activeStepLabel = activeLabel;
    }
}

function cancelActiveSessionInteractions() {
    for (const fn of [...activeSessionCleanups]) {
        activeSessionCleanups.delete(fn);
        try { fn(); } catch { /* ignore */ }
    }
}

window.addEventListener('blur', cancelActiveSessionInteractions);

/** Captures every pane's stream scroll position and active composer/find focus before DOM wipe. */
export function capturePaneState(container) {
    if (!container) return null;
    for (const root of container.querySelectorAll('[data-pane-root]')) {
        const pid = root.dataset.paneRoot;
        const sid = root.dataset.sessionView;
        const stream = root.querySelector('[data-stream]');
        if (pid && sid && stream) {
            const atBottom = stream.scrollTop + stream.clientHeight >= stream.scrollHeight - AT_BOTTOM_THRESHOLD;
            scrollStateByPane.set(pid, {
                sessionId: sid,
                atBottom,
                scrollTop: stream.scrollTop,
            });
        }
    }
    const doc = container.ownerDocument;
    const active = doc?.activeElement;
    if (!active || !container.contains(active)) return null;
    const paneRoot = active.closest('[data-pane-root]');
    if (!paneRoot) return null;
    const paneId = paneRoot.dataset.paneRoot;
    if (active.matches('[data-composer-input]')) {
        return { paneId, kind: 'composer', start: active.selectionStart, end: active.selectionEnd };
    }
    if (active.matches('[data-find-input]')) {
        return { paneId, kind: 'find', start: active.selectionStart, end: active.selectionEnd };
    }
    return null;
}

/** Restores composer or find input focus + caret selection after a workspace re-render. */
export function restorePaneFocus(container, saved) {
    if (!container || !saved?.paneId) return;
    const sel = saved.kind === 'find'
        ? `[data-pane-root="${CSS.escape(saved.paneId)}"] [data-find-input]`
        : `[data-pane-root="${CSS.escape(saved.paneId)}"] [data-composer-input]`;
    const el = container.querySelector(sel);
    if (!el || el.disabled) return;
    el.focus({ preventScroll: true });
    if (typeof saved.start === 'number' && typeof saved.end === 'number') {
        try { el.setSelectionRange(saved.start, saved.end); } catch { /* ignore */ }
    }
}

const INSPECTOR_MIN_W = 220;
const INSPECTOR_MAX_W = 420;
const INSPECTOR_DEFAULT_W = 288;

const BG_KIND_LABELS = {
    shell: { singular: 'shell', plural: 'shells' },
    subagent: { singular: 'subagent', plural: 'subagents' },
    monitor: { singular: 'monitor', plural: 'monitors' },
};

function bgKindKey(task) {
    const k = String(task?.kind || 'shell').toLowerCase();
    if (k === 'command' || k === 'shell') return 'shell';
    if (k === 'subagent') return 'subagent';
    if (k === 'monitor') return 'monitor';
    return k;
}

function groupBackgroundTasks(tasks) {
    const map = new Map();
    for (const task of tasks ?? []) {
        const key = bgKindKey(task);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(task);
    }
    return [...map.entries()].map(([key, items]) => {
        const meta = BG_KIND_LABELS[key] ?? { singular: key, plural: `${key}s` };
        return { key, items, ...meta };
    });
}

function resolveSubagentCardId(session, task) {
    if (bgKindKey(task) !== 'subagent') return null;
    if (task.itemId && session.items.some(x => x.id === task.itemId)) return task.itemId;
    const linked = session.items.find(x => x.kind === 'subagent' && x.bgId === task.id);
    return linked ? linked.id : null;
}

function isDiffMetaLine(line) {
    return (
        line.startsWith('diff --git ')
        || line.startsWith('index ')
        || line.startsWith('--- ')
        || line.startsWith('+++ ')
        || line.startsWith('new file mode')
        || line.startsWith('deleted file mode')
        || line.startsWith('rename from ')
        || line.startsWith('rename to ')
        || line.startsWith('\\ No newline')
    );
}

/** Formats unified diff lines with hunk-tracked line numbers (shared by inline cards and Diff review). */
function formatDiffLinesHtml(lines) {
    let oldLn = 1;
    let newLn = 1;
    let maxLn = 1;
    for (const line of lines) {
        const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
        if (hunk) {
            oldLn = Number(hunk[1]);
            newLn = Number(hunk[2]);
            maxLn = Math.max(maxLn, oldLn, newLn);
            continue;
        }
        if (line.startsWith('@@ ') || isDiffMetaLine(line)) continue;
        if (line.startsWith('+')) { maxLn = Math.max(maxLn, newLn++); continue; }
        if (line.startsWith('-')) { maxLn = Math.max(maxLn, oldLn++); continue; }
        maxLn = Math.max(maxLn, oldLn++, newLn++);
    }
    const padWidth = Math.max(3, String(maxLn).length);
    const blankLn = ' '.repeat(padWidth);
    const hunkLn = '··'.padStart(padWidth, ' ');

    oldLn = 1;
    newLn = 1;
    return lines.map(line => {
        const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
        if (hunk) {
            oldLn = Number(hunk[1]);
            newLn = Number(hunk[2]);
            return `<span class="ag-diff-line hunk"><span class="ag-diff-ln" aria-hidden="true">${hunkLn}</span>${esc(line)}</span>`;
        }
        if (line.startsWith('@@ ')) {
            return `<span class="ag-diff-line hunk"><span class="ag-diff-ln" aria-hidden="true">${hunkLn}</span>${esc(line)}</span>`;
        }
        if (isDiffMetaLine(line)) {
            return `<span class="ag-diff-line meta"><span class="ag-diff-ln" aria-hidden="true">${blankLn}</span>${esc(line)}</span>`;
        }
        if (line.startsWith('+')) {
            const ln = String(newLn++).padStart(padWidth, ' ');
            return `<span class="ag-diff-line add"><span class="ag-diff-ln" aria-hidden="true">${ln}</span>${esc(line)}</span>`;
        }
        if (line.startsWith('-')) {
            const ln = String(oldLn++).padStart(padWidth, ' ');
            return `<span class="ag-diff-line del"><span class="ag-diff-ln" aria-hidden="true">${ln}</span>${esc(line)}</span>`;
        }
        const ln = String(newLn).padStart(padWidth, ' ');
        oldLn++;
        newLn++;
        return `<span class="ag-diff-line"><span class="ag-diff-ln" aria-hidden="true">${ln}</span>${esc(line)}</span>`;
    }).join('\n');
}

function diffChangeBadgeHtml(changeType, oldFile = null) {
    if (changeType === 'created') return '<span class="hk-badge small good">New</span>';
    if (changeType === 'deleted') return '<span class="hk-badge small danger">Deleted</span>';
    if (changeType === 'renamed') {
        const title = oldFile ? ` title="Renamed from ${esc(oldFile)}"` : '';
        return `<span class="hk-badge small"${title}>Renamed</span>`;
    }
    return '';
}

function formatPrettyJson(raw) {
    const str = String(raw ?? '');
    try {
        return JSON.stringify(JSON.parse(str), null, 2);
    } catch {
        return str;
    }
}

function clampInspectorWidth(w) {
    const n = Number(w);
    if (!Number.isFinite(n)) return INSPECTOR_DEFAULT_W;
    return Math.round(Math.max(INSPECTOR_MIN_W, Math.min(INSPECTOR_MAX_W, n)));
}

const EFFORT_RANK = ['low', 'medium', 'high', 'max'];

/** Returns the nearest supported effort level for a model, preferring stepping down if unsupported. */
function resolveEffortForModel(efforts, desired) {
    if (!Array.isArray(efforts) || efforts.length === 0) return null;
    if (desired && efforts.includes(desired)) return desired;
    const wantRank = EFFORT_RANK.indexOf(desired);
    if (wantRank >= 0) {
        let best = efforts[0];
        let bestDiff = Infinity;
        for (const ef of efforts) {
            const r = EFFORT_RANK.indexOf(ef);
            const diff = r >= 0 ? Math.abs(r - wantRank) : Infinity;
            if (diff < bestDiff || (diff === bestDiff && r < wantRank)) {
                best = ef;
                bestDiff = diff;
            }
        }
        return best;
    }
    return efforts[efforts.length - 1];
}

const EXPLORATORY_TOOLS = new Set(['Read', 'Grep', 'Glob', 'List', 'Search', 'Find', 'LS']);
const INSPECTOR_CARDS = {
    environment: 'Environment',
    context: 'Context',
    stats: 'Session stats',
    files: 'Changed files',
    tasks: 'Plan & background',
};

// Local Lucide-grid (24x24, 1.8 stroke) icons not yet present in H7 house-kit.
const panelRightSvg = () => `<svg class="hk-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/></svg>`;
const maximizeSvg = () => `<svg class="hk-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" x2="14" y1="3" y2="10"/><line x1="3" x2="10" y1="21" y2="14"/></svg>`;
const minimizeSvg = () => `<svg class="hk-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" x2="21" y1="10" y2="3"/><line x1="3" x2="10" y1="21" y2="14"/></svg>`;
const pinSvg = () => `<svg class="hk-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>`;
const arrowDownSvg = () => `<svg class="hk-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>`;
const folderSvg = () => `<svg class="hk-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`;
const branchSvg = () => `<svg class="hk-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>`;

function getFindState(paneId) {
    if (!findStates.has(paneId)) {
        findStates.set(paneId, {
            open: false,
            query: '',
            activeIndex: 0,
            sessionId: null,
            returnFocusEl: null,
            returnFocusSelector: null,
            autoExpandedQuery: '',
            scrollPending: false,
        });
    }
    return findStates.get(paneId);
}

/**
 * Safely preserves an open hk-popover across full innerHTML re-renders inside `container`
 * without leaving detached elements on house-kit's layer stack. Menus (hk-menu) are closed
 * cleanly; stay-open popovers (hk-popover) are closed before DOM replacement and reopened on
 * the matching anchor afterwards so multi-control panels remain open across live toggles.
 */
export function withPreservedPopover(container, renderFn) {
    let reopenId = null;
    let top = topLayer();
    while (top && container?.contains(top) && top.tagName !== 'DIALOG') {
        if (!reopenId && top.tagName === 'HK-POPOVER' && top.id) {
            reopenId = top.id;
        }
        close(top, 'done');
        top = topLayer();
    }
    renderFn();
    if (reopenId) {
        const doc = container?.ownerDocument ?? document;
        const nextPop = doc.getElementById(reopenId);
        const opener = doc.querySelector(`[data-menu="${CSS.escape(reopenId)}"]`);
        if (nextPop && opener && typeof nextPop.openAt === 'function' && opener.checkVisibility?.() !== false) {
            nextPop.openAt({ anchor: opener, align: 'start' }, opener);
        }
    }
}

/** Copies text to the clipboard with graceful fallback and subtle toast confirmation. */
async function copyText(text, toastLabel = 'Copied to clipboard') {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
        } else {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.append(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
        }
        if (toastLabel) say(toastLabel);
        return true;
    } catch {
        say('Clipboard copy blocked by browser');
        return false;
    }
}

/** Shows temporary "Copied" feedback on any copy button (with or without an inner <span>). */
function flashCopyButton(btn) {
    if (!btn) return;
    const labelEl = btn.querySelector('span') ?? btn;
    const orig = btn.dataset.copyOrigLabel ?? labelEl.textContent;
    btn.dataset.copyOrigLabel = orig;
    labelEl.textContent = 'Copied';
    if (btn._agCopyTimer) clearTimeout(btn._agCopyTimer);
    btn._agCopyTimer = setTimeout(() => {
        if (labelEl.isConnected) labelEl.textContent = orig;
    }, 1200);
}

/** Rebuilds CSS Custom Highlights for `doc` from all currently connected panes (zero DOM mutations). */
function syncFindHighlights(doc) {
    const win = doc?.defaultView;
    const registry = win?.CSS?.highlights;
    const HighlightCtor = win?.Highlight;
    if (!registry || !HighlightCtor) return;

    const hitRanges = [];
    const currentRanges = [];
    for (const [id, entry] of findRangesByPane) {
        if (!entry.streamInner?.isConnected) {
            findRangesByPane.delete(id);
            continue;
        }
        if (entry.doc !== doc) continue;
        for (const r of entry.allRanges) {
            if (r !== entry.currentRange) hitRanges.push(r);
        }
        if (entry.currentRange) currentRanges.push(entry.currentRange);
    }

    if (hitRanges.length) {
        const hitHighlight = new HighlightCtor(...hitRanges);
        hitHighlight.priority = 1;
        registry.set('ag-find-hit', hitHighlight);
    } else {
        registry.delete('ag-find-hit');
    }

    if (currentRanges.length) {
        const curHighlight = new HighlightCtor(...currentRanges);
        curHighlight.priority = 2;
        registry.set('ag-find-current', curHighlight);
    } else {
        registry.delete('ag-find-current');
    }
}

export function pruneFindHighlights(doc = document) {
    syncFindHighlights(doc);
}

function clearPaneFindHighlights(paneId, doc = document) {
    findRangesByPane.delete(paneId);
    syncFindHighlights(doc);
}

const FIND_BLOCK_SELECTOR = [
    'p', 'li', 'tr', 'th', 'td', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'blockquote',
    'article', '.ag-fold-line', '.ag-diff-head', '.ag-md-code-head', '.ag-subagent-step',
    '.ag-subagent-prompt', '.ag-inline-card-head', '.ag-divider-text', '.ag-plan-head',
    '.ag-user-text', '.ag-event-card', '.ag-unknown-head', '.ag-compaction-summary',
].join(', ');

/** Scans collapsed items/groups/diffs in `session` for hidden matches of `needle`. */
function scanHiddenFindMatches(session, transcript, needle) {
    const groupIds = new Set();
    const itemIds = new Set();
    const diffIds = new Set();
    let count = 0;
    if (!session || !needle) return { groupIds, itemIds, diffIds, count };

    const items = session.items ?? [];
    const isRaw = transcript.preset === 'raw';
    const isCleanFold = transcript.preset === 'clean' && !transcript.showThinking && !transcript.expandDiffs;

    const itemFullText = it => {
        if (it.kind === 'thinking') return `${it.summary ?? ''}\n${it.text ?? ''}`;
        if (it.kind === 'tool') return `${it.name ?? ''}\n${it.arg ?? ''}\n${it.input ?? ''}\n${it.output ?? ''}`;
        if (it.kind === 'subagent') {
            const steps = (it.steps ?? []).map(st => `${st.tool} ${st.arg} ${st.result}`).join('\n');
            return `${it.role ?? ''}\n${it.summary ?? ''}\n${it.prompt ?? ''}\n${steps}`;
        }
        if (it.kind === 'diff') return `${it.file ?? ''}\n${(it.lines ?? []).join('\n')}`;
        if (it.kind === 'compaction') return it.summary ?? '';
        if (it.kind === 'unknown') return `${it.eventType ?? ''}\n${formatPrettyJson(it.raw ?? '')}`;
        return '';
    };

    const itemCollapsedBodyText = it => {
        if (it.kind === 'thinking') {
            if (!isFoldOpen(itemFoldOverrides, it.id, isRaw || transcript.showThinking)) return it.text ?? '';
        } else if (it.kind === 'tool') {
            if (!isFoldOpen(itemFoldOverrides, it.id, isRaw)) return `${it.input ?? ''}\n${it.output ?? ''}`;
        } else if (it.kind === 'subagent') {
            if (!isFoldOpen(itemFoldOverrides, it.id, isRaw)) {
                return `${it.prompt ?? ''}\n${(it.steps ?? []).map(st => `${st.tool} ${st.arg} ${st.result}`).join('\n')}`;
            }
        } else if (it.kind === 'compaction') {
            if (it.summary && !isFoldOpen(itemFoldOverrides, it.id, isRaw)) return it.summary;
        } else if (it.kind === 'unknown') {
            if (!isFoldOpen(itemFoldOverrides, it.id, isRaw)) return formatPrettyJson(it.raw ?? '');
        }
        return '';
    };

    let i = 0;
    while (i < items.length) {
        const item = items[i];
        if (isCleanFold && ['thinking', 'tool', 'subagent', 'diff'].includes(item.kind)) {
            const run = [];
            while (i < items.length && ['thinking', 'tool', 'subagent', 'diff'].includes(items[i].kind)) {
                run.push(items[i]);
                i++;
            }
            const groupId = `clean-${run[0].id}`;
            const groupOpen = isFoldOpen(groupFoldOverrides, groupId, false);
            for (const sub of run) {
                if (!groupOpen) {
                    if (itemFullText(sub).toLowerCase().includes(needle)) {
                        groupIds.add(groupId);
                        if (sub.kind === 'diff') {
                            if ((sub.lines?.length ?? 0) > 12 && (sub.lines.slice(12).join('\n')).toLowerCase().includes(needle)) {
                                diffIds.add(sub.id);
                            }
                        } else if (itemCollapsedBodyText(sub).toLowerCase().includes(needle)) {
                            itemIds.add(sub.id);
                        }
                        count++;
                    }
                } else {
                    const hiddenBody = itemCollapsedBodyText(sub);
                    if (hiddenBody && hiddenBody.toLowerCase().includes(needle)) {
                        itemIds.add(sub.id);
                        count++;
                    }
                    if (sub.kind === 'diff' && (sub.lines?.length ?? 0) > 12 && !isFoldOpen(diffFoldOverrides, sub.id, transcript.expandDiffs || isRaw)) {
                        if (sub.lines.slice(12).join('\n').toLowerCase().includes(needle)) {
                            diffIds.add(sub.id);
                            count++;
                        }
                    }
                }
            }
            continue;
        }

        if (transcript.groupTools && item.kind === 'tool' && EXPLORATORY_TOOLS.has(item.name) && item.status !== 'error' && item.status !== 'running') {
            const run = [];
            while (
                i < items.length
                && items[i].kind === 'tool'
                && EXPLORATORY_TOOLS.has(items[i].name)
                && items[i].status !== 'error'
                && items[i].status !== 'running'
            ) {
                run.push(items[i]);
                i++;
            }
            if (run.length >= 2) {
                const groupId = `exp-${run[0].id}`;
                const groupOpen = isFoldOpen(groupFoldOverrides, groupId, isRaw);
                for (const sub of run) {
                    if (!groupOpen) {
                        if (itemFullText(sub).toLowerCase().includes(needle)) {
                            groupIds.add(groupId);
                            if (itemCollapsedBodyText(sub).toLowerCase().includes(needle)) itemIds.add(sub.id);
                            count++;
                        }
                    } else {
                        const hiddenBody = itemCollapsedBodyText(sub);
                        if (hiddenBody && hiddenBody.toLowerCase().includes(needle)) {
                            itemIds.add(sub.id);
                            count++;
                        }
                    }
                }
                continue;
            }
            const single = run[0];
            const hiddenBody = itemCollapsedBodyText(single);
            if (hiddenBody && hiddenBody.toLowerCase().includes(needle)) {
                itemIds.add(single.id);
                count++;
            }
            continue;
        }

        if (item.kind === 'diff') {
            if ((item.lines?.length ?? 0) > 12 && !isFoldOpen(diffFoldOverrides, item.id, transcript.expandDiffs || isRaw)) {
                if (item.lines.slice(12).join('\n').toLowerCase().includes(needle)) {
                    diffIds.add(item.id);
                    count++;
                }
            }
        } else {
            const hiddenBody = itemCollapsedBodyText(item);
            if (hiddenBody && hiddenBody.toLowerCase().includes(needle)) {
                itemIds.add(item.id);
                count++;
            }
        }
        i++;
    }

    return { groupIds, itemIds, diffIds, count };
}

function scrollRangeIntoNestedBoxes(range, streamEl) {
    const startEl = range.startContainer.nodeType === Node.ELEMENT_NODE
        ? range.startContainer
        : range.startContainer.parentElement;
    if (!startEl) return;

    let cur = startEl;
    while (cur && cur !== streamEl) {
        if (cur.matches?.('.ag-code-scroll, .ag-md-code-pre, .ag-diff-body')) {
            const rangeRect = range.getBoundingClientRect();
            const boxRect = cur.getBoundingClientRect();
            if (cur.scrollHeight > cur.clientHeight + 2 && (rangeRect.top < boxRect.top + 8 || rangeRect.bottom > boxRect.bottom - 8)) {
                const nextTop = cur.scrollTop + (rangeRect.top - boxRect.top) - (boxRect.height - rangeRect.height) / 2;
                cur.scrollTo({ top: Math.max(0, nextTop), behavior: 'auto' });
            }
            if (cur.scrollWidth > cur.clientWidth + 2 && (rangeRect.left < boxRect.left + 8 || rangeRect.right > boxRect.right - 8)) {
                const nextLeft = cur.scrollLeft + (rangeRect.left - boxRect.left) - (boxRect.width - rangeRect.width) / 2;
                cur.scrollTo({ left: Math.max(0, nextLeft), behavior: 'auto' });
            }
        }
        cur = cur.parentElement;
    }
}

function applyFindHighlights(host, paneId, { scrollToCurrent = false, allowAutoExpand = false } = {}) {
    const doc = host.ownerDocument;
    const streamEl = host.querySelector('[data-stream]');
    const streamInner = host.querySelector('.ag-stream-inner');
    const countEl = host.querySelector('[data-find-count]');
    const expandBtn = host.querySelector('[data-find-expand]');
    const prevBtn = host.querySelector('[data-find-prev]');
    const nextBtn = host.querySelector('[data-find-next]');

    const st = getFindState(paneId);
    const rawQuery = st.query;
    if (!st.open || !rawQuery.trim() || !streamInner) {
        clearPaneFindHighlights(paneId, doc);
        if (countEl) {
            countEl.textContent = '';
            countEl.classList.remove('is-empty');
        }
        if (expandBtn) expandBtn.hidden = true;
        if (prevBtn) prevBtn.disabled = true;
        if (nextBtn) nextBtn.disabled = true;
        return;
    }

    const needle = rawQuery.toLowerCase();

    // Build block-delimited flat text so matches cross inline element boundaries (<strong>, <code>, spans)
    // without crossing separate blocks or non-content UI gutters like diff line numbers.
    const walker = doc.createTreeWalker(streamInner, NodeFilter.SHOW_TEXT);
    const segments = [];
    const chunks = [];
    let offset = 0;
    let prevBlock = null;
    let curNode;
    while ((curNode = walker.nextNode())) {
        const text = curNode.nodeValue;
        if (!text) continue;
        const parentEl = curNode.parentElement;
        if (!parentEl || parentEl.closest('.ag-diff-ln')) continue;
        const block = parentEl.closest(FIND_BLOCK_SELECTOR) ?? streamInner;
        if (prevBlock !== null && block !== prevBlock) {
            chunks.push('\u0000');
            offset += 1;
        }
        prevBlock = block;
        segments.push({ node: curNode, start: offset, end: offset + text.length });
        chunks.push(text);
        offset += text.length;
    }

    const fullLower = chunks.join('').toLowerCase();
    const ranges = [];
    let segIdx = 0;
    let pos = 0;
    let idx = fullLower.indexOf(needle, pos);
    while (idx !== -1) {
        const endIdx = idx + rawQuery.length;
        while (segIdx < segments.length && segments[segIdx].end <= idx) segIdx++;
        const startSeg = segments[segIdx];
        let endSegIdx = segIdx;
        while (endSegIdx < segments.length && segments[endSegIdx].end < endIdx) endSegIdx++;
        const endSeg = segments[endSegIdx];
        if (startSeg && endSeg && startSeg.start <= idx && endSeg.start <= endIdx) {
            const range = doc.createRange();
            range.setStart(startSeg.node, idx - startSeg.start);
            range.setEnd(endSeg.node, endIdx - endSeg.start);
            if (range.getClientRects().length > 0) {
                ranges.push(range);
            }
        }
        pos = endIdx;
        idx = fullLower.indexOf(needle, pos);
    }

    const paneCtx = paneContextById.get(paneId);
    const liveState = paneCtx?.store?.get();
    const liveSession = liveState?.sessions?.find(s => s.id === paneCtx?.sessionId) ?? null;
    const liveTranscript = liveState ? normalizeTranscript(liveState) : null;
    const hidden = (liveSession && liveTranscript)
        ? scanHiddenFindMatches(liveSession, liveTranscript, needle)
        : { groupIds: new Set(), itemIds: new Set(), diffIds: new Set(), count: 0 };

    // Auto-expand matching collapsed blocks when a query has only hidden matches (guarded per query).
    if (ranges.length === 0 && hidden.count > 0 && allowAutoExpand && needle.length >= 2 && st.autoExpandedQuery !== needle && paneCtx?.store) {
        st.autoExpandedQuery = needle;
        st.scrollPending = true;
        for (const gid of hidden.groupIds) groupFoldOverrides.set(gid, true);
        for (const iid of hidden.itemIds) itemFoldOverrides.set(iid, true);
        for (const did of hidden.diffIds) diffFoldOverrides.set(did, true);
        paneCtx.store.update(() => {});
        return;
    }

    if (expandBtn) {
        if (hidden.count > 0) {
            expandBtn.hidden = false;
            expandBtn.textContent = `+${hidden.count} hidden`;
            expandBtn.title = `Expand ${hidden.count} collapsed ${hidden.count === 1 ? 'section' : 'sections'} with matches`;
        } else {
            expandBtn.hidden = true;
        }
    }

    if (ranges.length === 0) {
        st.activeIndex = 0;
        clearPaneFindHighlights(paneId, doc);
        if (countEl) {
            countEl.textContent = hidden.count > 0 ? '0 visible' : '0 matches';
            countEl.classList.add('is-empty');
        }
        if (prevBtn) prevBtn.disabled = true;
        if (nextBtn) nextBtn.disabled = true;
        return;
    }

    st.activeIndex = ((st.activeIndex % ranges.length) + ranges.length) % ranges.length;
    const currentRange = ranges[st.activeIndex];
    findRangesByPane.set(paneId, { doc, streamInner, allRanges: ranges, currentRange });
    syncFindHighlights(doc);

    if (countEl) {
        countEl.textContent = `${st.activeIndex + 1} / ${ranges.length}`;
        countEl.classList.remove('is-empty');
    }
    if (prevBtn) prevBtn.disabled = false;
    if (nextBtn) nextBtn.disabled = false;
    if ((scrollToCurrent || st.scrollPending) && streamEl) {
        st.scrollPending = false;
        scrollRangeIntoNestedBoxes(currentRange, streamEl);
        const rangeRect = currentRange.getBoundingClientRect();
        const streamRect = streamEl.getBoundingClientRect();
        if (rangeRect.width || rangeRect.height) {
            const targetTop = streamEl.scrollTop + (rangeRect.top - streamRect.top) - (streamRect.height - rangeRect.height) / 2;
            streamEl.scrollTo({ top: Math.max(0, targetTop), behavior: scrollBehavior() });
        }
    }
}

export function openSessionFind(rootEl, paneId) {
    const bar = rootEl.querySelector(`[data-find-bar="${CSS.escape(paneId)}"]`);
    if (!bar) return false;
    const host = bar.closest('.ag-pane-inner') ?? rootEl;
    const st = getFindState(paneId);
    if (!st.open) {
        const active = host.ownerDocument.activeElement;
        if (active && active !== host.ownerDocument.body && !bar.contains(active)) {
            st.returnFocusEl = active;
            if (active.matches?.('[data-composer-input]')) st.returnFocusSelector = '[data-composer-input]';
            else if (active.dataset?.act) st.returnFocusSelector = `[data-act="${CSS.escape(active.dataset.act)}"]`;
            else if (active.dataset?.toggleItem) st.returnFocusSelector = `[data-toggle-item="${CSS.escape(active.dataset.toggleItem)}"]`;
            else st.returnFocusSelector = null;
        } else {
            st.returnFocusEl = null;
            st.returnFocusSelector = null;
        }
    }
    st.open = true;
    bar.classList.remove('is-hidden');
    bar.inert = false;
    host.querySelector('[data-act="find-in-session"]')?.classList.add('ag-icon-lit');
    applyFindHighlights(host, paneId, { scrollToCurrent: true, allowAutoExpand: true });
    const input = bar.querySelector('[data-find-input]');
    if (input) {
        input.focus();
        input.select();
    }
    return true;
}

/** Starts inline title rename inside the given paneId. */
export function startSessionRename(rootEl, paneId) {
    const btn = rootEl.querySelector(`[data-pane-title-btn="${CSS.escape(paneId)}"]`);
    if (!btn) return false;
    btn.click();
    return true;
}

/** Resolves whether the right-hand Session Inspector is currently open for `paneId`. */
export function isInspectorOpenForPane(state, paneId, paneCount = 1, isMaximized = false, isPopout = false) {
    const explicit = state.ui.inspectorOpenByPane?.[paneId];
    if (typeof explicit === 'boolean') return explicit;
    if (state.ui.inspectorAutoOpenWide && (paneCount === 1 || isMaximized || isPopout)) return true;
    return false;
}

function attachmentsOf(sessionId) {
    if (!composerAttachments.has(sessionId)) composerAttachments.set(sessionId, []);
    return composerAttachments.get(sessionId);
}

export function modelShortName(state, session) {
    const acc = state.accounts.find(a => a.id === session.accountId);
    const fromOffer = acc?.offer.models.find(m => m.id === session.model)?.label;
    if (fromOffer) return fromOffer;
    for (const a of state.accounts) {
        const found = a.offer.models.find(m => m.id === session.model)?.label;
        if (found) return found;
    }
    return session.model;
}

/** Opens the Full Context Overview dialog for `session`. */
export function openContextDialog(doc, session, store) {
    let dlg = doc.getElementById('ag-context-dialog');
    if (!dlg) {
        dlg = doc.createElement('dialog');
        dlg.id = 'ag-context-dialog';
        dlg.className = 'hk-dialog ag-context-dialog';
        dlg.setAttribute('aria-labelledby', 'ag-ctx-dlg-title');
        doc.body.append(dlg);
    }

    const state = store.get();
    const acc = state.accounts.find(a => a.id === session.accountId);
    const stats = computeSessionStats(session);
    const bd = stats.contextBreakdown;
    const pct = Math.round((bd.used / Math.max(1, bd.max)) * 100);
    const hasCompact = Boolean(acc?.offer.commands?.some(c => c.name === '/compact'));
    const canSend = canSendSession(session);

    const segs = [
        { key: 'system', label: 'System & project rules', tokens: bd.system, cls: 'seg-system' },
        { key: 'tools', label: 'Tools, skills & MCP definitions', tokens: bd.tools, cls: 'seg-tools' },
        { key: 'messages', label: 'Conversation messages', tokens: bd.messages, cls: 'seg-messages' },
        { key: 'outputs', label: 'File reads & tool outputs', tokens: bd.outputs, cls: 'seg-outputs' },
        { key: 'free', label: 'Free room remaining', tokens: bd.free, cls: 'seg-free' },
    ];
    const topFiles = session.contextBreakdown?.topFiles ?? [
        { label: `${session.repoLabel} active files`, tokens: Math.round(bd.outputs * 0.45) },
        { label: 'Project instructions & rules', tokens: Math.round(bd.system * 0.65) },
        { label: `Loaded skills (${acc?.offer.skills?.length ?? 0})`, tokens: Math.round(bd.tools * 0.55) },
    ];

    dlg.innerHTML = `
        <div class="hk-dialog-body ag-ctx-body">
            <div class="hk-dialog-head">
                <div>
                    <h2 class="hk-dialog-title" id="ag-ctx-dlg-title">Context overview</h2>
                    <p class="hk-note">${esc(session.title)} · ${esc(modelShortName(state, session))}</p>
                </div>
                <button type="button" class="hk-icon-button small" data-close aria-label="Close">${iconSvg('close')}</button>
            </div>

            <div class="ag-ctx-summary">
                <div class="ag-ctx-headline hk-figures">
                    <span class="ag-ctx-big">${pct}%</span>
                    <span class="hk-note">${fmtTokens(bd.used)} / ${fmtTokens(bd.max)} tokens · ${fmtTokens(bd.free)} free</span>
                    <span class="ag-ctx-cache hk-badge small">${fmtPercent(stats.cacheHit)} cached</span>
                </div>
                <div class="ag-ctx-bar-lg" role="img" aria-label="Context window allocation">
                    ${segs.filter(s => s.key !== 'free' && s.tokens > 0).map(s => `
                        <span class="ag-ctx-seg ${s.cls}" style="width: ${Math.max(1.5, (s.tokens / bd.max) * 100).toFixed(2)}%" title="${esc(s.label)}: ${fmtTokens(s.tokens)}"></span>
                    `).join('')}
                </div>
                ${pct >= 80 ? `<div class="ag-ctx-warn hk-note">${iconSvg('fault')} Approaching auto-compaction threshold (~85%). Compacting frees space while preserving key decisions.</div>` : ''}
            </div>

            <div class="ag-ctx-table">
                ${segs.map(s => `
                    <div class="ag-ctx-row">
                        <span class="ag-ctx-dot ${s.cls}" aria-hidden="true"></span>
                        <span class="ag-ctx-row-label">${esc(s.label)}</span>
                        <span class="ag-ctx-row-val hk-figures">${fmtTokens(s.tokens)}</span>
                        <span class="ag-ctx-row-pct hk-note hk-figures">${Math.round((s.tokens / bd.max) * 100)}%</span>
                    </div>
                `).join('')}
            </div>

            <div class="ag-ctx-top">
                <div class="ag-insp-subhead">Largest items in context</div>
                ${topFiles.map(tf => `
                    <div class="ag-ctx-top-row">
                        <span class="ag-mono ag-truncate">${esc(tf.label)}</span>
                        <span class="hk-note hk-figures">${fmtTokens(tf.tokens)}</span>
                    </div>
                `).join('')}
            </div>

            <div class="hk-dialog-actions">
                ${hasCompact ? `
                    <button type="button" class="hk-button" id="ag-ctx-compact-btn" ${canSend ? '' : 'disabled'}>
                        Run /compact
                    </button>
                ` : ''}
                <button type="button" class="hk-button primary" data-close>Done</button>
            </div>
        </div>
    `;

    dlg.querySelector('#ag-ctx-compact-btn')?.addEventListener('click', () => {
        let didCompact = false;
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target || !canSendSession(target)) return;
            didCompact = true;
            const before = target.contextUsed;
            const after = Math.max(18_000, Math.round(before * 0.42));
            target.contextUsed = after;
            if (target.contextBreakdown) {
                const bd = target.contextBreakdown;
                let sys = bd.system || 0;
                let tools = bd.tools || 0;
                const maxFixed = Math.round(after * 0.45);
                if (sys + tools > maxFixed && (sys + tools) > 0) {
                    const scale = maxFixed / (sys + tools);
                    sys = Math.round(sys * scale);
                    tools = Math.round(tools * scale);
                }
                const rem = Math.max(0, after - sys - tools);
                const msgs = Math.round(rem * 0.65);
                const outs = Math.max(0, rem - msgs);
                bd.system = sys;
                bd.tools = tools;
                bd.messages = msgs;
                bd.outputs = outs;
            }
            target.items.push({
                id: `cmp-${Date.now()}`,
                kind: 'compaction',
                time: Date.now(),
                beforeTokens: before,
                afterTokens: after,
                summary: 'Compacted conversation history via /compact.',
            });
            target.updatedAt = Date.now();
        });
        closeDialog(dlg, 'pick');
        if (didCompact) say('Compacted context window');
    });

    openDialog(dlg);
}

/** Opens the Diff review dialog for `session`, defaulting to combined net diff with per-edit steps. */
function openDiffReviewDialog(doc, session, initialFile, onShowInChat) {
    const stats = computeSessionStats(session);
    const files = stats.changedFiles;
    if (!files.length) return;

    let dlg = doc.getElementById('ag-diff-review-dialog');
    if (!dlg) {
        dlg = doc.createElement('dialog');
        dlg.id = 'ag-diff-review-dialog';
        dlg.className = 'hk-dialog hk-wide ag-diff-dialog';
        dlg.setAttribute('aria-labelledby', 'ag-diff-dlg-title');
        doc.body.append(dlg);
    }

    let currentFile = files.some(f => f.file === initialFile) ? initialFile : files[0].file;
    let mode = 'combined'; // 'combined' | edit index (number)
    let wrapped = false;

    const render = () => {
        const edits = session.items.filter(item => item.kind === 'diff' && item.file === currentFile);
        const fileEntry = files.find(f => f.file === currentFile) ?? files[0];
        const multiEdits = edits.length > 1;
        if (!multiEdits) mode = 'combined';
        else if (mode !== 'combined' && (typeof mode !== 'number' || !edits[mode])) mode = 'combined';

        let shownLines = [];
        let shownAdded = fileEntry?.added ?? 0;
        let shownRemoved = fileEntry?.removed ?? 0;
        let chatTargetId = edits[edits.length - 1]?.id ?? null;

        if (mode === 'combined') {
            if (edits.length === 1) {
                shownLines = edits[0].lines ?? [];
            } else {
                edits.forEach((ed, idx) => {
                    if (idx > 0) shownLines.push(`@@ Edit ${idx + 1} (${fmtClock(ed.time)}) @@`);
                    shownLines.push(...(ed.lines ?? []));
                });
            }
        } else {
            const ed = edits[mode];
            shownLines = ed.lines ?? [];
            shownAdded = ed.added;
            shownRemoved = ed.removed;
            chatTargetId = ed.id;
        }

        const rawDiff = shownLines.join('\n');

        dlg.innerHTML = `
            <div class="hk-dialog-body ag-diff-dlg-body">
                <div class="hk-dialog-head">
                    <div class="ag-diff-dlg-title-wrap">
                        <h2 class="hk-dialog-title" id="ag-diff-dlg-title">Changed files</h2>
                        <p class="hk-note ag-truncate">${esc(session.title)} · ${files.length} ${files.length === 1 ? 'file' : 'files'} (<span class="ag-good-text">+${stats.totalAdded}</span> <span class="ag-danger-text">−${stats.totalRemoved}</span>)</p>
                    </div>
                    <button type="button" class="hk-icon-button small" data-close aria-label="Close">${iconSvg('close')}</button>
                </div>

                ${files.length > 1 ? `
                    <div class="ag-diff-file-tabs" role="tablist" aria-label="Changed files">
                        ${files.map(f => {
                            const active = f.file === currentFile;
                            const base = f.file.split('/').pop();
                            return `
                                <button type="button" class="ag-diff-file-tab ${active ? 'is-active' : ''}" role="tab" aria-selected="${active}" data-diff-file="${esc(f.file)}" title="${esc(f.file)}">
                                    <span class="ag-mono ag-truncate">${esc(base)}</span>
                                    <span class="hk-figures ag-diff-stats"><span class="ag-good-text">+${f.added}</span> <span class="ag-danger-text">−${f.removed}</span></span>
                                </button>
                            `;
                        }).join('')}
                    </div>
                ` : ''}

                <div class="ag-diff-dlg-toolbar">
                    <div class="ag-diff-dlg-row">
                        <div class="ag-diff-dlg-file">
                            <span class="ag-mono ag-truncate ag-diff-dlg-path" title="${esc(currentFile)}">${esc(currentFile)}</span>
                            ${diffChangeBadgeHtml(edits[0]?.changeType, edits[0]?.oldFile)}
                            <span class="hk-figures ag-diff-stats">
                                <span class="ag-good-text">+${shownAdded}</span>
                                <span class="ag-danger-text">−${shownRemoved}</span>
                            </span>
                        </div>
                        <div class="ag-diff-dlg-actions">
                            <button type="button" class="ag-micro-pill" data-diff-copy="${esc(currentFile)}" data-diff-copy-label="Copied file path" title="Copy file path">Path</button>
                            <button type="button" class="ag-micro-pill" data-diff-copy="${esc(rawDiff)}" data-diff-copy-label="Copied diff" title="Copy diff">Copy</button>
                        </div>
                    </div>
                    <div class="ag-diff-dlg-row">
                        ${multiEdits ? `
                            <div class="ag-diff-mode-tabs" role="group" aria-label="Diff view">
                                <button type="button" class="ag-micro-pill ${mode === 'combined' ? 'is-active' : ''}" aria-pressed="${mode === 'combined'}" data-diff-mode="combined">Combined</button>
                                ${edits.map((ed, idx) => `
                                    <button type="button" class="ag-micro-pill ${mode === idx ? 'is-active' : ''}" aria-pressed="${mode === idx}" data-diff-mode="${idx}" title="Edit ${idx + 1} at ${esc(fmtClock(ed.time))}">Edit ${idx + 1}</button>
                                `).join('')}
                            </div>
                        ` : `<span class="ag-diff-edit-meta hk-note">1 edit${edits[0]?.time ? ` · ${esc(fmtClock(edits[0].time))}` : ''}</span>`}
                        <div class="ag-diff-dlg-actions">
                            ${chatTargetId ? `<button type="button" class="ag-micro-pill" data-diff-show-chat="${esc(chatTargetId)}" title="Jump to this diff in the conversation">Show in chat</button>` : ''}
                            <button type="button" class="ag-micro-pill ${wrapped ? 'is-active' : ''}" aria-pressed="${wrapped}" data-diff-wrap title="Toggle line wrap">Wrap</button>
                        </div>
                    </div>
                </div>

                <div class="ag-diff-dlg-scroll ${wrapped ? 'is-wrapped' : ''}">
                    <pre class="ag-diff-body">${formatDiffLinesHtml(shownLines)}</pre>
                </div>
            </div>
        `;
    };

    dlg.onclick = e => {
        const fileBtn = e.target.closest('[data-diff-file]');
        if (fileBtn) {
            currentFile = fileBtn.dataset.diffFile;
            mode = 'combined';
            render();
            return;
        }
        const modeBtn = e.target.closest('[data-diff-mode]');
        if (modeBtn) {
            const raw = modeBtn.dataset.diffMode;
            mode = raw === 'combined' ? 'combined' : Number(raw);
            render();
            return;
        }
        const wrapBtn = e.target.closest('[data-diff-wrap]');
        if (wrapBtn) {
            wrapped = !wrapped;
            render();
            return;
        }
        const showChatBtn = e.target.closest('[data-diff-show-chat]');
        if (showChatBtn) {
            const diffId = showChatBtn.dataset.diffShowChat;
            closeDialog(dlg, 'pick');
            onShowInChat?.(diffId);
            return;
        }
        const copyBtn = e.target.closest('[data-diff-copy]');
        if (copyBtn) {
            copyText(copyBtn.dataset.diffCopy, copyBtn.dataset.diffCopyLabel || 'Copied');
            flashCopyButton(copyBtn);
        }
    };

    render();
    openDialog(dlg);
}

function openRewindDialog(doc, session, msgId, store) {
    if (!canSendSession(session) || session.state === 'working') return;
    let dlg = doc.getElementById('ag-rewind-dialog');
    if (!dlg) {
        dlg = doc.createElement('dialog');
        dlg.id = 'ag-rewind-dialog';
        dlg.className = 'hk-dialog';
        dlg.setAttribute('aria-labelledby', 'ag-rewind-title');
        doc.body.append(dlg);
    }

    const idx0 = session.items.findIndex(x => x.id === msgId);
    if (idx0 < 0) return;
    const item = session.items[idx0];
    const isUser = item?.kind === 'user';
    const cutStart = isUser ? idx0 : idx0 + 1;
    const affected = session.items.slice(cutStart);
    const droppedCount = affected.length;
    const diffItems = affected.filter(it => it.kind === 'diff');
    const revertedDiffs = diffItems.length;
    const revertedFiles = new Set(diffItems.map(it => it.file)).size;
    const preview = (item?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 96);

    const diffSummary = revertedDiffs > 0
        ? `Revert ${revertedDiffs} ${revertedDiffs === 1 ? 'edit' : 'edits'} (${revertedFiles} ${revertedFiles === 1 ? 'file' : 'files'})`
        : 'No file edits to revert';
    const dropSummary = `drop ${droppedCount} ${droppedCount === 1 ? 'item' : 'items'}`;

    dlg.innerHTML = `
        <div class="hk-dialog-body">
            <div class="hk-dialog-head">
                <h2 class="hk-dialog-title" id="ag-rewind-title">Rewind session</h2>
                <button type="button" class="hk-icon-button small" data-close aria-label="Close">${iconSvg('close')}</button>
            </div>
            <p class="hk-note">${isUser ? 'Rewind to before this prompt' : 'Choose what to rewind to this turn'}${preview ? ` (“${esc(preview)}${(item?.text?.length ?? 0) > 96 ? '…' : ''}”)` : ''}:</p>
            <div class="hk-answers">
                <button type="button" class="hk-answer" data-rewind-mode="both">
                    <span>Files &amp; conversation</span>
                    <span class="hk-note">${esc(diffSummary)}, ${esc(dropSummary)}${isUser ? ', and restore prompt to box' : ''}</span>
                </button>
                <button type="button" class="hk-answer" data-rewind-mode="conversation">
                    <span>Conversation only</span>
                    <span class="hk-note">${esc(dropSummary.charAt(0).toUpperCase() + dropSummary.slice(1))}${isUser ? ', restore prompt to box,' : ''} and keep files on disk</span>
                </button>
                <button type="button" class="hk-answer" data-rewind-mode="files" ${revertedDiffs === 0 ? 'disabled' : ''}>
                    <span>Files only</span>
                    <span class="hk-note">${revertedDiffs === 0 ? 'No file edits after this point to revert' : `${esc(diffSummary)} and keep the conversation`}</span>
                </button>
            </div>
            <div class="hk-dialog-actions">
                <button type="button" class="hk-button" data-close>Cancel</button>
            </div>
        </div>
    `;

    dlg.onclick = e => {
        const btn = e.target.closest('[data-rewind-mode]');
        if (!btn || btn.disabled) return;
        const mode = btn.dataset.rewindMode;
        closeDialog(dlg, 'pick');
        let restoredPrompt = false;
        let didRewind = false;
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target || !canSendSession(target) || target.state === 'working') return;
            const idx = target.items.findIndex(x => x.id === msgId);
            if (idx < 0) return;
            const targetItem = target.items[idx];
            const cutBefore = targetItem?.kind === 'user';
            const prevLen = target.items.length;
            if (mode === 'both' || mode === 'conversation') {
                if (cutBefore) {
                    restoredPrompt = true;
                    returnDraftToComposer(session.id, targetItem.text ?? '', targetItem.files ?? [], targetItem.images ?? []);
                    target.items = target.items.slice(0, idx);
                } else {
                    target.items = target.items.slice(0, idx + 1);
                }
                const ratio = target.items.length / Math.max(1, prevLen);
                const bd = target.contextBreakdown;
                const floor = bd ? (bd.system + bd.tools) : Math.round((target.contextUsed || 0) * 0.22);
                const variableBefore = Math.max(0, (target.contextUsed || 0) - floor);
                const nextUsed = Math.round(floor + variableBefore * ratio);
                target.contextUsed = nextUsed;
                if (bd) {
                    const rem = Math.max(0, nextUsed - bd.system - bd.tools);
                    const oldVar = Math.max(1, bd.messages + bd.outputs);
                    bd.messages = Math.round(rem * (bd.messages / oldVar));
                    bd.outputs = Math.max(0, rem - bd.messages);
                }
                recomputeWaitingState(target, 'idle');
                didRewind = true;
            } else if (mode === 'files') {
                target.items = target.items.filter((it, i) => (cutBefore ? i < idx : i <= idx) || it.kind !== 'diff');
                recomputeWaitingState(target, target.state);
                didRewind = true;
            }
            if (didRewind) target.updatedAt = Date.now();
        });
        if (!didRewind) return;
        if (restoredPrompt) {
            requestAnimationFrame(() => {
                const ta = doc.querySelector(`[data-session-view="${CSS.escape(session.id)}"] [data-composer-input]`);
                if (ta) {
                    ta.focus();
                    ta.setSelectionRange(ta.value.length, ta.value.length);
                }
            });
        }
        const labels = {
            both: restoredPrompt ? 'Rewound files and conversation; prompt restored to box' : 'Rewound files and conversation to that point',
            conversation: restoredPrompt ? 'Rewound conversation only; prompt restored to box' : 'Rewound conversation only (files kept)',
            files: 'Reverted file edits from that point onward (conversation kept)',
        };
        say(labels[mode] ?? 'Rewound session');
    };

    openDialog(dlg);
}

function openTerminalResumeWarning(doc, onConfirm) {
    let dlg = doc.getElementById('ag-term-warn-dialog');
    if (!dlg) {
        dlg = doc.createElement('dialog');
        dlg.id = 'ag-term-warn-dialog';
        dlg.className = 'hk-dialog';
        dlg.setAttribute('aria-labelledby', 'ag-term-warn-title');
        doc.body.append(dlg);
    }

    dlg.innerHTML = `
        <div class="hk-dialog-body">
            <div class="hk-dialog-head">
                <h2 class="hk-dialog-title" id="ag-term-warn-title">Session still running in terminal</h2>
                <button type="button" class="hk-icon-button small" data-close aria-label="Close">${iconSvg('close')}</button>
            </div>
            <p>This session still appears to be running in your terminal. Two CLI processes writing to the same transcript at once can corrupt it. Close the terminal first, or resume here anyway.</p>
            <div class="hk-dialog-actions">
                <button type="button" class="hk-button" data-close>Cancel</button>
                <button type="button" class="hk-button danger primary" id="ag-term-resume-anyway">Resume anyway</button>
            </div>
        </div>
    `;

    dlg.querySelector('#ag-term-resume-anyway')?.addEventListener('click', () => {
        closeDialog(dlg, 'pick');
        onConfirm();
    });
    openDialog(dlg);
}

/** Confirms before ending a session from either the drawer context menu or pane Title menu. */
export function confirmEndSession(doc, session, onConfirm) {
    if (!doc || !session) return;
    let dlg = doc.getElementById('ag-end-session-dialog');
    if (!dlg) {
        dlg = doc.createElement('dialog');
        dlg.id = 'ag-end-session-dialog';
        dlg.className = 'hk-dialog';
        dlg.setAttribute('aria-labelledby', 'ag-end-session-title');
        doc.body.append(dlg);
    }

    const busy = session.state === 'working' || session.state === 'starting' || (session.backgroundTasks?.length > 0);
    const detail = session.state === 'in-terminal'
        ? `End “${session.title}”? This removes it from Agora’s live list; the terminal window keeps running.`
        : busy
            ? `End “${session.title}”? This stops its active work cleanly and keeps the transcript in history.`
            : `End “${session.title}”? This closes the managed CLI process cleanly and keeps the transcript in history.`;

    dlg.innerHTML = `
        <div class="hk-dialog-body">
            <div class="hk-dialog-head">
                <h2 class="hk-dialog-title" id="ag-end-session-title">End session?</h2>
                <button type="button" class="hk-icon-button small" data-close aria-label="Close">${iconSvg('close')}</button>
            </div>
            <p>${esc(detail)}</p>
            <div class="hk-dialog-actions">
                <button type="button" class="hk-button" data-close>Cancel</button>
                <button type="button" class="hk-button danger primary" id="ag-end-session-confirm">End session</button>
            </div>
        </div>
    `;

    dlg.querySelector('#ag-end-session-confirm')?.addEventListener('click', () => {
        closeDialog(dlg, 'pick');
        onConfirm();
    });
    openDialog(dlg);
}

/**
 * Renders a single session into `host`.
 * Options: { paneId, paneCount, isMaximized, isPopout, onInteract, onClosePane,
 *            onToggleMaximize, onDockBack }.
 */
export function renderSessionView(host, session, store, actions, opts = {}) {
    cancelActiveSessionInteractions();
    hostAbortControllers.get(host)?.abort();
    const ac = new AbortController();
    hostAbortControllers.set(host, ac);
    const {
        paneId = 'pane-1',
        paneCount = 1,
        isMaximized = false,
        isPopout = false,
        onInteract = null,
        onClosePane = null,
        onToggleMaximize = null,
        onDockBack = null,
    } = opts;

    const state = store.get();
    const cli = state.clis[session.cli];
    const acc = state.accounts.find(a => a.id === session.accountId);
    const firstReadyOther = orderAccountsForSwitch(state, session.cli, session.accountId, { allowCredits: true }).eligible[0] ?? null;
    const firstNonCreditOther = orderAccountsForSwitch(state, session.cli, session.accountId, { allowCredits: false }).eligible[0] ?? null;
    const countdown = session.countdownId ? state.countdowns.find(c => c.id === session.countdownId && c.active) : null;
    const now = Date.now();
    const tone = stateTone(session);
    const canSend = canSendSession(session);
    const canSwitch = canSwitchSession(session);
    const hasBg = (session.backgroundTasks?.length ?? 0) > 0;
    const transcript = normalizeTranscript(state);
    const stats = computeSessionStats(session);
    const contextRatio = Math.min(1, session.contextUsed / Math.max(1, session.contextMax));
    const contextPct = Math.round(contextRatio * 100);
    const contextWarn = contextPct >= 80;
    const offerModels = acc?.offer.models ?? [];
    const currentModelObj = offerModels.find(m => m.id === session.model) ?? offerModels[0];
    const efforts = currentModelObj && Array.isArray(currentModelObj.efforts)
        ? currentModelObj.efforts
        : (currentModelObj ? ['low', 'medium', 'high'] : []);
    const resolvedEffort = resolveEffortForModel(efforts, session.effort);
    const modes = acc?.offer.modes ?? ['default', 'plan'];
    const draft = composerDrafts.get(session.id) ?? '';
    const attached = attachmentsOf(session.id);

    const inspectorOpen = isInspectorOpenForPane(state, paneId, paneCount, isMaximized, isPopout);
    const inspectorWidth = clampInspectorWidth(state.ui.inspectorWidth);
    const readingWidth = state.ui.readingWidth ?? 'focused';

    const primaryWindow = acc?.limits?.[0];
    const accountChipWarn = acc && (acc.state !== 'ready' || (primaryWindow && primaryWindow.used >= 0.85));
    const accountChipPct = acc?.state === 'signed-out'
        ? 'Signed out'
        : acc?.state === 'on-credits'
            ? 'Credits'
            : primaryWindow
                ? fmtPercent(primaryWindow.used)
                : '';

    const stoppedSameAccount = state.sessions.filter(
        s => s.state === 'stopped-limit' && s.accountId === session.accountId
    );
    const sharedCdCount = countdown
        ? state.sessions.filter(s => s.countdownId === countdown.id && !s.exemptFromAutomations).length
        : 0;

    const noticesHtml = renderSessionNotices({
        session, state, acc, cli, firstReadyOther, firstNonCreditOther, countdown, sharedCdCount, stoppedSameAccount, hasBg, now,
    });

    // Background-work pills grouped by kind (2+ of same kind collapse into a popover with per-task Stop;
    // different kinds stay separate pills). Hidden via CSS while the inspector is open.
    const bgGroups = hasBg ? groupBackgroundTasks(session.backgroundTasks) : [];
    const bgGroupPopoversHtml = bgGroups
        .map(g => {
            const popId = `${paneId}-bg-${g.key}-pop`;
            const kindLabel = g.items.length === 1 ? g.singular : g.plural;
            return `
                <hk-popover id="${esc(popId)}" class="hk-popover ag-bg-popover" label="Running ${esc(kindLabel)}">
                    <div class="ag-pop-label">Running ${esc(kindLabel)} (${g.items.length})</div>
                    <div class="ag-bg-pop-list">
                        ${g.items.map(task => {
                            const subCardId = resolveSubagentCardId(session, task);
                            return `
                                <div class="ag-bg-pop-row">
                                    <span class="ag-bg-pulse" aria-hidden="true"></span>
                                    <div class="ag-bg-pop-info">
                                        <span class="ag-mono ag-truncate" title="${esc(task.label)}">${esc(task.label)}</span>
                                        <span class="hk-note hk-figures" data-live-elapsed="${task.startedAt}">${esc(fmtElapsed(now - task.startedAt))}</span>
                                    </div>
                                    ${subCardId ? `<button type="button" class="ag-insp-mini-btn" data-jump-subagent="${esc(subCardId)}" title="Jump to subagent card in conversation">Show</button>` : ''}
                                    <button type="button" class="ag-insp-mini-btn danger" data-stop-bg="${esc(task.id)}">Stop</button>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </hk-popover>
            `;
        }).join('');

    const bgHtml = hasBg ? `
        <div class="ag-bg-pill-bar" aria-label="Running background work">
            ${bgGroups.map(g => {
                const popId = `${paneId}-bg-${g.key}-pop`;
                const countText = `${g.items.length} ${g.items.length === 1 ? g.singular : g.plural}`;
                return `
                    <button type="button" class="ag-bg-pill ag-bg-pill-group" data-bg-kind="${esc(g.key)}" data-menu="${esc(popId)}" title="View and stop running ${esc(countText)}">
                        <span class="ag-bg-pulse" aria-hidden="true"></span>
                        <span class="ag-bg-count hk-figures">${esc(countText)}</span>
                        ${iconSvg('opens-here')}
                    </button>
                `;
            }).join('')}
        </div>
    ` : '';

    const streamHtml = renderStreamBody(session, cli, transcript, now, canSend);
    const userMessages = session.items.filter(item => item.kind === 'user');
    const hasJumpRail = userMessages.length >= 2;

    const jumpRailHtml = hasJumpRail ? `
        <nav class="ag-jump-rail" data-jump-rail aria-label="Jump to your prompts">
            ${userMessages.map((msg, idx) => {
                const snippet = msg.text.replace(/\s+/g, ' ').trim();
                const shortLabel = snippet.length > 96 ? `${snippet.slice(0, 95)}…` : snippet;
                return `
                    <button
                        type="button"
                        class="ag-jump-dot-btn ${idx === userMessages.length - 1 ? 'is-active' : ''}"
                        data-jump-msg="${esc(msg.id)}"
                        data-jump-index="${idx}"
                        data-jump-time="${esc(fmtClock(msg.time))}"
                        data-jump-text="${esc(shortLabel)}"
                        aria-label="Prompt ${idx + 1}: ${esc(shortLabel)}"
                    >
                        <span class="ag-jump-dot" aria-hidden="true"></span>
                    </button>
                `;
            }).join('')}
        </nav>
        <div class="ag-jump-preview" data-jump-preview aria-hidden="true">
            <div class="ag-jump-preview-meta hk-figures" data-jump-preview-meta></div>
            <div class="ag-jump-preview-text" data-jump-preview-text></div>
        </div>
    ` : '';

    const idAccountPop = `${paneId}-account-pop`;
    const idTitlePop = `${paneId}-title-pop`;
    const idInspCustomize = `${paneId}-insp-cust`;
    const idModelPop = `${paneId}-model-pop`;
    const idModeMenu = `${paneId}-mode-menu`;

    // Capture prior scroll position for the previously rendered session in this host before DOM replacement.
    const existingStream = host.querySelector('[data-stream]');
    const existingSessionId = host.querySelector('[data-session-view]')?.dataset.sessionView;
    if (existingStream && existingSessionId) {
        const atBottom = existingStream.scrollTop + existingStream.clientHeight >= existingStream.scrollHeight - AT_BOTTOM_THRESHOLD;
        scrollStateByPane.set(paneId, {
            sessionId: existingSessionId,
            atBottom,
            scrollTop: existingStream.scrollTop,
        });
    }
    const savedScroll = scrollStateByPane.get(paneId);
    const findSt = getFindState(paneId);
    if (findSt.sessionId && findSt.sessionId !== session.id) {
        findSt.open = false;
        findSt.query = '';
        findSt.activeIndex = 0;
        findSt.autoExpandedQuery = '';
        findSt.scrollPending = false;
        findSt.returnFocusEl = null;
        findSt.returnFocusSelector = null;
        clearPaneFindHighlights(paneId, host.ownerDocument);
    }
    findSt.sessionId = session.id;
    paneContextById.set(paneId, { sessionId: session.id, store });

    host.innerHTML = `
        <div class="ag-session-shell width-${esc(readingWidth)} ${inspectorOpen ? 'inspector-open' : ''}" data-session-view="${esc(session.id)}" data-pane-root="${esc(paneId)}" style="--ag-inspector-w: ${inspectorWidth}px">
            <header class="ag-pane-bar">
                <div class="ag-pane-start">
                    ${isPopout ? '' : `
                        <span class="ag-pane-drag-handle" draggable="true" data-drag-session="${esc(session.id)}" data-drag-pane="${esc(paneId)}" title="Drag to move or split pane">
                            ${iconSvg('move-handle')}
                        </span>
                    `}
                    <span class="ag-state-dot tone-${tone}" title="${esc(stateLabel(session))}" aria-hidden="true"></span>
                    <div class="ag-pane-title-wrap" data-title-wrap="${esc(paneId)}">
                        <button type="button" class="ag-pane-title-btn" data-pane-title-btn="${esc(paneId)}" title="Click to rename (${esc(session.title)})">
                            <span class="ag-pane-title">${esc(session.title)}</span>
                        </button>
                    </div>
                    <button type="button" class="ag-title-menu-btn" data-menu="${esc(idTitlePop)}" title="Session menu" aria-label="Session menu">
                        ${iconSvg('opens-here')}
                    </button>
                    ${session.pinned ? `<span class="ag-pane-pin-mark" title="Pinned">${pinSvg()}</span>` : ''}
                    <span class="ag-pane-repo" title="${esc(session.folder)} (${esc(session.branch)})">${esc(session.repoLabel)}</span>
                </div>

                <div class="ag-pane-actions">
                    <button type="button" class="ag-account-chip ${accountChipWarn ? 'warn' : ''}" data-menu="${esc(idAccountPop)}" title="Account limits, details & switching">
                        <span class="ag-account-chip-name">${esc(cli.name)} · ${esc(acc?.name ?? 'Unknown')}</span>
                        ${accountChipPct ? `<span class="ag-chip-stat hk-figures">${esc(accountChipPct)}</span>` : ''}
                        ${iconSvg('opens-here')}
                    </button>

                    <button type="button" class="hk-icon-button small ${findSt.open ? 'ag-icon-lit' : ''}" data-act="find-in-session" title="Find in session (Ctrl+F)" aria-label="Find in session">
                        ${iconSvg('search')}
                    </button>

                    <button type="button" class="hk-icon-button small ${inspectorOpen ? 'ag-icon-lit' : ''}" data-act="toggle-inspector" title="${inspectorOpen ? 'Hide inspector (Ctrl+I)' : 'Show inspector (Ctrl+I)'}" aria-label="Toggle session inspector" aria-pressed="${inspectorOpen}">
                        ${panelRightSvg()}
                    </button>

                    ${isPopout ? `
                        <button type="button" class="hk-button small quiet" data-act="dock-back" title="Return this session to the main window">
                            ${iconSvg('back')}
                            Dock back
                        </button>
                    ` : ''}

                    ${!isPopout && (paneCount > 1 || isMaximized) ? `
                        <button type="button" class="hk-icon-button small ${isMaximized ? 'ag-icon-lit' : ''}" data-act="maximize" title="${isMaximized ? 'Restore split layout' : 'Maximize pane'}" aria-label="${isMaximized ? 'Restore split layout' : 'Maximize pane'}">
                            ${isMaximized ? minimizeSvg() : maximizeSvg()}
                        </button>
                    ` : ''}

                    ${!isPopout && onClosePane ? `
                        <button type="button" class="hk-icon-button small" data-act="close-pane" title="Hide pane (session keeps running)" aria-label="Hide pane">
                            ${iconSvg('close')}
                        </button>
                    ` : ''}
                </div>
            </header>

            <div class="ag-session-body">
                <div class="ag-session-main">
                    ${noticesHtml ? `<div class="ag-notices-stack">${noticesHtml}</div>` : ''}
                    ${bgHtml}

                    <div class="ag-stream-wrap">
                        <div class="ag-find-bar ${findSt.open ? '' : 'is-hidden'}" data-find-bar="${esc(paneId)}" role="search" aria-label="Find in session" ${findSt.open ? '' : 'inert'}>
                            ${iconSvg('search')}
                            <input type="search" class="ag-find-input" data-find-input placeholder="Find in session…" value="${esc(findSt.query)}">
                            <span class="ag-find-count hk-figures" data-find-count></span>
                            <button type="button" class="ag-micro-pill" data-find-expand hidden></button>
                            <button type="button" class="hk-icon-button small" data-find-prev title="Previous match (Shift+Enter)" aria-label="Previous match">${iconSvg('previous')}</button>
                            <button type="button" class="hk-icon-button small" data-find-next title="Next match (Enter)" aria-label="Next match">${iconSvg('next')}</button>
                            <button type="button" class="hk-icon-button small" data-find-close title="Close find (Esc)" aria-label="Close find">${iconSvg('close')}</button>
                        </div>

                        <div class="ag-stream ${hasJumpRail ? 'has-jump-rail' : ''}" data-stream>
                            <div class="ag-stream-inner">
                                ${streamHtml}
                            </div>
                        </div>

                        <button type="button" class="ag-jump-latest" data-jump-latest aria-label="Jump to latest message">
                            ${arrowDownSvg()}
                            <span>${session.state === 'working' ? 'Streaming…' : 'Latest'}</span>
                        </button>

                        ${jumpRailHtml}
                    </div>

                    ${renderComposer({
                        session, cli, acc, canSend, draft, attached,
                        contextRatio, contextPct, contextWarn,
                        efforts, resolvedEffort,
                        idModelPop, idModeMenu, state,
                    })}
                </div>

                <div class="ag-inspector-backdrop" data-act="toggle-inspector" aria-hidden="true"></div>
                <div class="ag-inspector-wrap" ${inspectorOpen ? '' : 'inert'}>
                    ${renderInspector({
                        session, state, cli, acc, stats, now, canSend, canSwitch, idInspCustomize,
                    })}
                </div>
            </div>
        </div>

        <hk-popover id="${esc(idAccountPop)}" class="hk-popover ag-account-popover" label="Account and session details">
            ${renderAccountPopover(session, cli, acc, now, canSwitch, hasBg)}
        </hk-popover>

        <hk-popover id="${esc(idTitlePop)}" class="hk-popover ag-title-popover" label="Session menu">
            ${renderTitlePopover(session, state, cli, { isPopout, canSwitch, hasBg })}
        </hk-popover>

        <hk-popover id="${esc(idInspCustomize)}" class="hk-popover ag-insp-cust-popover" label="Customize inspector">
            ${renderInspectorCustomizePopover(state)}
        </hk-popover>

        ${bgGroupPopoversHtml}

        <hk-popover id="${esc(idModelPop)}" class="hk-popover ag-model-popover" label="Model and reasoning effort">
            ${renderModelPopover(session, offerModels, efforts, resolvedEffort)}
        </hk-popover>
        <hk-menu id="${esc(idModeMenu)}" class="hk-menu" label="Permission mode" value="${esc(session.permissionMode)}">
            ${modes.map(md => `<button type="button" data-value="${esc(md)}">${esc(permissionModeLabel(md))}</button>`).join('')}
        </hk-menu>
    `;

    // Restore scroll or auto-scroll to latest when opening a session for the first time.
    const nextStream = host.querySelector('[data-stream]');
    if (nextStream) {
        if (!savedScroll || savedScroll.sessionId !== session.id || savedScroll.atBottom) {
            nextStream.scrollTop = nextStream.scrollHeight;
            scrollStateByPane.set(paneId, { sessionId: session.id, atBottom: true, scrollTop: nextStream.scrollTop });
        } else {
            nextStream.scrollTop = savedScroll.scrollTop;
        }
    }

    if (findSt.open) {
        applyFindHighlights(host, paneId, { scrollToCurrent: false });
    } else {
        clearPaneFindHighlights(paneId, host.ownerDocument);
    }

    wireSessionViewEvents(host, session, store, actions, {
        paneId, idAccountPop, idTitlePop, idInspCustomize, idModelPop, idModeMenu,
        onInteract, onClosePane, onToggleMaximize, onDockBack, signal: ac.signal,
    });

    const pendingFocusTarget = pendingInspectorFocusByPane.get(paneId);
    if (pendingFocusTarget) {
        pendingInspectorFocusByPane.delete(paneId);
        requestAnimationFrame(() => {
            if (pendingFocusTarget === '__resizer__') {
                host.querySelector('[data-inspector-resizer]')?.focus();
            } else {
                host.querySelector(`[data-insp-collapse="${CSS.escape(pendingFocusTarget)}"]`)?.focus();
            }
        });
    }
}

// --- Session Title Menu Popover ------------------------------------------------------------------

function renderTitlePopover(session, state, cli, { isPopout, canSwitch, hasBg }) {
    const sections = state.ui.customSections ?? [];
    const curSecName = sections.find(sec => sec.id === session.sectionId)?.name ?? 'None';
    const blockImmediate = session.state === 'working' || hasBg;
    const openCliStateBlocked = ['in-terminal', 'ended', 'stopped-restart'].includes(session.state);
    const disableOpenCli = blockImmediate || openCliStateBlocked;
    const blockReason = session.state === 'working'
        ? 'Wait for a stopping point or interrupt first'
        : hasBg
            ? 'Stop running background work before handing over to the real CLI'
            : session.state === 'in-terminal'
                ? 'Already running in your terminal'
                : 'Session is not active';

    return `
        <div class="ag-pop-menu-list">
            <button type="button" class="hk-menu-item ag-pop-menu-item" data-act="rename-session">
                ${iconSvg('edit')}
                <span>Rename</span>
                <kbd class="ag-kbd">R</kbd>
            </button>
            <button type="button" class="hk-menu-item ag-pop-menu-item" data-act="toggle-pin">
                ${pinSvg()}
                <span>${session.pinned ? 'Unpin session' : 'Pin to top'}</span>
                <kbd class="ag-kbd">P</kbd>
            </button>
            <button type="button" class="hk-menu-item ag-pop-menu-item" data-act="toggle-unread">
                ${iconSvg('messages')}
                <span>${session.unread ? 'Mark as read' : 'Mark as unread'}</span>
                <kbd class="ag-kbd">U</kbd>
            </button>
        </div>

        <hr class="ag-pop-sep">

        <div class="ag-pop-menu-list">
            <div class="ag-submenu-wrap" data-section-submenu-wrap>
                <button
                    type="button"
                    class="hk-menu-item ag-pop-menu-item ag-submenu-trigger"
                    data-section-trigger
                    aria-haspopup="menu"
                    aria-expanded="false"
                >
                    ${folderSvg()}
                    <span class="ag-submenu-trigger-label">Section</span>
                    <span class="ag-submenu-trigger-val ag-truncate">${esc(curSecName)}</span>
                    <span class="ag-submenu-trigger-chev" aria-hidden="true">${iconSvg('opens-screen')}</span>
                </button>
                <div class="ag-submenu-flyout" data-section-flyout role="menu" aria-label="Move to section">
                    <button type="button" class="hk-menu-item ag-submenu-option" role="menuitemradio" aria-checked="${!session.sectionId}" data-move-section="">
                        <span class="ag-model-option-label">None</span>
                        ${!session.sectionId ? `<span class="ag-model-check" aria-hidden="true">${iconSvg('done')}</span>` : ''}
                    </button>
                    ${sections.map(sec => {
                        const isCur = session.sectionId === sec.id;
                        return `
                            <button type="button" class="hk-menu-item ag-submenu-option" role="menuitemradio" aria-checked="${isCur}" data-move-section="${esc(sec.id)}">
                                <span class="ag-model-option-label">${esc(sec.name)}</span>
                                ${isCur ? `<span class="ag-model-check" aria-hidden="true">${iconSvg('done')}</span>` : ''}
                            </button>
                        `;
                    }).join('')}
                    <hr class="ag-model-sep-line">
                    <button type="button" class="hk-menu-item ag-submenu-option" role="menuitem" data-act="new-section-for-session">
                        ${iconSvg('add')}
                        <span class="ag-model-option-label">New section…</span>
                    </button>
                </div>
            </div>
        </div>

        <hr class="ag-pop-sep">

        <div class="ag-pop-menu-list">
            <button type="button" class="hk-menu-item ag-pop-menu-item" data-act="switch-account" ${canSwitch ? '' : 'disabled'}>
                ${iconSvg('switch-mode')}
                <span>${blockImmediate ? 'Switch at next stop…' : 'Switch account…'}</span>
            </button>
            ${cli.supportsFork ? `
                <button type="button" class="hk-menu-item ag-pop-menu-item" data-act="fork-session">
                    ${branchSvg()}
                    <span>Fork as copy</span>
                </button>
            ` : ''}
            <button type="button" class="hk-menu-item ag-pop-menu-item" data-act="open-cli" ${disableOpenCli ? `disabled title="${esc(blockReason)}"` : ''}>
                ${iconSvg('leaves-app')}
                <span>Open in real CLI</span>
            </button>
            <button type="button" class="hk-menu-item ag-pop-menu-item" data-act="copy-folder">
                ${folderSvg()}
                <span>Copy folder path</span>
            </button>
            ${!isPopout ? `
                <button type="button" class="hk-menu-item ag-pop-menu-item" data-act="pop-out">
                    ${iconSvg('leaves-app')}
                    <span>Pop out into own window</span>
                </button>
            ` : ''}
        </div>

        <hr class="ag-pop-sep">

        <div class="ag-pop-section ag-pop-row-between">
            <div>
                <div class="ag-pop-row-title">Automations</div>
                <div class="hk-note">Auto-switch & reset resume</div>
            </div>
            <hk-switch data-auto-switch ${session.exemptFromAutomations ? '' : 'checked'} label="Allow automations on this session"></hk-switch>
        </div>

        <hr class="ag-pop-sep">

        <div class="ag-pop-menu-list">
            <button type="button" class="hk-menu-item ag-pop-menu-item danger" data-act="end-session">
                ${iconSvg('close')}
                <span>End session</span>
            </button>
        </div>
    `;
}

// --- Collapsible & Reorderable Right Session Inspector -------------------------------------------

function renderInspector({ session, state, cli, acc, stats, now, canSend, canSwitch, idInspCustomize }) {
    const order = state.ui.inspectorCardOrder ?? ['environment', 'context', 'stats', 'files', 'tasks'];
    const hidden = new Set(state.ui.inspectorHiddenCards ?? []);
    const collapsed = new Set(state.ui.inspectorCollapsedCards ?? []);
    const visibleOrder = order.filter(id => INSPECTOR_CARDS[id] && !hidden.has(id));

    const inspectorWidth = clampInspectorWidth(state.ui.inspectorWidth);

    return `
        <aside class="ag-inspector" aria-label="Session inspector" data-inspector>
            <div
                class="ag-inspector-resizer"
                data-inspector-resizer
                role="separator"
                tabindex="0"
                aria-orientation="vertical"
                aria-label="Resize session inspector"
                aria-valuemin="${INSPECTOR_MIN_W}"
                aria-valuemax="${INSPECTOR_MAX_W}"
                aria-valuenow="${inspectorWidth}"
                title="Drag or use arrow keys to resize · Double-click or Enter to reset"
            ></div>
            <div class="ag-inspector-head">
                <span class="ag-inspector-title">Inspector</span>
                <div class="ag-inspector-head-acts">
                    <button type="button" class="hk-icon-button small" data-menu="${esc(idInspCustomize)}" title="Customize inspector cards & default" aria-label="Customize inspector">
                        ${iconSvg('settings')}
                    </button>
                    <button type="button" class="hk-icon-button small" data-act="toggle-inspector" title="Close inspector (Ctrl+I)" aria-label="Close inspector">
                        ${iconSvg('close')}
                    </button>
                </div>
            </div>

            <div class="ag-inspector-scroll" data-inspector-cards>
                ${visibleOrder.length ? visibleOrder.map(cardId => renderInspectorCard(cardId, {
                    session, state, cli, acc, stats, now, canSend, canSwitch,
                    isCollapsed: collapsed.has(cardId),
                })).join('') : `
                    <div class="ag-insp-empty hk-note">
                        All cards are hidden. Use the gear icon above to show cards again.
                    </div>
                `}
            </div>
        </aside>
    `;
}

function renderInspectorCard(cardId, ctx) {
    const { session, state, cli, acc, stats, now, canSend, canSwitch, isCollapsed } = ctx;
    const title = INSPECTOR_CARDS[cardId];
    let badge = '';
    let bodyHtml = '';

    if (cardId === 'environment') {
        const w = acc?.limits?.[0];
        const attached = session.attachedFolders ?? [];
        bodyHtml = `
            <div class="ag-insp-env-list">
                <div class="ag-insp-kv">
                    <span class="hk-note">Account</span>
                    <span class="ag-insp-val">${esc(cli.name)} · <strong>${esc(acc?.name ?? 'Unknown')}</strong></span>
                </div>
                ${w ? `
                    <div class="ag-insp-limit">
                        <div class="ag-insp-limit-top hk-figures">
                            <span class="hk-note">${esc(w.label)} limit</span>
                            <span class="${w.state === 'refused' ? 'ag-warn-text' : ''}">${fmtPercent(w.used)}</span>
                        </div>
                        <span class="hk-progress ${w.state === 'refused' ? 'halted' : ''} ag-pop-bar">
                            <span style="--value: ${Math.min(1, w.used).toFixed(3)}"></span>
                        </span>
                        <div class="hk-note hk-figures" data-live-reset="${w.resetsAt}" data-live-reset-prefix="Resets in ">Resets in ${esc(fmtRemaining(w.resetsAt, now))}</div>
                    </div>
                ` : ''}

                <div class="ag-insp-row-item">
                    ${folderSvg()}
                    <span class="ag-mono ag-truncate" title="${esc(session.folder)}">${esc(session.folder)}</span>
                    <button type="button" class="ag-insp-mini-btn" data-act="copy-folder" title="Copy path">Copy</button>
                </div>

                ${attached.map((f, idx) => `
                    <div class="ag-insp-row-item ag-insp-attached">
                        ${folderSvg()}
                        <span class="ag-mono ag-truncate" title="Attached folder (--add-dir): ${esc(f)}">${esc(f)}</span>
                        <button type="button" class="ag-insp-mini-btn" data-remove-dir="${idx}" title="Detach folder">×</button>
                    </div>
                `).join('')}

                <div class="ag-insp-row-item">
                    ${branchSvg()}
                    <span class="ag-mono ag-truncate" title="Branch: ${esc(session.branch)}">${esc(session.branch)}</span>
                    ${session.worktree ? `<span class="hk-badge small" title="Git worktree: ${esc(session.worktree)}">Worktree</span>` : ''}
                </div>

                <div class="ag-insp-env-actions">
                    <button type="button" class="hk-button small quiet" data-act="add-attached-dir" ${canSend ? '' : 'disabled'}>+ Add folder</button>
                    <button type="button" class="hk-button small quiet" data-act="switch-account" ${canSwitch ? '' : 'disabled'}>${session.state === 'working' || session.backgroundTasks?.length ? 'Switch at stop' : 'Switch'}</button>
                </div>
                ${session.lacksAfterSwitch?.length ? `
                    <div class="ag-insp-note warn">Unavailable on ${esc(acc?.name ?? 'this account')}: ${esc(session.lacksAfterSwitch.join(', '))}</div>
                ` : ''}
            </div>
        `;
    } else if (cardId === 'context') {
        const bd = stats.contextBreakdown;
        const pct = Math.round((bd.used / Math.max(1, bd.max)) * 100);
        badge = `${pct}%`;
        bodyHtml = `
            <div class="ag-insp-ctx">
                <div class="ag-ctx-bar-sm" aria-hidden="true">
                    <span class="ag-ctx-seg seg-system" style="width: ${Math.max(1.5, (bd.system / bd.max) * 100).toFixed(2)}%"></span>
                    <span class="ag-ctx-seg seg-tools" style="width: ${Math.max(1.5, (bd.tools / bd.max) * 100).toFixed(2)}%"></span>
                    <span class="ag-ctx-seg seg-messages" style="width: ${Math.max(1.5, (bd.messages / bd.max) * 100).toFixed(2)}%"></span>
                    <span class="ag-ctx-seg seg-outputs" style="width: ${Math.max(1.5, (bd.outputs / bd.max) * 100).toFixed(2)}%"></span>
                </div>
                <div class="ag-insp-ctx-meta hk-note hk-figures">
                    <span>${fmtTokens(bd.used)} / ${fmtTokens(bd.max)}</span>
                    <span>${fmtPercent(stats.cacheHit)} cached</span>
                </div>
                <button type="button" class="ag-insp-link-row" data-act="open-context">
                    <span>Context overview</span>
                    ${iconSvg('opens-screen')}
                </button>
            </div>
        `;
    } else if (cardId === 'stats') {
        badge = `${stats.turns} ${stats.turns === 1 ? 'turn' : 'turns'}`;
        bodyHtml = `
            <div class="ag-insp-stats-grid hk-figures">
                <div class="ag-insp-stat">
                    <span class="hk-note">Input / Out</span>
                    <strong>${fmtTokens(stats.totalInput)} / ${fmtTokens(stats.totalOutput)}</strong>
                </div>
                <div class="ag-insp-stat">
                    <span class="hk-note">Cache hit</span>
                    <strong>${fmtPercent(stats.cacheHit)}</strong>
                </div>
                <div class="ag-insp-stat">
                    <span class="hk-note">API equiv.</span>
                    <strong>${fmtCurrency(stats.estCost)}</strong>
                </div>
                <div class="ag-insp-stat">
                    <span class="hk-note">Switches</span>
                    <strong>${session.previousAccounts.length}</strong>
                </div>
            </div>
            ${session.modelChangedByCli ? `<div class="ag-insp-note warn">${esc(session.modelChangeNote)}</div>` : ''}
        `;
    } else if (cardId === 'files') {
        badge = stats.changedFiles.length ? `${stats.changedFiles.length}` : '0';
        bodyHtml = stats.changedFiles.length ? `
            <div class="ag-insp-files">
                <div class="ag-insp-files-sum hk-figures">
                    <span class="hk-note">Session delta</span>
                    <span><span class="ag-good-text">+${stats.totalAdded}</span> <span class="ag-danger-text">−${stats.totalRemoved}</span></span>
                </div>
                ${stats.changedFiles.map(f => {
                    const ids = f.itemIds?.length ? f.itemIds : [f.itemId];
                    const multi = ids.length > 1;
                    return `
                        <button
                            type="button"
                            class="ag-insp-file-row"
                            data-review-file="${esc(f.file)}"
                            title="Review diff: ${esc(f.file)}${multi ? ` (${ids.length} edits)` : ''}"
                        >
                            <span class="ag-mono ag-truncate">${esc(f.file.split('/').pop())}</span>
                            <span class="ag-insp-file-end hk-figures">
                                ${multi ? `<span class="ag-insp-file-edits" aria-label="${ids.length} edits">×${ids.length}</span>` : ''}
                                <span class="ag-diff-stats"><span class="ag-good-text">+${f.added}</span> <span class="ag-danger-text">−${f.removed}</span></span>
                            </span>
                        </button>
                    `;
                }).join('')}
            </div>
        ` : `<p class="hk-note ag-insp-muted">No files modified in this session yet.</p>`;
    } else if (cardId === 'tasks') {
        const plan = stats.latestPlan;
        const doneCount = plan ? plan.steps.filter(s => s.done).length : 0;
        const bgCount = session.backgroundTasks.length;
        badge = bgCount ? `${bgCount} running` : (plan ? `${doneCount}/${plan.steps.length}` : '');
        bodyHtml = `
            ${plan ? `
                <div class="ag-insp-plan">
                    <div class="ag-insp-subhead">${esc(plan.title)} <span class="hk-figures">${doneCount}/${plan.steps.length}</span></div>
                    <ul class="ag-insp-plan-list">
                        ${plan.steps.map(st => `
                            <li class="${st.done ? 'done' : ''}">
                                <span class="ag-step-icon">${iconSvg(st.done ? 'done' : 'waiting')}</span>
                                <span>${esc(st.text)}</span>
                            </li>
                        `).join('')}
                    </ul>
                </div>
            ` : ''}
            ${bgCount ? `
                <div class="ag-insp-bg">
                    <div class="ag-insp-subhead">Background work</div>
                    ${session.backgroundTasks.map(t => {
                        const subCardId = resolveSubagentCardId(session, t);
                        return `
                            <div class="ag-insp-bg-item">
                                <span class="ag-bg-pulse" aria-hidden="true"></span>
                                <div class="ag-insp-bg-info">
                                    <span class="ag-mono ag-truncate" title="${esc(t.label)}">${esc(t.label)}</span>
                                    <span class="hk-note hk-figures" data-live-elapsed="${t.startedAt}">${esc(fmtElapsed(now - t.startedAt))}</span>
                                </div>
                                ${subCardId ? `<button type="button" class="ag-insp-mini-btn" data-jump-subagent="${esc(subCardId)}" title="Jump to subagent card">Show</button>` : ''}
                                <button type="button" class="ag-insp-mini-btn danger" data-stop-bg="${esc(t.id)}">Stop</button>
                            </div>
                        `;
                    }).join('')}
                </div>
            ` : (!plan ? `<p class="hk-note ag-insp-muted">No active plan or background tasks.</p>` : '')}
        `;
    }

    return `
        <section class="ag-insp-card ${isCollapsed ? 'is-collapsed' : ''}" data-insp-card="${esc(cardId)}">
            <div class="ag-insp-card-head">
                <span class="ag-insp-drag" title="Drag or Shift+↑/↓ to reorder card" aria-hidden="true">${iconSvg('move-handle')}</span>
                <button type="button" class="ag-insp-toggle" data-insp-collapse="${esc(cardId)}" aria-expanded="${!isCollapsed}" title="Click to collapse · Drag or Shift+↑/↓ to reorder">
                    <span class="ag-insp-card-title">${esc(title)}</span>
                    ${badge ? `<span class="ag-insp-badge hk-figures">${esc(badge)}</span>` : ''}
                    <span class="ag-insp-chev">${iconSvg(isCollapsed ? 'opens-screen' : 'opens-here')}</span>
                </button>
            </div>
            ${isCollapsed ? '' : `<div class="ag-insp-card-body">${bodyHtml}</div>`}
        </section>
    `;
}

function renderInspectorCustomizePopover(state) {
    const hidden = new Set(state.ui.inspectorHiddenCards ?? []);
    return `
        <div class="ag-pop-section ag-pop-row-between">
            <div>
                <div class="ag-pop-row-title">Auto-open when wide</div>
                <div class="hk-note">Open inspector in single-pane view</div>
            </div>
            <hk-switch data-insp-auto-wide ${state.ui.inspectorAutoOpenWide ? 'checked' : ''} label="Open inspector automatically on wide panes"></hk-switch>
        </div>

        <hr class="ag-pop-sep">

        <div class="ag-pop-section">
            <div class="ag-pop-label">Visible cards (drag to reorder)</div>
            <div class="ag-toggle-checks">
                ${Object.entries(INSPECTOR_CARDS).map(([id, label]) => `
                    <label class="ag-check-row">
                        <input type="checkbox" data-insp-visible="${esc(id)}" ${hidden.has(id) ? '' : 'checked'}>
                        <span>${esc(label)}</span>
                    </label>
                `).join('')}
            </div>
        </div>

        <hr class="ag-pop-sep">

        <div class="ag-pop-menu-list">
            <button type="button" class="hk-menu-item ag-pop-menu-item" data-act="reset-inspector-cards">
                ${iconSvg('reset')}
                <span>Reset card order & visibility</span>
            </button>
        </div>
    `;
}

// --- Account & Limits Popover --------------------------------------------------------------------

function renderAccountPopover(session, cli, acc, now, canSwitch, hasBg = false) {
    const stale = acc && (now - acc.lastReadAt > 60 * 60_000);
    const windows = acc?.limits?.slice(0, 3) ?? [];
    const blockImmediate = session.state === 'working' || hasBg;
    const disableOpenCli = blockImmediate || ['in-terminal', 'ended', 'stopped-restart'].includes(session.state);
    const blockReason = session.state === 'working'
        ? 'Wait for a stopping point or interrupt first'
        : hasBg
            ? 'Stop running background work before handing over to the real CLI'
            : 'Session is not active';

    return `
        <div class="ag-pop-section">
            <div class="ag-pop-head">
                <div>
                    <div class="ag-pop-title">${esc(cli.name)} · ${esc(acc?.name ?? 'Unknown')}</div>
                    <div class="hk-note">${esc(acc?.plan ?? '')}${acc ? ` · Read ${esc(fmtAgo(acc.lastReadAt, now))}${acc.lastReadPc !== 'Desktop' ? ` (${esc(acc.lastReadPc)})` : ''}` : ''}</div>
                </div>
                <div class="ag-pop-head-end">
                    ${stale ? '<span class="hk-badge small warn">Stale</span>' : ''}
                    <button type="button" class="ag-insp-mini-btn" data-act="refresh-limits" title="Refresh limit figures">Refresh</button>
                </div>
            </div>
            ${stale ? '<div class="ag-insp-note warn">Figures are over an hour old — refresh before switching.</div>' : ''}

            ${windows.length ? `
                <div class="ag-pop-limits">
                    ${windows.map(w => `
                        <div class="ag-pop-limit-row">
                            <div class="ag-pop-limit-top">
                                <span>${esc(w.label)}</span>
                                <span class="hk-figures ${w.state === 'refused' ? 'ag-warn-text' : ''}">${fmtPercent(w.used)}</span>
                            </div>
                            <span class="hk-progress ${w.state === 'refused' ? 'halted' : ''} ag-pop-bar">
                                <span style="--value: ${Math.min(1, w.used).toFixed(3)}"></span>
                            </span>
                            <div class="ag-pop-limit-foot hk-note hk-figures">
                                <span data-live-reset="${w.resetsAt}" data-live-reset-prefix="Resets in ">Resets in ${esc(fmtRemaining(w.resetsAt, now))}</span>
                                ${w.pace ? `<span>${esc(w.pace)}</span>` : ''}
                            </div>
                        </div>
                    `).join('')}
                </div>
            ` : ''}
        </div>

        <hr class="ag-pop-sep">

        <div class="ag-pop-section ag-pop-facts">
            <div class="ag-pop-fact">
                <span class="hk-note">Folder</span>
                <span class="ag-mono ag-pop-path" title="${esc(session.folder)}">${esc(session.folder)}</span>
            </div>
            <div class="ag-pop-fact">
                <span class="hk-note">Branch · PC</span>
                <span>${esc(session.branch)} · ${esc(session.pc)}</span>
            </div>
            ${session.previousAccounts.length ? `
                <div class="ag-pop-fact">
                    <span class="hk-note">Switches</span>
                    <span>Switched ${session.previousAccounts.length} ${session.previousAccounts.length === 1 ? 'time' : 'times'}</span>
                </div>
            ` : ''}
            ${session.modelChangedByCli ? `
                <div class="ag-pop-fact">
                    <span class="hk-note ag-warn-text">Model note</span>
                    <span class="ag-warn-text">${esc(session.modelChangeNote)}</span>
                </div>
            ` : ''}
            ${session.lacksAfterSwitch?.length ? `
                <div class="ag-pop-fact">
                    <span class="hk-note ag-warn-text">Missing here</span>
                    <span class="ag-warn-text">${esc(session.lacksAfterSwitch.join(', '))}</span>
                </div>
            ` : ''}
        </div>

        <hr class="ag-pop-sep">

        <div class="ag-pop-actions">
            ${session.state === 'in-terminal' ? `
                <button type="button" class="hk-button small primary" data-act="resume-here">
                    ${iconSvg('resume')}
                    Resume here
                </button>
            ` : session.state === 'stopped-restart' || (session.state === 'ended' && !session.failedResume && !session.signedOutError) ? `
                <button type="button" class="hk-button small primary" data-act="resume-ended">
                    ${iconSvg('resume')}
                    Resume session
                </button>
            ` : `
                <button type="button" class="hk-button small" data-act="switch-account" ${canSwitch ? '' : 'disabled'}>
                    ${iconSvg('switch-mode')}
                    ${blockImmediate ? 'Switch at next stop…' : 'Switch account…'}
                </button>
                <button type="button" class="hk-button small" data-act="open-cli" ${disableOpenCli ? `disabled title="${esc(blockReason)}"` : ''}>
                    ${iconSvg('leaves-app')}
                    Open in real CLI
                </button>
            `}
        </div>
    `;
}

// --- Session Notices (limits, countdowns, failed resume, terminal handoff) -----------------------

function renderSessionNotices({ session, state, acc, firstReadyOther, firstNonCreditOther, countdown, sharedCdCount, stoppedSameAccount, hasBg, now }) {
    const parts = [];
    const bgTitle = 'Stop running background work before switching';

    if (session.signedOutError) {
        parts.push(`
            <div class="hk-notice warn">
                ${iconSvg('fault')}
                <span class="hk-notice-text">${esc(session.signedOutError)}</span>
                <button type="button" class="hk-button small tint" data-action="sign-in-again">Sign in through CLI</button>
            </div>
        `);
    }

    if (session.state === 'stopped-restart') {
        parts.push(`
            <div class="hk-notice warn">
                ${iconSvg('fault')}
                <span class="hk-notice-text">${esc(session.restartNote || 'Stopped when Agora restarted — queued actions were dropped.')}</span>
                <button type="button" class="hk-button small primary" data-action="resume-restarted">Resume session</button>
            </div>
        `);
    }

    if (session.state === 'ended' && !session.failedResume && !session.signedOutError) {
        parts.push(`
            <div class="hk-notice">
                ${iconSvg('info')}
                <span class="hk-notice-text">${esc(session.exitReason || 'This session has ended.')}</span>
                <button type="button" class="hk-button small primary" data-action="resume-ended">Resume session</button>
            </div>
        `);
    }

    if (session.failedResume) {
        const prevAcc = state.accounts.find(a => a.id === session.failedResume.fromAccountId);
        parts.push(`
            <div class="hk-notice warn">
                ${iconSvg('fault')}
                <span class="hk-notice-text">
                    <strong>Resume failed on ${esc(acc?.name ?? 'new account')}:</strong> ${esc(session.failedResume.error)}${session.failedResume.automationsPaused ? ' Automations paused for this session until you act.' : ''}
                </span>
                <button type="button" class="hk-button small tint" data-action="switch-back" ${prevAcc?.state === 'ready' || prevAcc?.state === 'on-credits' ? '' : 'disabled title="Previous account has no room right now"'}>
                    Switch back
                </button>
                <button type="button" class="hk-button small tint" data-action="start-fresh">Fresh session</button>
                <button type="button" class="hk-button small tint" data-action="open-cli">Real CLI</button>
            </div>
        `);
    }

    if (session.state === 'in-terminal') {
        parts.push(`
            <div class="hk-notice">
                ${iconSvg('leaves-app')}
                <span class="hk-notice-text">
                    Running in your terminal — view only until resumed here.
                </span>
                <button type="button" class="hk-button small tint" data-action="resume-here">Resume here</button>
            </div>
        `);
    }

    if (acc?.state === 'on-credits' && !['ended', 'in-terminal', 'stopped-restart'].includes(session.state)) {
        const until = acc.creditsUntil ?? acc.limits?.[0]?.resetsAt;
        parts.push(`
            <div class="hk-notice warn">
                ${iconSvg('fault')}
                <span class="hk-notice-text">
                    <strong>${esc(acc.name)} is on usage credits</strong>${until ? ` until reset (<span class="hk-figures" data-live-reset="${until}" data-live-reset-prefix="resets in ">resets in ${esc(fmtRemaining(until, now))}</span>)` : ''}.
                </span>
                ${firstNonCreditOther ? `
                    <button type="button" class="hk-button small tint" data-action="switch-off-credits" ${hasBg ? `disabled title="${esc(bgTitle)}"` : ''}>Switch to ${esc(firstNonCreditOther.name)}</button>
                ` : `
                    <button type="button" class="hk-button small tint" data-act="switch-account">Switch account…</button>
                `}
            </div>
        `);
    }

    if (session.state === 'stopped-limit') {
        if (countdown && !session.exemptFromAutomations) {
            const targetAcc = state.accounts.find(a => a.id === countdown.toAccountId);
            const remMs = Math.max(0, countdown.endsAt - now);
            const progress = Math.max(0, Math.min(1, 1 - remMs / countdown.durationMs));
            parts.push(`
                <div class="hk-notice warn" data-live-countdown="${esc(countdown.id)}">
                    ${iconSvg('waiting')}
                    <span class="hk-notice-text">
                        <strong>Switching ${sharedCdCount > 1 ? `${sharedCdCount} sessions` : 'this session'} to ${esc(targetAcc?.name ?? 'next account')}</strong>
                        in <span class="hk-figures" data-countdown-sec="${esc(countdown.id)}">${esc(fmtRemaining(countdown.endsAt, now))}</span>.
                    </span>
                    <span class="hk-progress halted"><span data-countdown-bar="${esc(countdown.id)}" style="--value: ${progress.toFixed(3)}"></span></span>
                    <button type="button" class="hk-button small tint" data-action="cancel-countdown">Cancel</button>
                    <button type="button" class="hk-button small primary" data-action="switch-and-continue" data-target-account="${esc(countdown.toAccountId)}" ${hasBg ? `disabled title="${esc(bgTitle)}"` : ''}>Switch now</button>
                </div>
            `);
        } else if (session.continueAtReset) {
            const resetAcc = state.accounts.find(a => a.id === session.continueAtReset.accountId);
            const skippedCreditAcc = session.continueAtReset.automatic
                ? state.accounts.find(a => a.cli === session.cli && a.id !== session.accountId && a.state === 'on-credits')
                : null;
            parts.push(`
                <div class="hk-notice">
                    ${iconSvg('waiting')}
                    <span class="hk-notice-text">
                        <strong>Continue at reset queued</strong> on ${esc(resetAcc?.name ?? 'account')}
                        (resets in <span class="hk-figures" data-live-reset="${session.continueAtReset.resetsAt}" data-live-reset-prefix="">${esc(fmtRemaining(session.continueAtReset.resetsAt, now))}</span>).${skippedCreditAcc ? ` ${esc(skippedCreditAcc.name)} is on credits and was skipped by automation.` : ''}
                    </span>
                    <button type="button" class="hk-button small tint" data-action="cancel-reset-continue">Cancel</button>
                </div>
            `);
        } else if (firstReadyOther) {
            const exemptSuffix = session.exemptFromAutomations ? ' (exempt from automations)' : '';
            const targetIsCredits = firstReadyOther.state === 'on-credits';
            const targetModels = firstReadyOther.offer?.models ?? [];
            const lacksModel = targetModels.length > 0 && !targetModels.some(m => m.id === session.model);
            const fallbackLabel = lacksModel ? targetModels[0].label : null;
            const extraNotes = [];
            if (targetIsCredits) extraNotes.push(`${firstReadyOther.name} is paid from credits.`);
            if (lacksModel) extraNotes.push(`${firstReadyOther.name} lacks ${modelShortName(state, session)} (falls back to ${fallbackLabel}).`);
            if (hasBg) extraNotes.push('Stop background work to switch.');
            const baseReason = String(session.limitReason || `${acc?.name ?? 'Account'} reached its limit`).replace(/\.+$/, '');
            parts.push(`
                <div class="hk-notice warn">
                    ${iconSvg('fault')}
                    <span class="hk-notice-text">
                        ${esc(baseReason)}${esc(exemptSuffix)}.${extraNotes.length ? ` ${esc(extraNotes.join(' '))}` : ''}
                    </span>
                    <button type="button" class="hk-button small primary" data-action="switch-and-continue" ${hasBg ? `disabled title="${esc(bgTitle)}"` : ''}>Switch &amp; continue (${esc(firstReadyOther.name)}${targetIsCredits ? ' · credits' : ''})</button>
                    <button type="button" class="hk-button small tint" data-action="switch-only" ${hasBg ? `disabled title="${esc(bgTitle)}"` : ''}>Switch only</button>
                    ${stoppedSameAccount.length > 1 ? `
                        <button type="button" class="hk-button small tint" data-action="switch-all">Switch all (${stoppedSameAccount.length})</button>
                    ` : ''}
                </div>
            `);
        } else {
            const cliAccounts = state.accounts.filter(a => a.cli === session.cli);
            const earliest = cliAccounts
                .filter(a => a.refusedUntil)
                .sort((a, b) => a.refusedUntil - b.refusedUntil)[0] ?? acc;
            const resetAt = earliest?.refusedUntil ?? (now + 90 * 60_000);
            parts.push(`
                <div class="hk-notice warn">
                    ${iconSvg('fault')}
                    <span class="hk-notice-text">
                        Every ${esc(state.clis[session.cli].name)} account is refused. Earliest reset: <strong>${esc(earliest?.name ?? 'account')}</strong> in <span class="hk-figures" data-live-reset="${resetAt}" data-live-reset-prefix="">${esc(fmtRemaining(resetAt, now))}</span>.
                    </span>
                    <button type="button" class="hk-button small tint" data-action="remind-reset">${session.remindAtReset ? 'Reminder set' : 'Remind me'}</button>
                    <button type="button" class="hk-button small primary" data-action="queue-continue-reset">Continue at reset</button>
                </div>
            `);
        }
    }

    if (session.switchAtNextStop) {
        const targetAcc = state.accounts.find(a => a.id === session.switchAtNextStop.toAccountId);
        parts.push(`
            <div class="hk-notice">
                ${iconSvg('switch-mode')}
                <span class="hk-notice-text">
                    <strong>Switch at next stop</strong> to ${esc(targetAcc?.name ?? 'account')}${session.switchAtNextStop.note ? ` — ${esc(session.switchAtNextStop.note)}` : ''}.
                </span>
                <button type="button" class="hk-button small tint" data-action="cancel-next-stop">Cancel</button>
            </div>
        `);
    }

    return parts.join('');
}

// --- Conversation Stream Rendering (Grouped timelines, Clean summary, Markdown, Changed files) ---

function summarizeExploreGroup(items) {
    let reads = 0;
    let searches = 0;
    let other = 0;
    for (const it of items) {
        if (it.name === 'Read') reads++;
        else if (it.name === 'Grep' || it.name === 'Glob' || it.name === 'Search' || it.name === 'Find') searches++;
        else other++;
    }
    const bits = [];
    if (reads) bits.push(`${reads} ${reads === 1 ? 'file' : 'files'}`);
    if (searches) bits.push(`${searches} ${searches === 1 ? 'search' : 'searches'}`);
    if (other) bits.push(`${other} ${other === 1 ? 'check' : 'checks'}`);
    return `Explored ${bits.join(', ')}`;
}

function formatToolGroupPreview(item) {
    const arg = String(item.arg ?? '').trim();
    if (!arg) return item.name;
    if (item.name === 'Grep' || item.name === 'Search' || item.name === 'Find') {
        const pattern = arg.replace(/\s+in\s+.*$/i, '').trim();
        return pattern || arg;
    }
    const cleanPath = arg.replace(/\s*\([^)]*\)\s*$/, '');
    return cleanPath.split('/').pop() || arg;
}

function renderStreamBody(session, cli, transcript, now, canSend) {
    const items = session.items ?? [];
    const out = [];
    const isRaw = transcript.preset === 'raw';
    const isCleanFold = transcript.preset === 'clean' && !transcript.showThinking && !transcript.expandDiffs;
    const canRewindNow = Boolean(cli.supportsRewind && canSend && session.state !== 'working');

    // Track diffs seen since the last user prompt so we can show a per-turn changed-files pill.
    let turnDiffs = [];
    let i = 0;

    while (i < items.length) {
        const item = items[i];

        if (item.kind === 'user') {
            turnDiffs = [];
            out.push(renderUserItem(item, canRewindNow));
            i++;
            continue;
        }

        // Clean preset: fold consecutive work steps (thinking, tool, subagent, diff) into one crisp summary pill.
        if (isCleanFold && ['thinking', 'tool', 'subagent', 'diff'].includes(item.kind)) {
            const run = [];
            while (i < items.length && ['thinking', 'tool', 'subagent', 'diff'].includes(items[i].kind)) {
                if (items[i].kind === 'diff') turnDiffs.push(items[i]);
                run.push(items[i]);
                i++;
            }
            const groupId = `clean-${run[0].id}`;
            const open = isFoldOpen(groupFoldOverrides, groupId, false);
            const toolCount = run.filter(x => x.kind === 'tool' || x.kind === 'subagent').length;
            const diffCount = run.filter(x => x.kind === 'diff').length;
            const thoughtCount = run.filter(x => x.kind === 'thinking').length;
            const errCount = run.filter(x => x.status === 'error').length;
            const hasRunning = run.some(x => x.status === 'running');
            const bits = [];
            if (toolCount) bits.push(`${toolCount} ${toolCount === 1 ? 'step' : 'steps'}`);
            if (diffCount) bits.push(`${diffCount} ${diffCount === 1 ? 'edit' : 'edits'}`);
            if (thoughtCount && !bits.length) bits.push('thought');

            out.push(`
                <div class="ag-work-group ${open ? 'open' : ''}" data-group-id="${esc(groupId)}" data-group-items="${esc(run.map(r => r.id).join(','))}">
                    <button type="button" class="ag-work-pill" data-toggle-group="${esc(groupId)}" aria-expanded="${open}">
                        <span class="ag-fold-chevron">${iconSvg(open ? 'opens-here' : 'opens-screen')}</span>
                        ${hasRunning ? '<span class="ag-bg-pulse" aria-hidden="true"></span>' : ''}
                        <span class="ag-work-pill-title">Worked</span>
                        <span class="hk-note">${esc(bits.join(' · ') || `${run.length} steps`)}</span>
                        ${errCount ? `<span class="hk-badge small danger">${errCount} ${errCount === 1 ? 'error' : 'errors'}</span>` : ''}
                    </button>
                    ${open ? `<div class="ag-work-rail">${run.map(sub => renderSingleWorkItem(sub, transcript, canSend, session.id, now)).join('')}</div>` : ''}
                </div>
            `);
            continue;
        }

        // Group consecutive completed exploratory tools (Read, Grep, Glob, etc.); break out errors/running tools.
        if (transcript.groupTools && item.kind === 'tool' && EXPLORATORY_TOOLS.has(item.name) && item.status !== 'error' && item.status !== 'running') {
            const run = [];
            while (
                i < items.length
                && items[i].kind === 'tool'
                && EXPLORATORY_TOOLS.has(items[i].name)
                && items[i].status !== 'error'
                && items[i].status !== 'running'
            ) {
                run.push(items[i]);
                i++;
            }
            if (run.length >= 2) {
                const groupId = `exp-${run[0].id}`;
                const open = isFoldOpen(groupFoldOverrides, groupId, isRaw);
                out.push(`
                    <div class="ag-work-group ${open ? 'open' : ''}" data-group-id="${esc(groupId)}" data-group-items="${esc(run.map(r => r.id).join(','))}">
                        <button type="button" class="ag-work-pill" data-toggle-group="${esc(groupId)}" aria-expanded="${open}">
                            <span class="ag-fold-chevron">${iconSvg(open ? 'opens-here' : 'opens-screen')}</span>
                            <span class="ag-work-pill-title">${esc(summarizeExploreGroup(run))}</span>
                            <span class="hk-note ag-truncate">${esc(run.map(formatToolGroupPreview).slice(0, 3).join(', '))}</span>
                        </button>
                        ${open ? `<div class="ag-work-rail">${run.map(sub => renderSingleWorkItem(sub, transcript, canSend, session.id, now)).join('')}</div>` : ''}
                    </div>
                `);
                continue;
            }
            out.push(renderSingleWorkItem(run[0], transcript, canSend, session.id, now));
            continue;
        }

        if (item.kind === 'diff') {
            turnDiffs.push(item);
            out.push(renderDiffItem(item, transcript));
            i++;
            continue;
        }

        if (item.kind === 'assistant') {
            out.push(renderAssistantItem(item, canRewindNow, transcript, turnDiffs));
            turnDiffs = [];
            i++;
            continue;
        }

        out.push(renderSingleWorkItem(item, transcript, canSend, session.id, now));
        i++;
    }

    if (session.state === 'working' || session.state === 'starting') {
        const started = session.activeStepStartedAt ?? (now - 12 * 1000);
        const label = session.activeStepLabel || (session.state === 'starting' ? 'Starting session…' : 'Working');
        out.push(`
            <div class="ag-live-working" aria-live="polite">
                <span class="ag-working-dots" aria-hidden="true"><span></span><span></span><span></span></span>
                <span>${esc(label)}</span>
                <span class="hk-note hk-figures" data-live-elapsed="${started}">${esc(fmtElapsed(now - started))}</span>
            </div>
        `);
    }

    return out.filter(Boolean).join('');
}

function renderUserItem(item, canRewindNow) {
    return `
        <article class="ag-msg ag-msg-user" data-user-msg-id="${esc(item.id)}">
            <div class="ag-user-card">
                <div class="ag-user-text">${esc(item.text)}</div>
                ${item.files?.length || item.images?.length ? `
                    <div class="ag-file-refs">
                        ${(item.files ?? []).map(f => `<span class="ag-file-pill">@${esc(f)}</span>`).join('')}
                        ${(item.images ?? []).map(img => `<span class="ag-file-pill">${iconSvg('view-cards')} ${esc(img)}</span>`).join('')}
                    </div>
                ` : ''}
            </div>
            <div class="ag-msg-hover-bar">
                <span class="hk-note hk-figures">${esc(fmtClock(item.time))}</span>
                <button type="button" class="ag-inline-act" data-copy-text="${esc(item.text)}" title="Copy prompt">
                    ${iconSvg('content')}
                    <span>Copy</span>
                </button>
                ${canRewindNow && item.rewindable ? `
                    <button type="button" class="ag-inline-act" data-rewind-to="${esc(item.id)}">
                        ${iconSvg('reset')}
                        Rewind here
                    </button>
                ` : ''}
            </div>
        </article>
    `;
}

function renderAssistantItem(item, canRewindNow, transcript, turnDiffs = []) {
    const tok = item.turnTokens;
    const uniqueFiles = [];
    const seenFiles = new Map();
    for (const d of turnDiffs) {
        const prev = seenFiles.get(d.file);
        if (prev) {
            prev.added += d.added || 0;
            prev.removed += d.removed || 0;
        } else {
            const entry = { file: d.file, id: d.id, added: d.added || 0, removed: d.removed || 0 };
            seenFiles.set(d.file, entry);
            uniqueFiles.push(entry);
        }
    }
    const totalAdded = uniqueFiles.reduce((a, d) => a + d.added, 0);
    const totalRemoved = uniqueFiles.reduce((a, d) => a + d.removed, 0);
    const cachePct = tok && (tok.input + tok.cacheRead) > 0
        ? Math.round((tok.cacheRead / (tok.input + tok.cacheRead)) * 100)
        : null;

    return `
        <article class="ag-msg ag-msg-assistant ${item.streaming ? 'streaming' : ''}">
            <div class="ag-md-body">${renderMarkdown(item.text)}</div>
            ${uniqueFiles.length ? `
                <div class="ag-turn-files-bar">
                    <button type="button" class="ag-turn-files-pill" data-review-file="${esc(uniqueFiles[0].file)}" title="Review changed files from this turn">
                        ${iconSvg('edit')}
                        <span>${uniqueFiles.length} ${uniqueFiles.length === 1 ? 'file' : 'files'} changed</span>
                        <span class="hk-figures ag-diff-stats"><span class="ag-good-text">+${totalAdded}</span> <span class="ag-danger-text">−${totalRemoved}</span></span>
                    </button>
                </div>
            ` : ''}
            <div class="ag-msg-hover-bar ${transcript.showTurnStats ? 'always-shown' : ''}">
                <span class="hk-note hk-figures">${esc(fmtClock(item.time))}</span>
                ${item.streaming ? '<span class="ag-streaming-dot">Streaming…</span>' : ''}
                ${tok && (tok.input || tok.output) ? `
                    <span class="hk-note hk-figures">${fmtTokens(tok.input)} in · ${fmtTokens(tok.output)} out${cachePct !== null ? ` · ${cachePct}% cached` : ''}</span>
                ` : ''}
                <button type="button" class="ag-inline-act" data-copy-text="${esc(item.text)}" title="Copy response as Markdown">
                    ${iconSvg('content')}
                    <span>Copy</span>
                </button>
                ${canRewindNow && item.rewindable ? `
                    <button type="button" class="ag-inline-act" data-rewind-to="${esc(item.id)}">
                        ${iconSvg('reset')}
                        Rewind here
                    </button>
                ` : ''}
            </div>
        </article>
    `;
}

function renderDiffItem(item, transcript) {
    const defaultExpanded = transcript.expandDiffs || transcript.preset === 'raw';
    const isExpanded = isFoldOpen(diffFoldOverrides, item.id, defaultExpanded);
    const showAll = isExpanded || item.lines.length <= 12;
    const shownLines = showAll ? item.lines : item.lines.slice(0, 12);
    const rawDiff = item.lines.join('\n');
    const formattedLines = formatDiffLinesHtml(shownLines);

    return `
        <div class="ag-diff-card" data-diff-card="${esc(item.id)}">
            <div class="ag-diff-head">
                <span class="ag-mono ag-truncate" title="${esc(item.file)}">${esc(item.file)}</span>
                ${diffChangeBadgeHtml(item.changeType, item.oldFile)}
                <span class="hk-figures ag-diff-stats ag-push-end">
                    <span class="ag-good-text">+${item.added}</span>
                    <span class="ag-danger-text">−${item.removed}</span>
                </span>
                <button type="button" class="ag-micro-pill" data-review-file="${esc(item.file)}" title="Open in Diff review">Review</button>
                <button type="button" class="ag-micro-pill" data-diff-inline-wrap aria-pressed="false" title="Toggle line wrap">Wrap</button>
                <button type="button" class="ag-micro-pill" data-copy-text="${esc(item.file)}" title="Copy file path">Path</button>
                <button type="button" class="ag-micro-pill" data-copy-text="${esc(rawDiff)}" title="Copy diff">Copy</button>
            </div>
            <pre class="ag-diff-body">${formattedLines}</pre>
            ${item.lines.length > 12 ? `
                <button type="button" class="ag-diff-more" data-toggle-diff="${esc(item.id)}" aria-expanded="${showAll}">
                    ${showAll ? 'Show less' : `Show all ${item.lines.length} lines`}
                </button>
            ` : ''}
        </div>
    `;
}

function renderSingleWorkItem(item, transcript, canSend = true, sessionId = '', now = Date.now()) {
    const isRaw = transcript.preset === 'raw';

    if (item.kind === 'thinking') {
        const open = isFoldOpen(itemFoldOverrides, item.id, isRaw || transcript.showThinking);
        return `
            <div class="ag-fold ag-fold-thinking ${open ? 'open' : ''}">
                <button type="button" class="ag-fold-line" data-toggle-item="${esc(item.id)}" aria-expanded="${open}">
                    <span class="ag-fold-chevron">${iconSvg(open ? 'opens-here' : 'opens-screen')}</span>
                    <span class="ag-fold-kind">Thought${item.duration ? ` · ${esc(item.duration)}` : ''}</span>
                    <span class="ag-fold-summary">${esc(item.summary)}</span>
                </button>
                ${open ? `<div class="ag-fold-body ag-thinking-body">${renderMarkdown(item.text)}</div>` : ''}
            </div>
        `;
    }

    if (item.kind === 'plan') {
        const doneCount = item.steps.filter(st => st.done).length;
        return `
            <div class="ag-plan-card">
                <div class="ag-plan-head">
                    <span class="ag-plan-title">${esc(item.title)}</span>
                    <span class="hk-note hk-figures">${doneCount} / ${item.steps.length}</span>
                </div>
                <ul class="ag-plan-steps">
                    ${item.steps.map(st => `
                        <li class="${st.done ? 'done' : ''}">
                            <span class="ag-step-icon">${iconSvg(st.done ? 'done' : 'waiting')}</span>
                            <span>${esc(st.text)}</span>
                        </li>
                    `).join('')}
                </ul>
            </div>
        `;
    }

    if (item.kind === 'tool') {
        const open = isFoldOpen(itemFoldOverrides, item.id, isRaw);
        const isShell = item.name === 'Bash' || item.name === 'Terminal' || item.name === 'Shell';
        const isRunning = item.status === 'running';
        const isError = item.status === 'error';
        const isInterrupted = item.status === 'interrupted';
        const statusCls = isError ? 'is-error' : isRunning ? 'is-running' : isInterrupted ? 'is-interrupted' : '';
        const hasInput = Boolean(item.input && String(item.input).trim());
        const hasOutput = Boolean(item.output && String(item.output).trim());
        const outputLineCount = hasOutput ? String(item.output).split('\n').length : 0;
        const canExpandOutput = hasOutput && (outputLineCount > 14 || String(item.output).length > 700);
        return `
            <div class="ag-fold ${isShell ? 'ag-fold-shell' : ''} ${statusCls} ${open ? 'open' : ''}">
                <button type="button" class="ag-fold-line" data-toggle-item="${esc(item.id)}" aria-expanded="${open}">
                    <span class="ag-fold-chevron">${iconSvg(open ? 'opens-here' : 'opens-screen')}</span>
                    ${isRunning ? '<span class="ag-bg-pulse" aria-hidden="true"></span>' : ''}
                    <span class="ag-tool-name">${esc(item.name)}</span>
                    <span class="ag-fold-summary ag-mono">${esc(item.arg)}</span>
                    ${isError ? '<span class="hk-badge small danger">Error</span>' : ''}
                    ${isInterrupted ? '<span class="hk-badge small warn">Interrupted</span>' : ''}
                    <span class="hk-note hk-figures ag-push-end" ${isRunning && item.startedAt ? `data-live-elapsed="${item.startedAt}"` : ''}>${esc(isRunning && item.startedAt ? fmtElapsed(now - item.startedAt) : (item.duration || ''))}</span>
                </button>
                ${open ? `
                    <div class="ag-fold-body">
                        ${hasInput ? `
                            <div class="ag-tool-io-block" data-tool-io>
                                <div class="ag-code-label-row">
                                    <span class="ag-code-label">Input</span>
                                    <div class="ag-code-actions">
                                        <button type="button" class="ag-micro-pill" data-tool-wrap aria-pressed="false" title="Toggle line wrap">Wrap</button>
                                        <button type="button" class="ag-micro-pill" data-copy-text="${esc(item.input)}">Copy</button>
                                    </div>
                                </div>
                                <pre class="ag-code-block ag-tool-pre">${esc(item.input)}</pre>
                            </div>
                        ` : ''}
                        ${hasOutput ? `
                            <div class="ag-tool-io-block" data-tool-io>
                                <div class="ag-code-label-row">
                                    <span class="ag-code-label">Output${outputLineCount > 1 ? ` · ${outputLineCount} lines` : ''}</span>
                                    <div class="ag-code-actions">
                                        ${canExpandOutput ? `<button type="button" class="ag-micro-pill" data-tool-expand aria-pressed="false" title="Expand full output">Expand</button>` : ''}
                                        <button type="button" class="ag-micro-pill" data-tool-wrap aria-pressed="false" title="Toggle line wrap">Wrap</button>
                                        <button type="button" class="ag-micro-pill" data-copy-text="${esc(item.output)}">Copy</button>
                                    </div>
                                </div>
                                <pre class="ag-code-block ag-tool-pre ag-code-scroll">${esc(item.output)}</pre>
                            </div>
                        ` : ''}
                        ${!hasInput && !hasOutput ? '<div class="hk-note">No input or output recorded.</div>' : ''}
                    </div>
                ` : ''}
            </div>
        `;
    }

    if (item.kind === 'subagent') {
        const open = isFoldOpen(itemFoldOverrides, item.id, isRaw);
        const isRunning = item.status === 'running';
        const isError = item.status === 'error';
        const isStopped = item.status === 'stopped' || item.status === 'interrupted';
        const statusCls = isError ? 'is-error' : isRunning ? 'is-running' : isStopped ? 'is-interrupted' : '';
        const started = item.startedAt ?? item.time;
        const durationHtml = isRunning && started
            ? `<span class="hk-note hk-figures ag-push-end">${item.steps.length} calls · <span data-live-elapsed="${started}">${esc(fmtElapsed(now - started))}</span></span>`
            : `<span class="hk-note hk-figures ag-push-end">${item.steps.length} calls · ${esc(item.duration || '')}</span>`;
        return `
            <div class="ag-fold ag-fold-subagent ${statusCls} ${open ? 'open' : ''}" data-subagent-card="${esc(item.id)}">
                <div class="ag-fold-head">
                    <button type="button" class="ag-fold-line" data-toggle-item="${esc(item.id)}" aria-expanded="${open}">
                        <span class="ag-fold-chevron">${iconSvg(open ? 'opens-here' : 'opens-screen')}</span>
                        ${isRunning ? '<span class="ag-bg-pulse" aria-hidden="true"></span>' : ''}
                        <span class="ag-tool-name">Subagent · ${esc(item.role)}</span>
                        <span class="ag-fold-summary">${esc(item.summary)}</span>
                        ${isError ? '<span class="hk-badge small danger">Error</span>' : ''}
                        ${isStopped ? '<span class="hk-badge small warn">Stopped</span>' : ''}
                        ${durationHtml}
                    </button>
                    ${isRunning ? `<button type="button" class="ag-insp-mini-btn danger ag-fold-stop-btn" ${item.bgId ? `data-stop-bg="${esc(item.bgId)}"` : ''} data-stop-subagent="${esc(item.id)}" title="Stop running subagent">Stop</button>` : ''}
                </div>
                ${open ? `
                    <div class="ag-fold-body">
                        <div class="hk-note ag-subagent-prompt">Task: ${esc(item.prompt)}</div>
                        <div class="ag-subagent-steps">
                            ${item.steps.map(st => `
                                <div class="ag-subagent-step">
                                    <span class="ag-tool-name">${esc(st.tool)}</span>
                                    <span class="ag-mono">${esc(st.arg)}</span>
                                    <span class="hk-note">${esc(st.result)}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                ` : ''}
            </div>
        `;
    }

    if (item.kind === 'diff') return renderDiffItem(item, transcript);

    if (item.kind === 'compaction') {
        const hasSummary = Boolean(item.summary && String(item.summary).trim());
        const open = hasSummary && isFoldOpen(itemFoldOverrides, item.id, isRaw);
        const timeStr = item.time ? ` · ${fmtClock(item.time)}` : '';
        return `
            <div class="ag-compaction-wrap ${open ? 'open' : ''}">
                <div class="ag-divider-event">
                    <span class="ag-divider-line"></span>
                    ${hasSummary ? `
                        <button type="button" class="ag-divider-btn ag-divider-text hk-figures" data-toggle-item="${esc(item.id)}" aria-expanded="${open}" title="Toggle compaction summary">
                            <span class="ag-fold-chevron">${iconSvg(open ? 'opens-here' : 'opens-screen')}</span>
                            <span>Compacted ${fmtTokens(item.beforeTokens)} → ${fmtTokens(item.afterTokens)}${esc(timeStr)}</span>
                        </button>
                    ` : `
                        <span class="ag-divider-text hk-figures">Compacted ${fmtTokens(item.beforeTokens)} → ${fmtTokens(item.afterTokens)}${esc(timeStr)}</span>
                    `}
                    <span class="ag-divider-line"></span>
                </div>
                ${open ? `<div class="ag-compaction-summary hk-note">${esc(item.summary)}</div>` : ''}
            </div>
        `;
    }

    if (item.kind === 'switch') {
        const meta = [
            fmtClock(item.time),
            item.automatic ? 'Automatic' : null,
            item.reason || null,
        ].filter(Boolean).join(' · ');
        return `
            <div class="ag-divider-event ag-divider-switch">
                <span class="ag-divider-line"></span>
                <span class="ag-divider-text" title="${esc(meta)}">
                    ${iconSvg('switch-mode')}
                    Switched ${esc(item.from)} → ${esc(item.to)} · ${esc(meta)}
                </span>
                <span class="ag-divider-line"></span>
            </div>
        `;
    }

    if (item.kind === 'model-change') {
        const meta = [
            item.time ? fmtClock(item.time) : null,
            item.reason || null,
        ].filter(Boolean).join(' · ');
        return `
            <div class="ag-divider-event ag-divider-model">
                <span class="ag-divider-line"></span>
                <span class="ag-divider-text" title="${esc(meta)}">
                    Model changed: ${esc(item.from)} → ${esc(item.to)}${meta ? ` · ${esc(meta)}` : ''}
                </span>
                <span class="ag-divider-line"></span>
            </div>
        `;
    }

    if (item.kind === 'interrupted') {
        const timeStr = item.time ? ` · ${fmtClock(item.time)}` : '';
        return `
            <div class="ag-divider-event ag-divider-interrupted">
                <span class="ag-divider-line"></span>
                <span class="ag-divider-text">
                    ${esc(item.text || 'Turn interrupted')}${esc(timeStr)}
                </span>
                <span class="ag-divider-line"></span>
            </div>
        `;
    }

    if (item.kind === 'bg-event') {
        const timeStr = item.time ? ` · ${fmtClock(item.time)}` : '';
        return `
            <div class="ag-divider-event ag-divider-bg">
                <span class="ag-divider-line"></span>
                <span class="ag-divider-text">
                    ${esc(item.text || item.label || 'Background task update')}${esc(timeStr)}
                </span>
                <span class="ag-divider-line"></span>
            </div>
        `;
    }

    if (item.kind === 'error') {
        const detail = item.detail || '';
        const copyVal = detail || item.text || item.title || '';
        return `
            <div class="ag-event-card ag-event-error" role="alert">
                <div class="ag-event-head">
                    <span class="ag-event-icon">${iconSvg('fault')}</span>
                    <span class="ag-event-title">${esc(item.title || 'Error')}</span>
                    ${item.time ? `<span class="hk-note hk-figures ag-push-end">${esc(fmtClock(item.time))}</span>` : ''}
                    ${copyVal ? `<button type="button" class="ag-micro-pill" data-copy-text="${esc(copyVal)}" title="Copy error details">Copy</button>` : ''}
                </div>
                ${item.text ? `<div class="ag-event-text">${esc(item.text)}</div>` : ''}
                ${detail ? `<pre class="ag-code-block">${esc(detail)}</pre>` : ''}
            </div>
        `;
    }

    if (item.kind === 'cli-notice') {
        return `
            <div class="ag-event-card ag-event-notice" role="status">
                <div class="ag-event-head">
                    <span class="ag-state-dot tone-${item.tone === 'warn' ? 'warn' : 'muted'}" aria-hidden="true"></span>
                    <span class="ag-event-title">${esc(item.title || 'CLI notice')}</span>
                    ${item.time ? `<span class="hk-note hk-figures ag-push-end">${esc(fmtClock(item.time))}</span>` : ''}
                </div>
                ${item.text ? `<div class="ag-event-text">${esc(item.text)}</div>` : ''}
            </div>
        `;
    }

    if (item.kind === 'unknown') {
        const open = isFoldOpen(itemFoldOverrides, item.id, isRaw);
        const pretty = formatPrettyJson(item.raw);
        return `
            <div class="ag-fold ag-fold-unknown ${open ? 'open' : ''}">
                <button type="button" class="ag-fold-line" data-toggle-item="${esc(item.id)}" aria-expanded="${open}">
                    <span class="ag-fold-chevron">${iconSvg(open ? 'opens-here' : 'opens-screen')}</span>
                    <span class="hk-badge small warn">Unknown event</span>
                    <span class="ag-mono ag-fold-summary">${esc(item.eventType)}</span>
                    <span class="hk-note hk-figures ag-push-end">${esc(fmtClock(item.time))}</span>
                </button>
                ${open ? `
                    <div class="ag-fold-body">
                        <div class="ag-code-label-row">
                            <span class="ag-code-label">Raw payload</span>
                            <button type="button" class="ag-micro-pill" data-copy-text="${esc(pretty)}" title="Copy JSON payload">Copy</button>
                        </div>
                        <pre class="ag-code-block ag-code-scroll">${esc(pretty)}</pre>
                    </div>
                ` : ''}
            </div>
        `;
    }

    if (item.kind === 'permission') {
        if (item.resolved) {
            const isDenied = item.resolved === 'denied';
            const isCancelled = item.resolved === 'cancelled';
            const toneCls = isDenied ? 'is-denied' : isCancelled ? 'is-cancelled' : '';
            return `
                <div class="ag-resolved-inline ${toneCls}">
                    ${iconSvg(isDenied || isCancelled ? 'close' : 'done')}
                    <span>Permission ${esc(item.resolved)}: <strong>${esc(item.summary)}</strong></span>
                </div>
            `;
        }
        const rules = Array.isArray(item.suggestedRules)
            ? item.suggestedRules.filter(Boolean)
            : (item.suggestedRule ? [item.suggestedRule] : []);
        return `
            <div class="ag-inline-card" role="region" aria-label="Permission request">
                <div class="ag-inline-card-head">
                    <span class="ag-state-dot tone-warn" aria-hidden="true"></span>
                    <span class="ag-inline-card-title">Permission · ${esc(item.tool)}</span>
                    <span class="hk-note">${esc(item.summary)}</span>
                </div>
                <pre class="ag-code-block">${esc(item.detail)}</pre>
                ${rules.length ? `
                    <div class="ag-perm-rules">
                        ${rules.map(r => `<div class="ag-perm-rule hk-note"><span class="ag-perm-rule-label">Rule:</span> <span class="ag-mono">${esc(r)}</span></div>`).join('')}
                    </div>
                ` : ''}
                <div class="ag-inline-card-actions">
                    <button type="button" class="hk-button small primary" data-perm-id="${esc(item.id)}" data-perm-act="allowed once" ${canSend ? '' : 'disabled'}>Allow once</button>
                    ${rules.length ? `<button type="button" class="hk-button small" data-perm-id="${esc(item.id)}" data-perm-act="always allowed" title="${esc(rules.join('; '))}" ${canSend ? '' : 'disabled'}>Always allow</button>` : ''}
                    <button type="button" class="hk-button small danger" data-perm-id="${esc(item.id)}" data-perm-act="denied" ${canSend ? '' : 'disabled'}>Deny</button>
                </div>
            </div>
        `;
    }

    if (item.kind === 'question') {
        if (item.answered) {
            return `
                <div class="ag-resolved-inline">
                    ${iconSvg('done')}
                    <span>Answered: <strong>${esc(item.answered)}</strong></span>
                </div>
            `;
        }
        const qKey = `${sessionId}:${item.id}`;
        const ownDraft = questionDrafts.get(qKey) ?? '';
        const selected = questionMultiDrafts.get(qKey) ?? new Set();
        const isMulti = Boolean(item.multiSelect);
        const canSubmitOwn = canSend && ownDraft.trim().length > 0;
        const canSubmitMulti = canSend && (selected.size > 0 || ownDraft.trim().length > 0);
        return `
            <div class="ag-inline-card" role="region" aria-label="Question from session">
                <div class="ag-inline-card-head">
                    <span class="ag-state-dot tone-warn" aria-hidden="true"></span>
                    <span class="ag-inline-card-title">${esc(item.prompt)}</span>
                    ${isMulti ? '<span class="hk-note ag-push-end">Select one or more</span>' : ''}
                </div>
                <div class="hk-answers">
                    ${item.options.map(opt => {
                        const picked = isMulti && selected.has(opt.label);
                        return `
                            <button type="button" class="hk-answer ${picked ? 'is-selected' : ''}" ${isMulti ? `data-question-multi="${esc(item.id)}" aria-pressed="${picked}"` : `data-question-id="${esc(item.id)}"`} data-answer-label="${esc(opt.label)}" ${canSend ? '' : 'disabled'}>
                                <span>${esc(opt.label)}</span>
                                <span class="hk-note">${esc(opt.detail)}</span>
                            </button>
                        `;
                    }).join('')}
                    ${item.allowOwn ? `
                        <div class="hk-answer hk-own">
                            <span>Own answer</span>
                            <input type="text" class="ag-own-input" data-own-input="${esc(item.id)}" value="${esc(ownDraft)}" placeholder="Type another answer…" ${canSend ? '' : 'disabled'}>
                            ${!isMulti ? `<button type="button" class="hk-button small primary" data-question-own="${esc(item.id)}" ${canSubmitOwn ? '' : 'disabled'}>Send</button>` : ''}
                        </div>
                    ` : ''}
                </div>
                ${isMulti ? `
                    <div class="ag-inline-card-actions">
                        <button type="button" class="hk-button small primary" data-question-multi-submit="${esc(item.id)}" ${canSubmitMulti ? '' : 'disabled'}>Submit selection</button>
                    </div>
                ` : ''}
            </div>
        `;
    }

    return '';
}

// --- Composer ------------------------------------------------------------------------------------

function getSuggestContext(draft, caretPos = draft.length) {
    const pos = Math.max(0, Math.min(typeof caretPos === 'number' ? caretPos : draft.length, draft.length));
    const before = draft.slice(0, pos);
    const after = draft.slice(pos);

    const leadWs = before.match(/^(\s*)/)[1].length;
    const trimmedBefore = before.slice(leadWs);
    if (trimmedBefore.startsWith('/')) {
        if (/^\/[^\s]*$/.test(trimmedBefore) && (after === '' || /^\s/.test(after))) {
            return { kind: 'command', token: trimmedBefore.toLowerCase(), start: leadWs, end: pos };
        }
        const fullTrimmed = draft.trimStart();
        const cmdToken = fullTrimmed.split(/\s/)[0].toLowerCase();
        return { kind: 'command-check', token: cmdToken };
    }

    const atMatch = /(^|\s)(@([^\s]*))$/.exec(before);
    if (atMatch) {
        const start = before.length - atMatch[2].length;
        const tailLen = (/^[^\s]*/.exec(after)?.[0].length ?? 0);
        return { kind: 'file', query: atMatch[3], start, end: pos + tailLen };
    }

    const fullTrimmed = draft.trimStart();
    if (fullTrimmed.startsWith('/')) {
        const cmdToken = fullTrimmed.split(/\s/)[0].toLowerCase();
        return { kind: 'command-check', token: cmdToken };
    }
    return null;
}

function buildSuggestHtml(draft, session, cli, acc, activeIdx = 0, caretPos = draft.length) {
    const commands = acc?.offer.commands ?? [];
    const files = session.filesInFolder ?? [];
    const ctx = getSuggestContext(draft, caretPos);
    if (!ctx) return '';

    if (ctx.kind === 'command') {
        const matches = commands.filter(c => c.name.toLowerCase().startsWith(ctx.token));
        const clamped = matches.length ? ((activeIdx % matches.length) + matches.length) % matches.length : 0;
        return `
            <div class="ag-composer-suggest" role="listbox" aria-label="Slash commands and skills">
                ${matches.length ? matches.map((c, idx) => `
                    <button type="button" class="ag-suggest-row ${idx === clamped ? 'is-active' : ''}" role="option" aria-selected="${idx === clamped}" data-suggest-idx="${idx}" data-pick-command="${esc(c.name)}" data-takes-args="${c.takesArgs ? 'true' : 'false'}">
                        <span class="ag-mono">${esc(c.name)}</span>
                        <span class="hk-note">${esc(c.desc)}</span>
                    </button>
                `).join('') : `
                    <div class="ag-suggest-warn">
                        ${iconSvg('fault')}
                        <span><strong>${esc(ctx.token)}</strong> is not available in structured mode. Use <strong>Open in real CLI</strong> from the session menu.</span>
                    </div>
                `}
            </div>
        `;
    }
    if (ctx.kind === 'command-check') {
        const known = commands.some(c => c.name.toLowerCase() === ctx.token);
        if (!known) {
            return `
                <div class="ag-composer-suggest" role="alert">
                    <div class="ag-suggest-warn">
                        ${iconSvg('fault')}
                        <span><strong>${esc(ctx.token)}</strong> is not available in structured mode. Use <strong>Open in real CLI</strong> from the session menu.</span>
                    </div>
                </div>
            `;
        }
        return '';
    }
    if (ctx.kind === 'file') {
        const matches = files.filter(f => f.toLowerCase().includes(ctx.query.toLowerCase()));
        const clamped = matches.length ? ((activeIdx % matches.length) + matches.length) % matches.length : 0;
        return `
            <div class="ag-composer-suggest" role="listbox" aria-label="Files in folder">
                ${matches.length ? matches.map((f, idx) => `
                    <button type="button" class="ag-suggest-row ${idx === clamped ? 'is-active' : ''}" role="option" aria-selected="${idx === clamped}" data-suggest-idx="${idx}" data-pick-file="${esc(f)}">
                        <span class="ag-mono">@${esc(f)}</span>
                        <span class="hk-note">${esc(session.repoLabel)}</span>
                    </button>
                `).join('') : `<div class="ag-suggest-warn"><span>No file matching "${esc(ctx.query)}".</span></div>`}
            </div>
        `;
    }
    return '';
}

function renderModelPopover(session, offerModels, efforts, resolvedEffort) {
    return `
        ${session.modelChangedByCli && session.modelChangeNote ? `
            <div class="ag-insp-note warn ag-model-cli-note">${esc(session.modelChangeNote)}</div>
        ` : ''}

        ${offerModels.length ? `
            <div class="ag-model-list" role="radiogroup" aria-label="Model">
                ${offerModels.map((m, idx) => {
                    const selected = m.id === session.model;
                    const shortcut = idx < 9 ? String(idx + 1) : '';
                    return `
                        <button
                            type="button"
                            class="hk-menu-item ag-model-option ${selected ? 'is-selected' : ''}"
                            role="radio"
                            aria-checked="${selected}"
                            data-pick-model="${esc(m.id)}"
                            ${shortcut ? `data-model-key="${shortcut}"` : ''}
                        >
                            <span class="ag-model-option-label">${esc(m.label)}</span>
                            ${selected
                                ? `<span class="ag-model-check" aria-hidden="true">${iconSvg('done')}</span>`
                                : (shortcut ? `<span class="ag-model-shortcut hk-figures" aria-hidden="true">${shortcut}</span>` : '')
                            }
                        </button>
                    `;
                }).join('')}
            </div>
        ` : `<div class="hk-note ag-model-empty">No models reported by this account.</div>`}

        ${efforts.length ? `
            <hr class="ag-model-sep-line">
            <div class="ag-effort-row-wrap" data-effort-submenu-wrap>
                <button
                    type="button"
                    class="hk-menu-item ag-effort-trigger"
                    data-effort-trigger
                    aria-haspopup="menu"
                    aria-expanded="false"
                >
                    <span class="ag-effort-trigger-label">Effort</span>
                    <span class="ag-effort-trigger-val">${esc(effortLabel(resolvedEffort))}</span>
                    <span class="ag-effort-trigger-chev" aria-hidden="true">${iconSvg('opens-screen')}</span>
                </button>
                <div class="ag-effort-flyout" data-effort-flyout role="menu" aria-label="Reasoning effort">
                    ${efforts.map(ef => {
                        const isCur = resolvedEffort === ef;
                        return `
                            <button
                                type="button"
                                class="hk-menu-item ag-effort-option ${isCur ? 'is-selected' : ''}"
                                role="menuitemradio"
                                aria-checked="${isCur}"
                                data-pick-effort="${esc(ef)}"
                            >
                                <span class="ag-model-option-label">${esc(effortLabel(ef))}</span>
                                ${isCur ? `<span class="ag-model-check" aria-hidden="true">${iconSvg('done')}</span>` : ''}
                            </button>
                        `;
                    }).join('')}
                </div>
            </div>
        ` : ''}
    `;
}

function renderComposer({
    session, cli, acc, canSend, draft, attached,
    contextRatio, contextPct, contextWarn,
    efforts, resolvedEffort,
    idModelPop, idModeMenu, state,
}) {
    const queuedList = Array.isArray(session.queuedMessages) ? session.queuedMessages : [];
    const queuedHtml = queuedList.length ? `
        <div class="ag-queued-stack">
            ${queuedList.map((q, idx) => {
                const attachCount = (q.files?.length ?? 0) + (q.images?.length ?? 0);
                const attachNote = attachCount ? ` (+${attachCount} ${attachCount === 1 ? 'attachment' : 'attachments'})` : '';
                return `
                    <div class="ag-queued-banner">
                        <span class="hk-badge small">${queuedList.length > 1 ? `Queued ${idx + 1}/${queuedList.length}` : 'Queued'}</span>
                        <span class="ag-queued-text" title="${esc((q.text || '(image attached)') + attachNote)}">${esc((q.text || '(image attached)') + attachNote)}</span>
                        <button type="button" class="hk-button small primary" data-act="send-now" data-queue-id="${esc(q.id)}">Send now</button>
                        <button type="button" class="hk-button small quiet" data-act="take-back" data-queue-id="${esc(q.id)}">Edit</button>
                        <button type="button" class="hk-button small quiet" data-act="remove-queued" data-queue-id="${esc(q.id)}" title="Remove queued message">Remove</button>
                    </div>
                `;
            }).join('')}
        </div>
    ` : '';

    const circ = 2 * Math.PI * 6;
    const dashOffset = circ * (1 - contextRatio);
    const placeholder = canSend
        ? (session.state === 'working' ? 'Queue a message for this turn (/ commands, @ files)…' : 'Message session (/ commands, @ files)…')
        : (session.state === 'stopped-limit' ? 'Session stopped at account limit — switch accounts or wait for reset.' : 'Session is read-only in its current state.');

    const hasContent = Boolean(draft.trim() || attached.length);

    return `
        <footer class="ag-composer-wrap">
            <div class="ag-composer-inner">
                ${queuedHtml}
                <div data-suggest-host>${buildSuggestHtml(draft, session, cli, acc)}</div>
                <div class="ag-composer ${canSend ? '' : 'disabled'}">
                    ${attached.length ? `
                        <div class="ag-attachments">
                            ${attached.map((a, idx) => `
                                <span class="ag-attach-chip">
                                    ${a.kind === 'image' && a.thumb
                                        ? `<img class="ag-attach-thumb" src="${esc(a.thumb)}" alt="">`
                                        : iconSvg(a.kind === 'image' ? 'view-cards' : 'content')
                                    }
                                    <span>${esc(a.label)}</span>
                                    <button type="button" class="ag-attach-remove" data-remove-attach="${idx}" aria-label="Remove ${esc(a.label)}">${iconSvg('close')}</button>
                                </span>
                            `).join('')}
                        </div>
                    ` : ''}
                    <textarea
                        class="ag-composer-input"
                        data-composer-input
                        rows="1"
                        placeholder="${esc(placeholder)}"
                        ${canSend ? '' : 'disabled'}
                    >${esc(draft)}</textarea>
                    <div class="ag-composer-foot">
                        <div class="ag-composer-selectors">
                            <button
                                type="button"
                                class="ag-quiet-select ag-model-select ${session.modelChangedByCli ? 'warn' : ''}"
                                data-menu="${esc(idModelPop)}"
                                ${canSend ? '' : 'disabled'}
                                title="${session.modelChangedByCli ? esc(session.modelChangeNote) : (efforts.length ? 'Model & reasoning effort' : 'Model')}"
                            >
                                <span>${esc(modelShortName(state, session))}</span>
                                ${resolvedEffort ? `<span class="ag-model-sep" aria-hidden="true">·</span> <span class="ag-model-effort">${esc(effortLabel(resolvedEffort))}</span>` : ''}
                                ${iconSvg('opens-here')}
                            </button>
                            <button type="button" class="ag-quiet-select" data-menu="${esc(idModeMenu)}" ${canSend ? '' : 'disabled'} title="Permission mode">
                                <span>${esc(permissionModeLabel(session.permissionMode))}</span>
                                ${iconSvg('opens-here')}
                            </button>
                            <button type="button" class="ag-micro-btn" data-act="attach-image" ${canSend ? '' : 'disabled'} title="Attach image">
                                ${iconSvg('view-cards')}
                            </button>
                        </div>

                        <div class="ag-composer-right">
                            <button type="button" class="ag-context-pill hk-figures ${contextWarn ? 'warn' : ''}" data-act="open-context" title="Open context overview (${fmtNumber(session.contextUsed)} / ${fmtNumber(session.contextMax)} tokens · ${fmtPercent(session.cacheShare)} cached)">
                                <svg class="ag-ring" viewBox="0 0 16 16" aria-hidden="true">
                                    <circle class="ag-ring-track" cx="8" cy="8" r="6" />
                                    <circle class="ag-ring-fill" cx="8" cy="8" r="6" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}" />
                                </svg>
                                <span>${contextPct}%</span>
                            </button>
                            ${session.state === 'working' ? `
                                <button type="button" class="hk-button small" data-act="interrupt" title="Interrupt turn">
                                    ${iconSvg('pause')}
                                    Stop
                                </button>
                            ` : ''}
                            <button type="button" class="hk-button small primary" data-act="send-message" ${canSend && hasContent ? '' : 'disabled'}>
                                ${session.state === 'working' ? 'Queue' : 'Send'}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </footer>
    `;
}

// --- Scroll, Jump Rail & Event Wiring ------------------------------------------------------------

function wireJumpRailAndScroll(host, paneId, sessionId, signal) {
    const streamEl = host.querySelector('[data-stream]');
    const latestBtn = host.querySelector('[data-jump-latest]');
    const rail = host.querySelector('[data-jump-rail]');
    const wrapEl = host.querySelector('.ag-stream-wrap');
    const previewEl = host.querySelector('[data-jump-preview]');
    const previewMeta = host.querySelector('[data-jump-preview-meta]');
    const previewText = host.querySelector('[data-jump-preview-text]');
    if (!streamEl) return;

    const shellEl = host.querySelector('.ag-session-shell');
    const syncScrollbarGutter = () => {
        if (!shellEl || !streamEl.isConnected) return;
        const sbw = Math.max(0, streamEl.offsetWidth - streamEl.clientWidth);
        shellEl.style.setProperty('--ag-sb-w', `${sbw}px`);
        syncSlideOverInspectorInert(shellEl);
    };
    syncScrollbarGutter();
    const sbRo = new ResizeObserver(syncScrollbarGutter);
    sbRo.observe(streamEl);
    if (shellEl) sbRo.observe(shellEl);

    const dotBtns = rail ? [...rail.querySelectorAll('[data-jump-msg]')] : [];
    const userEls = dotBtns.map(b => streamEl.querySelector(`[data-user-msg-id="${CSS.escape(b.dataset.jumpMsg)}"]`));

    let pinnedUntil = 0;
    let rafId = 0;

    signal?.addEventListener('abort', () => {
        sbRo.disconnect();
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
        }
    }, { once: true });

    const setActive = idx => {
        for (let i = 0; i < dotBtns.length; i++) {
            const on = i === idx;
            dotBtns[i].classList.toggle('is-active', on);
            if (on) dotBtns[i].setAttribute('aria-current', 'true');
            else dotBtns[i].removeAttribute('aria-current');
        }
    };

    const syncScroll = () => {
        rafId = 0;
        if (!streamEl.isConnected) return;
        const distFromBottom = streamEl.scrollHeight - (streamEl.scrollTop + streamEl.clientHeight);
        const atBottom = distFromBottom <= AT_BOTTOM_THRESHOLD;
        scrollStateByPane.set(paneId, { sessionId, atBottom, scrollTop: streamEl.scrollTop });
        latestBtn?.classList.toggle('is-shown', !atBottom && streamEl.scrollHeight > streamEl.clientHeight + 80);

        if (dotBtns.length < 2 || performance.now() < pinnedUntil) return;
        const streamRect = streamEl.getBoundingClientRect();
        let activeIdx = 0;
        if (distFromBottom <= 10) {
            activeIdx = userEls.length - 1;
        } else {
            const cutoff = streamRect.top + Math.min(140, streamRect.height * 0.35);
            for (let i = 0; i < userEls.length; i++) {
                const el = userEls[i];
                if (!el) continue;
                if (el.getBoundingClientRect().top <= cutoff) activeIdx = i;
                else break;
            }
        }
        setActive(activeIdx);
    };

    streamEl.addEventListener('scroll', () => {
        if (!rafId) rafId = requestAnimationFrame(syncScroll);
    }, { passive: true });
    rafId = requestAnimationFrame(syncScroll);

    latestBtn?.addEventListener('click', () => {
        streamEl.scrollTo({ top: streamEl.scrollHeight, behavior: scrollBehavior() });
    });

    if (!rail || !wrapEl || dotBtns.length < 2) return;

    const showPreview = btn => {
        if (!previewEl || !previewMeta || !previewText) return;
        const idx = Number(btn.dataset.jumpIndex) + 1;
        previewMeta.textContent = `Prompt ${idx} · ${btn.dataset.jumpTime || ''}`;
        previewText.textContent = btn.dataset.jumpText || '';
        previewEl.classList.add('is-shown');
        const wrapRect = wrapEl.getBoundingClientRect();
        const btnRect = btn.getBoundingClientRect();
        const prevH = previewEl.offsetHeight || 52;
        const idealTop = (btnRect.top - wrapRect.top) + (btnRect.height - prevH) / 2;
        const clampedTop = Math.max(10, Math.min(wrapRect.height - prevH - 10, idealTop));
        previewEl.style.top = `${Math.round(clampedTop)}px`;
    };
    const hidePreview = () => previewEl?.classList.remove('is-shown');

    for (let i = 0; i < dotBtns.length; i++) {
        const btn = dotBtns[i];
        btn.addEventListener('pointerenter', () => showPreview(btn));
        btn.addEventListener('focus', () => showPreview(btn));
        btn.addEventListener('blur', hidePreview);
        btn.addEventListener('click', () => {
            const target = userEls[i];
            if (!target) return;
            pinnedUntil = performance.now() + 450;
            setActive(i);
            const targetTop = streamEl.scrollTop + (target.getBoundingClientRect().top - streamEl.getBoundingClientRect().top) - 18;
            streamEl.scrollTo({ top: Math.max(0, targetTop), behavior: scrollBehavior() });
            target.classList.remove('is-jump-target');
            void target.offsetWidth;
            target.classList.add('is-jump-target');
            setTimeout(() => target.classList.remove('is-jump-target'), 950);
        });
    }
    rail.addEventListener('pointerleave', hidePreview);
}

function wireInspectorResizer(host, paneId, store) {
    const shell = host.querySelector('.ag-session-shell');
    const inspector = host.querySelector('[data-inspector]');
    const handle = host.querySelector('[data-inspector-resizer]');
    if (!shell || !inspector || !handle) return;

    const doc = host.ownerDocument;
    const win = doc.defaultView;
    const applyWidth = widthPx => {
        for (const el of doc.querySelectorAll('.ag-session-shell')) {
            el.style.setProperty('--ag-inspector-w', `${widthPx}px`);
        }
        for (const resizer of doc.querySelectorAll('[data-inspector-resizer]')) {
            resizer.setAttribute('aria-valuenow', String(widthPx));
        }
    };

    const commitWidth = nextWidth => {
        const clamped = clampInspectorWidth(nextWidth);
        if (clamped === clampInspectorWidth(store.get().ui.inspectorWidth)) return;
        applyWidth(clamped);
        pendingInspectorFocusByPane.set(paneId, '__resizer__');
        store.update(s => { s.ui.inspectorWidth = clamped; });
    };

    handle.addEventListener('dblclick', () => {
        if (clampInspectorWidth(store.get().ui.inspectorWidth) === INSPECTOR_DEFAULT_W) return;
        applyWidth(INSPECTOR_DEFAULT_W);
        store.update(s => { s.ui.inspectorWidth = INSPECTOR_DEFAULT_W; });
    });

    handle.addEventListener('keydown', e => {
        const cur = clampInspectorWidth(store.get().ui.inspectorWidth);
        const step = e.shiftKey ? 40 : 16;
        // Left edge handle: ArrowLeft widens the right-side inspector; ArrowRight narrows it.
        if (e.key === 'ArrowLeft') { e.preventDefault(); commitWidth(cur + step); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); commitWidth(cur - step); }
        else if (e.key === 'Home') { e.preventDefault(); commitWidth(INSPECTOR_MIN_W); }
        else if (e.key === 'End') { e.preventDefault(); commitWidth(INSPECTOR_MAX_W); }
        else if (e.key === 'Enter' || e.key === '0') { e.preventDefault(); commitWidth(INSPECTOR_DEFAULT_W); }
    });

    handle.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.preventDefault();
        const bodyRight = (shell.querySelector('.ag-session-body') ?? inspector.parentElement).getBoundingClientRect().right;
        const startX = e.clientX;
        const initial = clampInspectorWidth(store.get().ui.inspectorWidth);
        let latest = initial;
        let moved = false;

        const onMove = ev => {
            if (!moved) {
                if (Math.abs(ev.clientX - startX) < 2) return;
                moved = true;
                handle.classList.add('is-dragging');
                shell.classList.add('is-resizing-inspector');
            }
            latest = clampInspectorWidth(bodyRight - ev.clientX);
            applyWidth(latest);
        };
        let finished = false;
        const cleanupResize = (commit) => {
            if (finished) return;
            finished = true;
            activeSessionCleanups.delete(cancelResize);
            handle.classList.remove('is-dragging');
            shell.classList.remove('is-resizing-inspector');
            win.removeEventListener('pointermove', onMove);
            win.removeEventListener('pointerup', onUp);
            win.removeEventListener('pointercancel', onCancel);
            if (commit && moved && latest !== initial) {
                store.update(s => { s.ui.inspectorWidth = latest; });
            }
        };
        const onUp = () => cleanupResize(true);
        const onCancel = () => cleanupResize(false);
        const cancelResize = () => cleanupResize(false);

        activeSessionCleanups.add(cancelResize);
        win.addEventListener('pointermove', onMove);
        win.addEventListener('pointerup', onUp);
        win.addEventListener('pointercancel', onCancel);
    });
}

function wireInspectorCardReorder(host, paneId, store) {
    const listEl = host.querySelector('[data-inspector-cards]');
    if (!listEl) return;
    const doc = host.ownerDocument;
    const win = doc.defaultView;

    // Keyboard Shift+Up / Shift+Down reorder with focus restoration.
    for (const btn of listEl.querySelectorAll('[data-insp-collapse]')) {
        btn.addEventListener('keydown', e => {
            if (!e.shiftKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
            const cid = btn.dataset.inspCollapse;
            const dir = e.key === 'ArrowUp' ? -1 : 1;
            const st = store.get();
            const order = [...(st.ui.inspectorCardOrder ?? Object.keys(INSPECTOR_CARDS))];
            const hidden = new Set(st.ui.inspectorHiddenCards ?? []);
            const visible = order.filter(id => INSPECTOR_CARDS[id] && !hidden.has(id));
            const vi = visible.indexOf(cid);
            const nextVi = vi + dir;
            if (vi < 0 || nextVi < 0 || nextVi >= visible.length) return;
            e.preventDefault();
            const swapWith = visible[nextVi];
            const ai = order.indexOf(cid);
            const bi = order.indexOf(swapWith);
            [order[ai], order[bi]] = [order[bi], order[ai]];
            pendingInspectorFocusByPane.set(paneId, cid);
            store.update(s => { s.ui.inspectorCardOrder = order; });
        });
    }

    // Smooth pointer-driven FLIP reorder (no blue insertion lines).
    for (const card of listEl.querySelectorAll('.ag-insp-card')) {
        const head = card.querySelector('.ag-insp-card-head');
        if (!head) continue;

        head.addEventListener('pointerdown', e => {
            if (e.button !== 0) return;
            const startX = e.clientX;
            const startY = e.clientY;
            const cardId = card.dataset.inspCard;
            const initialOrder = [...listEl.querySelectorAll('.ag-insp-card')].map(el => el.dataset.inspCard);
            let dragging = false;
            let clone = null;

            const beginDrag = () => {
                dragging = true;
                const rect = card.getBoundingClientRect();
                clone = card.cloneNode(true);
                clone.classList.add('ag-flip-floating');
                clone.style.left = `${rect.left}px`;
                clone.style.top = `${rect.top}px`;
                clone.style.width = `${rect.width}px`;
                clone.style.height = `${rect.height}px`;
                doc.body.append(clone);
                card.classList.add('ag-flip-placeholder');
                doc.body.classList.add('ag-flip-reordering');
            };

            const onMove = ev => {
                if (!dragging) {
                    if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
                    beginDrag();
                }
                ev.preventDefault();
                const dx = ev.clientX - startX;
                const dy = ev.clientY - startY;
                const lift = isReducedMotion() ? '' : ' scale(1.015)';
                clone.style.transform = `translate3d(${dx}px, ${dy}px, 0)${lift}`;

                // Gentle auto-scroll near list edges.
                const listRect = listEl.getBoundingClientRect();
                if (ev.clientY < listRect.top + 28) listEl.scrollTop -= 8;
                else if (ev.clientY > listRect.bottom - 28) listEl.scrollTop += 8;

                const siblings = [...listEl.querySelectorAll('.ag-insp-card')];
                const curIdx = siblings.indexOf(card);
                const targetIdx = findPointerReorderTarget(siblings, curIdx, ev.clientY);

                if (targetIdx !== curIdx) {
                    flipAnimate(listEl, '.ag-insp-card', () => {
                        if (targetIdx < curIdx) {
                            listEl.insertBefore(card, siblings[targetIdx]);
                        } else {
                            listEl.insertBefore(card, siblings[targetIdx].nextSibling);
                        }
                    }, { exclude: card });
                }
            };

            let finished = false;
            const cleanupOnly = () => {
                if (finished) return;
                finished = true;
                activeSessionCleanups.delete(cleanupOnly);
                win.removeEventListener('pointermove', onMove);
                win.removeEventListener('pointerup', onUp);
                win.removeEventListener('pointercancel', onCancel);
                win.removeEventListener('keydown', onKey);
                clone?.remove();
                card.classList.remove('ag-flip-placeholder');
                doc.body.classList.remove('ag-flip-reordering');
            };

            const finish = cancelled => {
                if (finished) return;
                finished = true;
                activeSessionCleanups.delete(cleanupOnly);
                win.removeEventListener('pointermove', onMove);
                win.removeEventListener('pointerup', onUp);
                win.removeEventListener('pointercancel', onCancel);
                win.removeEventListener('keydown', onKey);
                if (!dragging) return;

                // Swallow the trailing click on the collapse button after a drag.
                const swallowClick = ev => {
                    ev.preventDefault();
                    ev.stopPropagation();
                };
                win.addEventListener('click', swallowClick, { capture: true, once: true });
                win.setTimeout(() => win.removeEventListener('click', swallowClick, { capture: true }), 80);

                clone?.remove();
                card.classList.remove('ag-flip-placeholder');
                doc.body.classList.remove('ag-flip-reordering');

                if (cancelled) {
                    store.update(() => {});
                    return;
                }

                const visibleNext = [...listEl.querySelectorAll('.ag-insp-card')].map(el => el.dataset.inspCard);
                const changed = visibleNext.some((id, idx) => id !== initialOrder[idx]);
                if (!changed) return;

                store.update(s => {
                    const prev = [...(s.ui.inspectorCardOrder ?? Object.keys(INSPECTOR_CARDS))];
                    const hidden = prev.filter(id => !visibleNext.includes(id));
                    s.ui.inspectorCardOrder = [...visibleNext, ...hidden];
                });
                say('Inspector card order updated');
            };

            const onUp = () => finish(false);
            const onCancel = () => finish(true);
            const onKey = ev => {
                if (ev.key === 'Escape' && dragging) {
                    ev.preventDefault();
                    finish(true);
                }
            };

            activeSessionCleanups.add(cleanupOnly);
            win.addEventListener('pointermove', onMove, { passive: false });
            win.addEventListener('pointerup', onUp);
            win.addEventListener('pointercancel', onCancel);
            win.addEventListener('keydown', onKey);
        });
    }
}

function wireSessionViewEvents(host, session, store, actions, ctx) {
    const {
        paneId, idAccountPop, idTitlePop, idInspCustomize, idModelPop, idModeMenu,
        onInteract, onClosePane, onToggleMaximize, onDockBack, signal,
    } = ctx;

    const accountPop = host.querySelector(`#${CSS.escape(idAccountPop)}`);
    const titlePop = host.querySelector(`#${CSS.escape(idTitlePop)}`);
    const inspCustPop = host.querySelector(`#${CSS.escape(idInspCustomize)}`);
    const modelPop = host.querySelector(`#${CSS.escape(idModelPop)}`);
    const findBar = host.querySelector('[data-find-bar]');
    const findInput = host.querySelector('[data-find-input]');

    wireJumpRailAndScroll(host, paneId, session.id, signal);
    wireInspectorResizer(host, paneId, store);
    wireInspectorCardReorder(host, paneId, store);

    // Inline click-to-rename on session title (temporarily hides other header controls while the input sizes to its text up to the header width).
    const beginInlineRename = () => {
        const wrap = host.querySelector(`[data-title-wrap="${CSS.escape(paneId)}"]`);
        if (!wrap || wrap.querySelector('.ag-pane-title-input')) return;
        const paneBar = wrap.closest('.ag-pane-bar');
        const paneStart = wrap.closest('.ag-pane-start');
        wrap.classList.add('is-renaming');
        paneStart?.classList.add('is-renaming');
        paneBar?.classList.add('is-renaming');

        const input = host.ownerDocument.createElement('input');
        input.type = 'text';
        input.className = 'ag-pane-title-input';
        input.value = session.title;
        input.setAttribute('aria-label', 'Rename session');
        wrap.innerHTML = '';
        wrap.append(input);
        input.focus();
        input.setSelectionRange(0, input.value.length, 'backward');
        input.scrollLeft = 0;
        requestAnimationFrame(() => {
            if (input.isConnected) input.scrollLeft = 0;
        });

        let finished = false;
        const finish = (save, restoreFocus = false) => {
            if (finished) return;
            finished = true;
            wrap.classList.remove('is-renaming');
            paneStart?.classList.remove('is-renaming');
            paneBar?.classList.remove('is-renaming');
            const next = input.value.trim();
            if (save && next && next !== session.title) {
                actions.renameSession(session.id, next);
            } else {
                store.update(() => {});
            }
            if (restoreFocus) {
                const doc = host.ownerDocument;
                requestAnimationFrame(() => {
                    doc.querySelector(`[data-pane-title-btn="${CSS.escape(paneId)}"]`)?.focus({ preventScroll: true });
                });
            }
        };
        input.addEventListener('keydown', e => {
            if (e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') { e.preventDefault(); finish(true, true); }
            else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false, true); }
        });
        input.addEventListener('blur', () => finish(true, false));
    };

    host.querySelector(`[data-pane-title-btn="${CSS.escape(paneId)}"]`)?.addEventListener('click', e => {
        e.stopPropagation();
        beginInlineRename();
    });

    const closeFind = () => {
        const st = getFindState(paneId);
        st.open = false;
        st.autoExpandedQuery = '';
        st.scrollPending = false;
        if (findBar) {
            findBar.classList.add('is-hidden');
            findBar.inert = true;
        }
        host.querySelector('[data-act="find-in-session"]')?.classList.remove('ag-icon-lit');
        clearPaneFindHighlights(paneId, host.ownerDocument);
        const target = st.returnFocusEl;
        const sel = st.returnFocusSelector;
        st.returnFocusEl = null;
        st.returnFocusSelector = null;
        if (target && target.isConnected && (!findBar || !findBar.contains(target))) {
            target.focus({ preventScroll: true });
        } else if (sel) {
            host.querySelector(sel)?.focus({ preventScroll: true });
        } else {
            host.querySelector('[data-act="find-in-session"]')?.focus({ preventScroll: true });
        }
    };

    const expandHiddenFindMatches = () => {
        const st = getFindState(paneId);
        const needle = (st.query ?? '').trim().toLowerCase();
        if (!needle) return;
        const curState = store.get();
        const curSess = curState.sessions.find(x => x.id === session.id);
        if (!curSess) return;
        const hidden = scanHiddenFindMatches(curSess, normalizeTranscript(curState), needle);
        if (!hidden.count) return;
        st.autoExpandedQuery = needle;
        st.scrollPending = true;
        for (const gid of hidden.groupIds) groupFoldOverrides.set(gid, true);
        for (const iid of hidden.itemIds) itemFoldOverrides.set(iid, true);
        for (const did of hidden.diffIds) diffFoldOverrides.set(did, true);
        store.update(() => {});
    };

    const stepFind = delta => {
        const st = getFindState(paneId);
        st.activeIndex += delta;
        applyFindHighlights(host, paneId, { scrollToCurrent: true });
    };

    findInput?.addEventListener('input', () => {
        const st = getFindState(paneId);
        st.query = findInput.value;
        st.activeIndex = 0;
        st.autoExpandedQuery = '';
        applyFindHighlights(host, paneId, { scrollToCurrent: true, allowAutoExpand: true });
    });
    findInput?.addEventListener('keydown', e => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter') {
            e.preventDefault();
            stepFind(e.shiftKey ? -1 : 1);
        } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closeFind();
        }
    });
    host.querySelector('[data-find-expand]')?.addEventListener('click', expandHiddenFindMatches);
    host.querySelector('[data-find-prev]')?.addEventListener('click', () => stepFind(-1));
    host.querySelector('[data-find-next]')?.addEventListener('click', () => stepFind(1));
    host.querySelector('[data-find-close]')?.addEventListener('click', closeFind);

    const sessionShellEl = host.querySelector('.ag-session-shell');
    sessionShellEl?.addEventListener('pointerdown', () => {
        onInteract?.();
    });
    sessionShellEl?.addEventListener('focusin', () => {
        onInteract?.();
    });

    const closeAllPops = () => {
        if (accountPop) close(accountPop, 'pick');
        if (titlePop) close(titlePop, 'pick');
        if (inspCustPop) close(inspCustPop, 'pick');
        if (modelPop) close(modelPop, 'pick');
    };

    const maybeRunSwitchAtNextStop = () => {
        const stNow = store.get();
        const cur = stNow.sessions.find(x => x.id === session.id);
        if (!cur?.switchAtNextStop) return false;
        if (!['idle', 'waiting', 'stopped-limit'].includes(cur.state)) return false;
        if ((cur.backgroundTasks?.length ?? 0) > 0 || (cur.queuedMessages?.length ?? 0) > 0) return false;
        const targetAcc = stNow.accounts.find(a => a.id === cur.switchAtNextStop.toAccountId);
        if (targetAcc && targetAcc.state !== 'refused' && targetAcc.state !== 'signed-out') {
            actions.switchSession(cur.id, targetAcc.id, cur.state === 'stopped-limit', { reason: 'Switched at next stop' });
            return true;
        }
        store.update(s => {
            const t = s.sessions.find(x => x.id === session.id);
            if (t) t.switchAtNextStop = null;
        });
        say(`Queued switch to ${targetAcc?.name ?? 'account'} dropped — account is unavailable`);
        return false;
    };

    const doInterrupt = () => {
        closeAllPops();
        let returnedCount = 0;
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target) return;
            for (const it of target.items) {
                if (it.streaming) it.streaming = false;
                if (it.kind === 'tool' && it.status === 'running') {
                    it.status = 'interrupted';
                    it.duration = 'interrupted';
                }
            }
            if (target.queuedMessages?.length) {
                returnedCount = target.queuedMessages.length;
                returnQueuedToComposer(target.id, target.queuedMessages);
                target.queuedMessages = [];
            }
            recomputeWaitingState(target, 'idle');
            const lastItem = target.items[target.items.length - 1];
            if (lastItem?.kind !== 'interrupted') {
                target.items.push({
                    id: `int-${Date.now()}`,
                    kind: 'interrupted',
                    time: Date.now(),
                    text: 'Turn interrupted by owner',
                });
            }
            target.updatedAt = Date.now();
        });
        const switched = maybeRunSwitchAtNextStop();
        if (!switched) {
            say(returnedCount > 0
                ? `Turn interrupted; queued ${returnedCount === 1 ? 'message' : 'messages'} returned to box`
                : 'Turn interrupted');
        }
    };

    const doOpenCli = () => {
        const cur = store.get().sessions.find(x => x.id === session.id) ?? session;
        if (cur.state === 'working' || (cur.backgroundTasks?.length ?? 0) > 0) {
            say('Stop active work before handing over to the real CLI');
            return;
        }
        if (['in-terminal', 'stopped-restart'].includes(cur.state) || (cur.state === 'ended' && !cur.failedResume)) {
            return;
        }
        closeAllPops();
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target) return;
            target.state = 'in-terminal';
            target.terminalStillRunning = true;
            target.failedResume = null;
            target.countdownId = null;
            target.continueAtReset = null;
            target.switchAtNextStop = null;
            target.limitReason = null;
            target.waitingKind = null;
            target.remindAtReset = false;
            if (target.queuedMessages?.length) {
                returnQueuedToComposer(target.id, target.queuedMessages);
                target.queuedMessages = [];
            }
            pruneEmptyCountdowns(s);
        });
        say('Handed session over to your default terminal');
    };

    const completeResumeHere = () => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target) return;
            target.state = 'idle';
            target.terminalStillRunning = false;
            target.restartNote = null;
            target.exitReason = null;
        });
        say('Session resumed inside Agora');
    };

    const doResumeHere = () => {
        closeAllPops();
        if (session.state === 'in-terminal' && session.terminalStillRunning) {
            openTerminalResumeWarning(host.ownerDocument, completeResumeHere);
            return;
        }
        completeResumeHere();
    };

    host.addEventListener('click', e => {
        const copyBtn = e.target.closest('[data-copy-text]');
        if (copyBtn) {
            e.stopPropagation();
            const text = copyBtn.dataset.copyText;
            copyText(text, 'Copied');
            flashCopyButton(copyBtn);
            return;
        }

        const wrapBtn = e.target.closest('[data-code-wrap]');
        if (wrapBtn) {
            const block = wrapBtn.closest('[data-code-block]');
            const on = Boolean(block?.classList.toggle('is-wrapped'));
            wrapBtn.classList.toggle('is-active', on);
            wrapBtn.setAttribute('aria-pressed', String(on));
            return;
        }

        const diffWrapBtn = e.target.closest('[data-diff-inline-wrap]');
        if (diffWrapBtn) {
            const card = diffWrapBtn.closest('.ag-diff-card');
            const on = Boolean(card?.classList.toggle('is-wrapped'));
            diffWrapBtn.classList.toggle('is-active', on);
            diffWrapBtn.setAttribute('aria-pressed', String(on));
            return;
        }

        const toolWrapBtn = e.target.closest('[data-tool-wrap]');
        if (toolWrapBtn) {
            const block = toolWrapBtn.closest('[data-tool-io]');
            const on = Boolean(block?.classList.toggle('is-wrapped'));
            toolWrapBtn.classList.toggle('is-active', on);
            toolWrapBtn.setAttribute('aria-pressed', String(on));
            return;
        }

        const toolExpandBtn = e.target.closest('[data-tool-expand]');
        if (toolExpandBtn) {
            const block = toolExpandBtn.closest('[data-tool-io]');
            const pre = block?.querySelector('.ag-code-scroll');
            const on = Boolean(pre?.classList.toggle('is-expanded'));
            toolExpandBtn.classList.toggle('is-active', on);
            toolExpandBtn.setAttribute('aria-pressed', String(on));
            toolExpandBtn.textContent = on ? 'Collapse' : 'Expand';
            return;
        }

        const jumpToStreamCard = (selector, targetItemId, onExpand) => {
            const getLiveHost = () => (
                host.isConnected
                    ? host
                    : (host.ownerDocument.querySelector(`[data-pane-root="${CSS.escape(paneId)}"]`) ?? host)
            );
            const flash = (live, el) => {
                const streamEl = live.querySelector('[data-stream]');
                for (const other of live.querySelectorAll('.is-jump-target')) {
                    other.classList.remove('is-jump-target');
                }
                if (streamEl) {
                    const targetTop = streamEl.scrollTop + (el.getBoundingClientRect().top - streamEl.getBoundingClientRect().top) - 20;
                    streamEl.scrollTo({ top: Math.max(0, targetTop), behavior: scrollBehavior() });
                } else {
                    el.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
                }
                void el.offsetWidth;
                el.classList.add('is-jump-target');
                setTimeout(() => el.classList.remove('is-jump-target'), 950);
            };
            const liveNow = getLiveHost();
            const card = liveNow.querySelector(selector);
            if (card) {
                flash(liveNow, card);
                return;
            }
            onExpand?.();
            let expandedTargetGroup = false;
            if (targetItemId) {
                for (const grp of liveNow.querySelectorAll('.ag-work-group[data-group-items]')) {
                    const ids = (grp.dataset.groupItems || '').split(',');
                    if (ids.includes(targetItemId) && grp.dataset.groupId) {
                        groupFoldOverrides.set(grp.dataset.groupId, true);
                        expandedTargetGroup = true;
                        break;
                    }
                }
            }
            if (!expandedTargetGroup) {
                for (const el of liveNow.querySelectorAll('[data-toggle-group]')) {
                    groupFoldOverrides.set(el.dataset.toggleGroup, true);
                }
            }
            store.update(() => {});
            requestAnimationFrame(() => {
                const liveAfter = getLiveHost();
                const retry = liveAfter.querySelector(selector);
                if (retry) flash(liveAfter, retry);
            });
        };

        const reviewFileBtn = e.target.closest('[data-review-file]');
        if (reviewFileBtn) {
            const file = reviewFileBtn.dataset.reviewFile;
            const curSess = store.get().sessions.find(x => x.id === session.id) ?? session;
            openDiffReviewDialog(host.ownerDocument, curSess, file, diffId => {
                if (!diffId) return;
                jumpToStreamCard(`[data-diff-card="${CSS.escape(diffId)}"]`, diffId, () => diffFoldOverrides.set(diffId, true));
            });
            return;
        }

        const jumpDiffBtn = e.target.closest('[data-jump-diff]');
        if (jumpDiffBtn) {
            const diffId = jumpDiffBtn.dataset.jumpDiff;
            if (diffId) {
                jumpToStreamCard(`[data-diff-card="${CSS.escape(diffId)}"]`, diffId, () => diffFoldOverrides.set(diffId, true));
            }
            return;
        }

        const jumpSubBtn = e.target.closest('[data-jump-subagent]');
        if (jumpSubBtn) {
            const subId = jumpSubBtn.dataset.jumpSubagent;
            const pop = jumpSubBtn.closest('hk-popover');
            if (pop) close(pop, 'pick');
            if (subId) {
                const sel = `[data-subagent-card="${CSS.escape(subId)}"]`;
                const existing = host.querySelector(sel);
                const alreadyOpen = existing?.classList.contains('open') ?? false;
                itemFoldOverrides.set(subId, true);
                if (existing && !alreadyOpen) {
                    store.update(() => {});
                    requestAnimationFrame(() => jumpToStreamCard(sel, subId));
                } else {
                    jumpToStreamCard(sel, subId, () => itemFoldOverrides.set(subId, true));
                }
            }
            return;
        }

        const moveSecBtn = e.target.closest('[data-move-section]');
        if (moveSecBtn) {
            const secId = moveSecBtn.dataset.moveSection || null;
            actions.moveSessionToSection(session.id, secId);
            return;
        }

        const inspCollapseBtn = e.target.closest('[data-insp-collapse]');
        if (inspCollapseBtn) {
            const cid = inspCollapseBtn.dataset.inspCollapse;
            store.update(s => {
                const set = new Set(s.ui.inspectorCollapsedCards ?? []);
                if (set.has(cid)) set.delete(cid);
                else set.add(cid);
                s.ui.inspectorCollapsedCards = [...set];
            });
            return;
        }

        const rmDirBtn = e.target.closest('[data-remove-dir]');
        if (rmDirBtn) {
            const idx = Number(rmDirBtn.dataset.removeDir);
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                if (target?.attachedFolders) target.attachedFolders.splice(idx, 1);
            });
            say('Detached folder from session');
            return;
        }

        const actBtn = e.target.closest('[data-act]');
        if (actBtn) {
            const act = actBtn.dataset.act;
            if (act === 'find-in-session') {
                const st = getFindState(paneId);
                if (st.open) closeFind();
                else openSessionFind(host, paneId);
                return;
            }
            if (act === 'toggle-inspector') {
                actions.toggleInspector(paneId, host.ownerDocument);
                return;
            }
            if (act === 'open-context') {
                closeAllPops();
                openContextDialog(host.ownerDocument, session, store);
                return;
            }
            if (act === 'rename-session') {
                closeAllPops();
                beginInlineRename();
                return;
            }
            if (act === 'toggle-pin') {
                closeAllPops();
                actions.togglePinSession(session.id);
                return;
            }
            if (act === 'toggle-unread') {
                closeAllPops();
                actions.toggleUnreadSession(session.id);
                return;
            }
            if (act === 'new-section-for-session') {
                closeAllPops();
                actions.promptNewSection(session.id);
                return;
            }
            if (act === 'fork-session') {
                closeAllPops();
                actions.forkSession(session.id);
                return;
            }
            if (act === 'copy-folder') {
                closeAllPops();
                copyText(session.folder, 'Copied folder path');
                return;
            }
            if (act === 'add-attached-dir') {
                const samples = ['workspaces/house-style', 'workspaces/northstar/packages/shared', 'workspaces/northstar/docs'];
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (!target) return;
                    if (!Array.isArray(target.attachedFolders)) target.attachedFolders = [];
                    const pick = samples.find(p => p !== target.folder && !target.attachedFolders.includes(p))
                        ?? `workspaces/extra-dir-${target.attachedFolders.length + 1}`;
                    target.attachedFolders.push(pick);
                });
                say('Attached additional folder (--add-dir)');
                return;
            }
            if (act === 'reset-inspector-cards') {
                closeAllPops();
                store.update(s => {
                    s.ui.inspectorCardOrder = Object.keys(INSPECTOR_CARDS);
                    s.ui.inspectorHiddenCards = [];
                    s.ui.inspectorCollapsedCards = [];
                });
                say('Reset inspector cards');
                return;
            }
            if (act === 'end-session') {
                closeAllPops();
                confirmEndSession(host.ownerDocument, session, () => actions.endSession(session.id));
                return;
            }
            if (act === 'close-pane') { onClosePane?.(); return; }
            if (act === 'maximize') { onToggleMaximize?.(); return; }
            if (act === 'pop-out') { closeAllPops(); actions.popOutSession(session.id); return; }
            if (act === 'dock-back') { onDockBack?.(); return; }
            if (act === 'interrupt') { doInterrupt(); return; }
            if (act === 'switch-account') { closeAllPops(); actions.openSwitchDialogStub(session); return; }
            if (act === 'open-cli') { doOpenCli(); return; }
            if (act === 'refresh-limits') { actions.refreshLimits(); return; }
            if (act === 'resume-here' || act === 'resume-ended') { doResumeHere(); return; }
            if (act === 'attach-image') {
                const list = attachmentsOf(session.id);
                const label = `screenshot-${list.length + 1}.png`;
                list.push({ kind: 'image', label, thumb: makeProtoImageThumb(label) });
                store.update(() => {});
                say('Attached screenshot preview');
                return;
            }
            if (act === 'send-message') { sendComposer(); return; }
            if (act === 'send-now') {
                const queueId = actBtn.dataset.queueId;
                let sent = false;
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (!target?.queuedMessages?.length) return;
                    const qi = queueId ? target.queuedMessages.findIndex(q => q.id === queueId) : 0;
                    if (qi < 0) return;
                    const [picked] = target.queuedMessages.splice(qi, 1);
                    const targetCli = s.clis[target.cli];
                    for (const it of target.items) {
                        if (it.streaming) it.streaming = false;
                        if (it.kind === 'tool' && it.status === 'running') {
                            it.status = 'interrupted';
                            it.duration = 'interrupted';
                        }
                    }
                    const nowTs = Date.now();
                    target.items.push({
                        id: `u-${nowTs}`,
                        kind: 'user',
                        time: nowTs,
                        text: picked.text || '(image attached)',
                        files: picked.files?.length ? [...picked.files] : undefined,
                        images: picked.images?.length ? [...picked.images] : undefined,
                        rewindable: Boolean(targetCli?.supportsRewind),
                    });
                    target.state = 'working';
                    target.activeStepStartedAt = nowTs;
                    target.activeStepLabel = 'Thinking';
                    target.updatedAt = nowTs;
                    sent = true;
                });
                if (sent) say('Interrupted current turn and sent queued message');
                return;
            }
            if (act === 'take-back') {
                const queueId = actBtn.dataset.queueId;
                let took = false;
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (!target?.queuedMessages?.length) return;
                    const qi = queueId ? target.queuedMessages.findIndex(q => q.id === queueId) : 0;
                    if (qi < 0) return;
                    const [picked] = target.queuedMessages.splice(qi, 1);
                    returnDraftToComposer(session.id, picked.text ?? '', picked.files ?? [], picked.images ?? []);
                    took = true;
                });
                if (took) {
                    const doc = host.ownerDocument;
                    requestAnimationFrame(() => {
                        const ta = doc.querySelector(`[data-pane-root="${CSS.escape(paneId)}"] [data-composer-input]`);
                        if (ta && !ta.disabled) {
                            ta.focus();
                            ta.setSelectionRange(ta.value.length, ta.value.length);
                        }
                    });
                    maybeRunSwitchAtNextStop();
                }
                return;
            }
            if (act === 'remove-queued') {
                const queueId = actBtn.dataset.queueId;
                let removed = false;
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (!target?.queuedMessages?.length) return;
                    const qi = queueId ? target.queuedMessages.findIndex(q => q.id === queueId) : 0;
                    if (qi < 0) return;
                    target.queuedMessages.splice(qi, 1);
                    removed = true;
                });
                if (removed) {
                    say('Removed queued message');
                    maybeRunSwitchAtNextStop();
                }
                return;
            }
        }

        const noticeBtn = e.target.closest('[data-action]');
        if (noticeBtn) {
            const act = noticeBtn.dataset.action;
            const state = store.get();
            const firstReady = orderAccountsForSwitch(state, session.cli, session.accountId, { allowCredits: true }).eligible[0] ?? null;
            const firstNonCredit = orderAccountsForSwitch(state, session.cli, session.accountId, { allowCredits: false }).eligible[0] ?? null;
            const explicitTargetId = noticeBtn.dataset.targetAccount || null;
            if (act === 'switch-and-continue') {
                const targetId = explicitTargetId ?? firstReady?.id;
                if (targetId) actions.switchSession(session.id, targetId, true);
            } else if (act === 'switch-only' && firstReady) actions.switchSession(session.id, firstReady.id, false);
            else if (act === 'switch-off-credits' && firstNonCredit) actions.switchSession(session.id, firstNonCredit.id, false);
            else if (act === 'switch-all' && firstReady) actions.switchAll(session.accountId, firstReady.id);
            else if (act === 'cancel-countdown') {
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (target) target.countdownId = null;
                    pruneEmptyCountdowns(s);
                });
                say('Automatic switch cancelled for this session');
            } else if (act === 'queue-continue-reset') {
                const earliest = state.accounts.filter(a => a.cli === session.cli && a.refusedUntil).sort((a, b) => a.refusedUntil - b.refusedUntil)[0];
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (target) target.continueAtReset = { accountId: earliest?.id ?? target.accountId, resetsAt: earliest?.refusedUntil ?? (Date.now() + 90 * 60_000), automatic: false };
                });
                say('Queued Continue at reset');
            } else if (act === 'cancel-reset-continue') {
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (target) target.continueAtReset = null;
                });
                say('Cancelled Continue at reset');
            } else if (act === 'remind-reset') {
                let on = false;
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (target) {
                        target.remindAtReset = !target.remindAtReset;
                        on = target.remindAtReset;
                    }
                });
                say(on ? 'Reminder set for when the earliest account resets' : 'Reset reminder cancelled');
            } else if (act === 'cancel-next-stop') {
                store.update(s => {
                    const target = s.sessions.find(x => x.id === session.id);
                    if (target) target.switchAtNextStop = null;
                });
                say('Cancelled queued switch');
            } else if (act === 'resume-here' || act === 'resume-restarted' || act === 'resume-ended') {
                doResumeHere();
            } else if (act === 'open-cli') {
                doOpenCli();
            } else if (act === 'switch-back' && session.failedResume) {
                actions.switchSession(session.id, session.failedResume.fromAccountId, false);
            } else if (act === 'start-fresh') {
                actions.openNewSessionStub();
            } else if (act === 'sign-in-again') {
                store.update(s => {
                    const acc = s.accounts.find(a => a.id === session.accountId);
                    if (acc) acc.state = 'ready';
                    const loginCheck = s.healthChecks.find(h => h.id === 'h-logins');
                    if (loginCheck && !s.accounts.some(a => a.state === 'signed-out')) {
                        loginCheck.status = 'ok';
                        loginCheck.detail = `All ${s.accounts.length} accounts signed in`;
                    }
                    for (const sess of s.sessions) {
                        if (sess.accountId === session.accountId && sess.signedOutError) {
                            sess.signedOutError = null;
                            sess.state = 'idle';
                        }
                    }
                });
                say('CLI sign-in finished; affected sessions are ready again');
            }
            return;
        }

        const toggleGroupBtn = e.target.closest('[data-toggle-group]');
        if (toggleGroupBtn) {
            const id = toggleGroupBtn.dataset.toggleGroup;
            const curOpen = toggleGroupBtn.getAttribute('aria-expanded') === 'true';
            groupFoldOverrides.set(id, !curOpen);
            store.update(() => {});
            return;
        }

        const toggleBtn = e.target.closest('[data-toggle-item]');
        if (toggleBtn) {
            const id = toggleBtn.dataset.toggleItem;
            const curOpen = toggleBtn.getAttribute('aria-expanded') === 'true';
            itemFoldOverrides.set(id, !curOpen);
            store.update(() => {});
            return;
        }

        const diffBtn = e.target.closest('[data-toggle-diff]');
        if (diffBtn) {
            const id = diffBtn.dataset.toggleDiff;
            const curOpen = diffBtn.getAttribute('aria-expanded') === 'true';
            diffFoldOverrides.set(id, !curOpen);
            store.update(() => {});
            return;
        }

        const permBtn = e.target.closest('[data-perm-id]');
        if (permBtn) {
            if (permBtn.disabled) return;
            const id = permBtn.dataset.permId;
            const act = permBtn.dataset.permAct;
            let applied = false;
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                if (!target || !canSendSession(target)) return;
                const item = target.items.find(x => x.id === id);
                if (!item || item.resolved) return;
                item.resolved = act;
                recomputeWaitingState(target, act === 'denied' ? 'idle' : 'working', 'Running approved command');
                target.updatedAt = Date.now();
                applied = true;
            });
            if (applied) {
                say(`Permission ${act}`);
                maybeRunSwitchAtNextStop();
            }
            return;
        }

        const qBtn = e.target.closest('[data-question-id]');
        if (qBtn) {
            if (qBtn.disabled) return;
            const id = qBtn.dataset.questionId;
            const label = qBtn.dataset.answerLabel;
            let applied = false;
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                if (!target || !canSendSession(target)) return;
                const item = target.items.find(x => x.id === id);
                if (!item || item.answered) return;
                item.answered = label;
                recomputeWaitingState(target, 'working', 'Applying your answer');
                target.updatedAt = Date.now();
                applied = true;
            });
            if (applied) say(`Sent answer: ${label}`);
            return;
        }

        const qMultiBtn = e.target.closest('[data-question-multi]');
        if (qMultiBtn) {
            if (qMultiBtn.disabled) return;
            const id = qMultiBtn.dataset.questionMulti;
            const label = qMultiBtn.dataset.answerLabel;
            const qKey = `${session.id}:${id}`;
            let set = questionMultiDrafts.get(qKey);
            if (!set) {
                set = new Set();
                questionMultiDrafts.set(qKey, set);
            }
            if (set.has(label)) set.delete(label);
            else set.add(label);
            const picked = set.has(label);
            qMultiBtn.classList.toggle('is-selected', picked);
            qMultiBtn.setAttribute('aria-pressed', String(picked));
            const submitBtn = host.querySelector(`[data-question-multi-submit="${CSS.escape(id)}"]`);
            const ownVal = (questionDrafts.get(qKey) ?? '').trim();
            if (submitBtn) submitBtn.disabled = !canSendSession(session) || (set.size === 0 && !ownVal);
            return;
        }

        const qMultiSubmit = e.target.closest('[data-question-multi-submit]');
        if (qMultiSubmit) {
            if (qMultiSubmit.disabled) return;
            const id = qMultiSubmit.dataset.questionMultiSubmit;
            const qKey = `${session.id}:${id}`;
            const chosen = [...(questionMultiDrafts.get(qKey) ?? [])];
            const ownVal = (host.querySelector(`[data-own-input="${CSS.escape(id)}"]`)?.value ?? questionDrafts.get(qKey) ?? '').trim();
            if (ownVal) chosen.push(ownVal);
            if (!chosen.length) return;
            const combined = chosen.join(', ');
            let applied = false;
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                if (!target || !canSendSession(target)) return;
                const item = target.items.find(x => x.id === id);
                if (!item || item.answered) return;
                item.answered = combined;
                recomputeWaitingState(target, 'working', 'Applying your answer');
                target.updatedAt = Date.now();
                applied = true;
            });
            if (applied) {
                questionDrafts.delete(qKey);
                questionMultiDrafts.delete(qKey);
                say(`Sent answer: ${combined}`);
            }
            return;
        }

        const qOwnBtn = e.target.closest('[data-question-own]');
        if (qOwnBtn) {
            if (qOwnBtn.disabled) return;
            const id = qOwnBtn.dataset.questionOwn;
            const qKey = `${session.id}:${id}`;
            const input = host.querySelector(`[data-own-input="${CSS.escape(id)}"]`);
            const text = input?.value.trim();
            if (!text) return;
            let applied = false;
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                if (!target || !canSendSession(target)) return;
                const item = target.items.find(x => x.id === id);
                if (!item || item.answered) return;
                item.answered = text;
                recomputeWaitingState(target, 'working', 'Applying your answer');
                target.updatedAt = Date.now();
                applied = true;
            });
            if (applied) {
                questionDrafts.delete(qKey);
                say('Sent custom answer');
            }
            return;
        }

        const bgBtn = e.target.closest('[data-stop-bg], [data-stop-subagent]');
        if (bgBtn) {
            e.stopPropagation();
            const bgId = bgBtn.dataset.stopBg || '';
            const subId = bgBtn.dataset.stopSubagent || '';
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                if (!target) return;
                const task = bgId ? target.backgroundTasks.find(t => t.id === bgId) : null;
                if (bgId) {
                    target.backgroundTasks = target.backgroundTasks.filter(t => t.id !== bgId);
                }
                const linkedSubId = subId || task?.itemId;
                const subItem = target.items.find(
                    x => x.kind === 'subagent' && ((linkedSubId && x.id === linkedSubId) || (bgId && x.bgId === bgId))
                );
                if (subItem && subItem.status === 'running') {
                    subItem.status = 'stopped';
                    subItem.duration = fmtElapsed(Date.now() - (subItem.startedAt ?? subItem.time ?? Date.now()));
                }
                const label = task?.label ?? (subItem ? `Subagent · ${subItem.role}` : 'background task');
                target.items.push({
                    id: `bg-ev-${Date.now()}`,
                    kind: 'bg-event',
                    time: Date.now(),
                    text: `Stopped background task: ${label}`,
                });
                target.updatedAt = Date.now();
            });
            say('Stopped background task');
            maybeRunSwitchAtNextStop();
            return;
        }

        const rewindBtn = e.target.closest('[data-rewind-to]');
        if (rewindBtn) {
            const msgId = rewindBtn.dataset.rewindTo;
            openRewindDialog(host.ownerDocument, session, msgId, store);
            return;
        }

        const rmAttach = e.target.closest('[data-remove-attach]');
        if (rmAttach) {
            attachmentsOf(session.id).splice(Number(rmAttach.dataset.removeAttach), 1);
            store.update(() => {});
            return;
        }

        const pickCmd = e.target.closest('[data-pick-command]');
        if (pickCmd) {
            applySuggestRow(pickCmd, { send: false });
            return;
        }

        const pickFile = e.target.closest('[data-pick-file]');
        if (pickFile) {
            applySuggestRow(pickFile, { send: false });
        }
    }, { signal });

    // Question "Own answer" draft persistence, live Send enable/disable, and Enter-to-submit.
    for (const ownInput of host.querySelectorAll('[data-own-input]')) {
        const qId = ownInput.dataset.ownInput;
        const qKey = `${session.id}:${qId}`;
        ownInput.addEventListener('input', () => {
            const val = ownInput.value;
            questionDrafts.set(qKey, val);
            const curSess = store.get().sessions.find(x => x.id === session.id) ?? session;
            const allowSend = canSendSession(curSess);
            const ownBtn = host.querySelector(`[data-question-own="${CSS.escape(qId)}"]`);
            if (ownBtn) ownBtn.disabled = !allowSend || !val.trim();
            const multiBtn = host.querySelector(`[data-question-multi-submit="${CSS.escape(qId)}"]`);
            if (multiBtn) {
                const pickedCount = questionMultiDrafts.get(qKey)?.size ?? 0;
                multiBtn.disabled = !allowSend || (pickedCount === 0 && !val.trim());
            }
        });
        ownInput.addEventListener('keydown', e => {
            if (e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') {
                e.preventDefault();
                const ownBtn = host.querySelector(`[data-question-own="${CSS.escape(qId)}"]`);
                const multiBtn = host.querySelector(`[data-question-multi-submit="${CSS.escape(qId)}"]`);
                if (ownBtn && !ownBtn.disabled) ownBtn.click();
                else if (multiBtn && !multiBtn.disabled) multiBtn.click();
            }
        });
    }

    // Inspector card visibility checkboxes.
    for (const cb of host.querySelectorAll('[data-insp-visible]')) {
        cb.addEventListener('change', () => {
            const cid = cb.dataset.inspVisible;
            const show = cb.checked;
            store.update(s => {
                const hidden = new Set(s.ui.inspectorHiddenCards ?? []);
                if (show) hidden.delete(cid);
                else hidden.add(cid);
                s.ui.inspectorHiddenCards = [...hidden];
            });
        });
    }

    host.querySelector('[data-insp-auto-wide]')?.addEventListener('change', e => {
        const on = e.detail.value;
        store.update(s => {
            s.ui.inspectorAutoOpenWide = on;
            // Clear explicit per-pane overrides so the new default applies cleanly.
            s.ui.inspectorOpenByPane = {};
        });
        say(on ? 'Inspector will auto-open on wide panes' : 'Inspector closed by default');
    });

    host.querySelector('[data-auto-switch]')?.addEventListener('change', e => {
        const allow = e.detail.value;
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target) return;
            target.exemptFromAutomations = !allow;
            if (target.exemptFromAutomations) {
                target.countdownId = null;
                if (target.continueAtReset?.automatic) target.continueAtReset = null;
                pruneEmptyCountdowns(s);
            }
        });
        say(allow ? 'Automations allowed for this session' : 'Session exempted from automations');
    });

    for (const btn of host.querySelectorAll('[data-pick-model]')) {
        btn.addEventListener('click', () => {
            const nextModelId = btn.dataset.pickModel;
            let chosenLabel = nextModelId;
            let adjustedEffort = null;
            let didChange = false;
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                if (!target) return;
                const acc = s.accounts.find(a => a.id === target.accountId);
                const modelObj = acc?.offer.models.find(m => m.id === nextModelId);
                if (modelObj?.label) chosenLabel = modelObj.label;
                if (target.model === nextModelId && !target.modelChangedByCli) return;
                didChange = true;
                target.model = nextModelId;
                target.requestedModel = nextModelId;
                target.modelChangedByCli = false;
                const nextEfforts = modelObj && Array.isArray(modelObj.efforts)
                    ? modelObj.efforts
                    : (modelObj ? ['low', 'medium', 'high'] : []);
                const nextEffort = resolveEffortForModel(nextEfforts, target.effort);
                if (nextEffort && nextEffort !== target.effort) {
                    target.effort = nextEffort;
                    adjustedEffort = nextEffort;
                } else if (!nextEffort) {
                    target.effort = null;
                }
            });
            if (didChange) {
                say(adjustedEffort
                    ? `Model set to ${chosenLabel} (effort adjusted to ${effortLabel(adjustedEffort)})`
                    : `Model set to ${chosenLabel}`);
            }
        });
    }

    for (const btn of host.querySelectorAll('[data-pick-effort]')) {
        btn.addEventListener('click', () => {
            const nextEffort = btn.dataset.pickEffort;
            let didChange = false;
            store.update(s => {
                const target = s.sessions.find(x => x.id === session.id);
                if (!target || target.effort === nextEffort) return;
                didChange = true;
                target.effort = nextEffort;
            });
            if (didChange) say(`Effort set to ${effortLabel(nextEffort)}`);
        });
    }

    if (titlePop) {
        const doc = host.ownerDocument;
        const win = doc.defaultView;
        const secWrap = titlePop.querySelector('[data-section-submenu-wrap]');
        const secTrigger = titlePop.querySelector('[data-section-trigger]');
        const secFlyout = titlePop.querySelector('[data-section-flyout]');
        let secCloseTimer = 0;

        const clearSecTimer = () => {
            if (secCloseTimer) {
                win.clearTimeout(secCloseTimer);
                secCloseTimer = 0;
            }
        };
        const closeSecFlyout = () => {
            clearSecTimer();
            secWrap?.classList.remove('is-open');
            secTrigger?.setAttribute('aria-expanded', 'false');
        };
        const openSecFlyout = () => {
            clearSecTimer();
            if (!secWrap || !secTrigger || !secFlyout) return;
            secWrap.classList.add('is-open');
            secTrigger.setAttribute('aria-expanded', 'true');
            secFlyout.dataset.side = 'right';
            secFlyout.style.top = '';
            secFlyout.style.transform = '';

            const popRect = titlePop.getBoundingClientRect();
            const flyRect = secFlyout.getBoundingClientRect();
            const vw = doc.documentElement.clientWidth;
            const vh = win.innerHeight;
            const rightRoom = vw - 8 - (popRect.right + 10);
            const leftRoom = popRect.left - 10 - 8;
            if (flyRect.width > rightRoom && leftRoom >= rightRoom) {
                secFlyout.dataset.side = 'left';
            }
            const nextRect = secFlyout.getBoundingClientRect();
            let shiftX = 0;
            if (nextRect.right > vw - 8) shiftX = -Math.ceil(nextRect.right - (vw - 8));
            else if (nextRect.left < 8) shiftX = Math.ceil(8 - nextRect.left);
            if (shiftX) secFlyout.style.transform = `translateX(${shiftX}px)`;
            let shiftY = 0;
            if (nextRect.bottom > vh - 8) shiftY = -Math.ceil(nextRect.bottom - (vh - 8));
            if (nextRect.top + shiftY < 8) shiftY += Math.ceil(8 - (nextRect.top + shiftY));
            if (shiftY) secFlyout.style.top = `${-6 + shiftY}px`;
        };
        const scheduleCloseSecFlyout = () => {
            clearSecTimer();
            secCloseTimer = win.setTimeout(closeSecFlyout, 160);
        };

        if (secWrap && secTrigger && secFlyout) {
            secWrap.addEventListener('pointerenter', openSecFlyout);
            secWrap.addEventListener('pointerleave', scheduleCloseSecFlyout);
            secTrigger.addEventListener('click', e => {
                e.stopPropagation();
                if (secWrap.classList.contains('is-open')) closeSecFlyout();
                else openSecFlyout();
            });
            for (const other of titlePop.querySelectorAll('.ag-pop-menu-item:not([data-section-trigger])')) {
                other.addEventListener('pointerenter', closeSecFlyout);
            }
        }
        titlePop.addEventListener('toggle', e => {
            if (e.newState !== 'open') closeSecFlyout();
        });
        titlePop.addEventListener('leave', closeSecFlyout);
        titlePop.addEventListener('keydown', e => {
            const flyOpen = Boolean(secWrap?.classList.contains('is-open'));
            const inFlyout = Boolean(secFlyout && secFlyout.contains(doc.activeElement));
            if (e.key === 'Escape' && flyOpen) {
                e.preventDefault();
                e.stopPropagation();
                closeSecFlyout();
                secTrigger?.focus({ preventScroll: true });
                return;
            }
            if (e.key === 'ArrowRight' && secTrigger && doc.activeElement === secTrigger) {
                e.preventDefault();
                openSecFlyout();
                (secFlyout?.querySelector('[aria-checked="true"]') ?? secFlyout?.querySelector('[data-move-section]'))?.focus({ preventScroll: true });
                return;
            }
            if (e.key === 'ArrowLeft' && flyOpen) {
                e.preventDefault();
                closeSecFlyout();
                secTrigger?.focus({ preventScroll: true });
                return;
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                const items = inFlyout
                    ? [...secFlyout.querySelectorAll('[role="menuitemradio"], [role="menuitem"]')]
                    : [...titlePop.querySelectorAll('.ag-pop-menu-list > .ag-pop-menu-item:not(:disabled), [data-section-trigger]')];
                if (!items.length) return;
                e.preventDefault();
                const cur = items.indexOf(doc.activeElement);
                const dir = e.key === 'ArrowDown' ? 1 : -1;
                const next = cur < 0 ? (dir > 0 ? 0 : items.length - 1) : (cur + dir + items.length) % items.length;
                items[next]?.focus({ preventScroll: true });
            }
        });
    }

    if (modelPop) {
        const doc = host.ownerDocument;
        const win = doc.defaultView;
        const effortWrap = modelPop.querySelector('[data-effort-submenu-wrap]');
        const effortTrigger = modelPop.querySelector('[data-effort-trigger]');
        const effortFlyout = modelPop.querySelector('[data-effort-flyout]');
        let flyoutCloseTimer = 0;

        const clearFlyoutTimer = () => {
            if (flyoutCloseTimer) {
                win.clearTimeout(flyoutCloseTimer);
                flyoutCloseTimer = 0;
            }
        };

        const closeFlyout = () => {
            clearFlyoutTimer();
            if (!effortWrap || !effortTrigger) return;
            effortWrap.classList.remove('is-open');
            effortTrigger.setAttribute('aria-expanded', 'false');
        };

        const openFlyout = () => {
            clearFlyoutTimer();
            if (!effortWrap || !effortTrigger || !effortFlyout) return;
            effortWrap.classList.add('is-open');
            effortTrigger.setAttribute('aria-expanded', 'true');
            effortFlyout.dataset.side = 'right';
            effortFlyout.style.top = '';
            effortFlyout.style.transform = '';

            const popRect = modelPop.getBoundingClientRect();
            const flyRect = effortFlyout.getBoundingClientRect();
            const vw = doc.documentElement.clientWidth;
            const vh = win.innerHeight;
            const rightRoom = vw - 8 - (popRect.right + 10);
            const leftRoom = popRect.left - 10 - 8;
            if (flyRect.width > rightRoom && leftRoom >= rightRoom) {
                effortFlyout.dataset.side = 'left';
            }
            const nextRect = effortFlyout.getBoundingClientRect();
            let shiftX = 0;
            if (nextRect.right > vw - 8) shiftX = -Math.ceil(nextRect.right - (vw - 8));
            else if (nextRect.left < 8) shiftX = Math.ceil(8 - nextRect.left);
            if (shiftX) effortFlyout.style.transform = `translateX(${shiftX}px)`;

            let shiftY = 0;
            if (nextRect.bottom > vh - 8) shiftY = -Math.ceil(nextRect.bottom - (vh - 8));
            if (nextRect.top + shiftY < 8) shiftY += Math.ceil(8 - (nextRect.top + shiftY));
            if (shiftY) effortFlyout.style.top = `${-6 + shiftY}px`;
        };

        const scheduleCloseFlyout = () => {
            clearFlyoutTimer();
            flyoutCloseTimer = win.setTimeout(closeFlyout, 160);
        };

        if (effortWrap && effortTrigger && effortFlyout) {
            effortWrap.addEventListener('pointerenter', openFlyout);
            effortWrap.addEventListener('pointerleave', scheduleCloseFlyout);
            effortTrigger.addEventListener('click', e => {
                e.stopPropagation();
                if (effortWrap.classList.contains('is-open')) closeFlyout();
                else openFlyout();
            });
            for (const mBtn of modelPop.querySelectorAll('[data-pick-model]')) {
                mBtn.addEventListener('pointerenter', closeFlyout);
            }
        }

        modelPop.addEventListener('toggle', e => {
            if (e.newState !== 'open') closeFlyout();
        });
        modelPop.addEventListener('leave', closeFlyout);

        modelPop.addEventListener('keydown', e => {
            if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[1-9]$/.test(e.key)) {
                const targetBtn = modelPop.querySelector(`[data-model-key="${e.key}"]`);
                if (targetBtn) {
                    e.preventDefault();
                    targetBtn.click();
                    return;
                }
            }

            const flyoutOpen = Boolean(effortWrap?.classList.contains('is-open'));
            const inFlyout = Boolean(effortFlyout && effortFlyout.contains(doc.activeElement));

            if (e.key === 'Escape' && flyoutOpen) {
                e.preventDefault();
                e.stopPropagation();
                closeFlyout();
                effortTrigger?.focus({ preventScroll: true });
                return;
            }
            if (e.key === 'ArrowRight' && effortTrigger && (doc.activeElement === effortTrigger || effortWrap?.contains(doc.activeElement))) {
                e.preventDefault();
                openFlyout();
                const focusTarget = effortFlyout?.querySelector('[aria-checked="true"]') ?? effortFlyout?.querySelector('[data-pick-effort]');
                focusTarget?.focus({ preventScroll: true });
                return;
            }
            if (e.key === 'ArrowLeft' && flyoutOpen) {
                e.preventDefault();
                closeFlyout();
                effortTrigger?.focus({ preventScroll: true });
                return;
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                const items = inFlyout
                    ? [...effortFlyout.querySelectorAll('[data-pick-effort]')]
                    : [...modelPop.querySelectorAll('[data-pick-model], [data-effort-trigger]')];
                if (!items.length) return;
                e.preventDefault();
                const cur = items.indexOf(doc.activeElement);
                const dir = e.key === 'ArrowDown' ? 1 : -1;
                const next = cur < 0
                    ? (dir > 0 ? 0 : items.length - 1)
                    : (cur + dir + items.length) % items.length;
                items[next]?.focus({ preventScroll: true });
            }
        });
    }

    host.querySelector(`#${CSS.escape(idModeMenu)}`)?.addEventListener('change', e => {
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (target) target.permissionMode = e.detail.value;
        });
        say(`Permission mode set to ${permissionModeLabel(e.detail.value)}`);
    });

    const inputEl = host.querySelector('[data-composer-input]');
    const suggestHost = host.querySelector('[data-suggest-host]');
    const sendBtn = host.querySelector('[data-act="send-message"]');
    const syncSendDisabled = () => {
        if (!sendBtn) return;
        const curSess = store.get().sessions.find(x => x.id === session.id) ?? session;
        const val = inputEl ? inputEl.value : (composerDrafts.get(session.id) ?? '');
        const hasAny = Boolean(val.trim() || attachmentsOf(session.id).length);
        sendBtn.disabled = !canSendSession(curSess) || !hasAny;
    };
    const autoGrowComposer = () => {
        if (!inputEl) return;
        inputEl.style.height = 'auto';
        const next = Math.min(160, Math.max(36, inputEl.scrollHeight));
        inputEl.style.height = `${next}px`;
        inputEl.style.overflowY = inputEl.scrollHeight > 160 ? 'auto' : 'hidden';
    };
    autoGrowComposer();
    syncSendDisabled();

    let suggestActiveIdx = 0;

    const syncSuggestActiveDom = () => {
        if (!suggestHost) return;
        const rows = [...suggestHost.querySelectorAll('.ag-suggest-row')];
        if (!rows.length) return;
        suggestActiveIdx = ((suggestActiveIdx % rows.length) + rows.length) % rows.length;
        rows.forEach((r, idx) => {
            const active = idx === suggestActiveIdx;
            r.classList.toggle('is-active', active);
            r.setAttribute('aria-selected', String(active));
            if (active) r.scrollIntoView({ block: 'nearest' });
        });
    };

    const refreshSuggest = () => {
        if (!suggestHost) return;
        suggestActiveIdx = 0;
        const st = store.get();
        const curSess = st.sessions.find(x => x.id === session.id) ?? session;
        const curCli = st.clis[curSess.cli];
        const curAcc = st.accounts.find(a => a.id === curSess.accountId);
        const curVal = inputEl ? inputEl.value : (composerDrafts.get(session.id) ?? '');
        const caretPos = inputEl && typeof inputEl.selectionStart === 'number' ? inputEl.selectionStart : curVal.length;
        suggestHost.innerHTML = buildSuggestHtml(curVal, curSess, curCli, curAcc, suggestActiveIdx, caretPos);
    };

    const applySuggestRow = (row, { send = false } = {}) => {
        if (!row) return false;
        const cmd = row.dataset.pickCommand;
        const file = row.dataset.pickFile;
        const cur = inputEl ? inputEl.value : (composerDrafts.get(session.id) ?? '');
        const caretPos = inputEl && typeof inputEl.selectionStart === 'number' ? inputEl.selectionStart : cur.length;
        const ctx = getSuggestContext(cur, caretPos);

        if (cmd) {
            const takesArgs = row.dataset.takesArgs === 'true';
            const shouldSend = Boolean(send && !takesArgs && !cur.slice(ctx?.end ?? caretPos).trim());
            const insert = shouldSend ? cmd : `${cmd} `;
            const end = ctx?.kind === 'command' ? ctx.end : cur.length;
            const next = insert + cur.slice(end).replace(/^\s*/, '');
            const nextCaret = insert.length;
            composerDrafts.set(session.id, next);
            if (inputEl) {
                inputEl.value = next;
                inputEl.focus();
                try { inputEl.setSelectionRange(nextCaret, nextCaret); } catch { /* ignore */ }
                autoGrowComposer();
                syncSendDisabled();
                if (!shouldSend) refreshSuggest();
            }
            if (shouldSend) sendComposer();
            return true;
        }
        if (file) {
            // @ file suggestions always insert without sending so the user can keep composing.
            const start = ctx?.kind === 'file' ? ctx.start : Math.max(0, cur.lastIndexOf('@'));
            const end = ctx?.kind === 'file' ? ctx.end : cur.length;
            const after = cur.slice(end);
            const spacer = after.startsWith(' ') ? '' : ' ';
            const insert = `@${file}${spacer}`;
            const next = cur.slice(0, start) + insert + after;
            const nextCaret = start + insert.length;
            composerDrafts.set(session.id, next);
            if (inputEl) {
                inputEl.value = next;
                inputEl.focus();
                try { inputEl.setSelectionRange(nextCaret, nextCaret); } catch { /* ignore */ }
                autoGrowComposer();
                syncSendDisabled();
                refreshSuggest();
            }
            return true;
        }
        return false;
    };

    suggestHost?.addEventListener('pointermove', e => {
        const row = e.target.closest('.ag-suggest-row');
        if (!row) return;
        const idx = Number(row.dataset.suggestIdx);
        if (Number.isFinite(idx) && idx !== suggestActiveIdx) {
            suggestActiveIdx = idx;
            syncSuggestActiveDom();
        }
    });

    const extractAtFiles = rawText => {
        const out = [];
        const seen = new Set();
        for (const m of String(rawText ?? '').matchAll(/(?:^|\s)@([^\s,;:!?()[\]{}'"]+)/g)) {
            const f = m[1].replace(/[.,]+$/, '');
            if (f && !seen.has(f)) {
                seen.add(f);
                out.push(f);
            }
        }
        return out;
    };

    const sendComposer = () => {
        const stCheck = store.get();
        const sessCheck = stCheck.sessions.find(x => x.id === session.id);
        if (!canSendSession(sessCheck)) return;
        const text = (composerDrafts.get(session.id) ?? '').trim();
        const attachedFiles = attachmentsOf(session.id).filter(a => a.kind === 'file').map(a => a.label);
        const mentionedFiles = extractAtFiles(text);
        const files = [...new Set([...attachedFiles, ...mentionedFiles])];
        const images = attachmentsOf(session.id).filter(a => a.kind === 'image').map(a => a.label);
        if (!text && !images.length && !files.length) return;

        // Refuse slash commands not reported by this account's CLI offer (§6.3).
        if (text.startsWith('/')) {
            const cmdToken = text.split(/\s/)[0].toLowerCase();
            const curAcc = stCheck.accounts.find(a => a.id === sessCheck.accountId);
            const known = (curAcc?.offer.commands ?? []).some(c => c.name.toLowerCase() === cmdToken);
            if (!known) {
                say(`${cmdToken} is not available in structured mode — use Open in real CLI`);
                return;
            }
        }

        composerDrafts.set(session.id, '');
        composerAttachments.set(session.id, []);
        scrollStateByPane.set(paneId, { sessionId: session.id, atBottom: true, scrollTop: 9e9 });
        let wasWorking = false;
        store.update(s => {
            const target = s.sessions.find(x => x.id === session.id);
            if (!target || !canSendSession(target)) return;
            const targetCli = s.clis[target.cli];
            wasWorking = target.state === 'working';
            if (wasWorking) {
                if (!Array.isArray(target.queuedMessages)) target.queuedMessages = [];
                target.queuedMessages.push({
                    id: `q-${Date.now()}-${target.queuedMessages.length}`,
                    text,
                    files: [...files],
                    images: [...images],
                    queuedAt: Date.now(),
                });
            } else {
                target.items.push({
                    id: `u-${Date.now()}`,
                    kind: 'user',
                    time: Date.now(),
                    text: text || '(image attached)',
                    files: files.length ? files : undefined,
                    images: images.length ? images : undefined,
                    rewindable: Boolean(targetCli?.supportsRewind),
                });
                target.state = 'working';
                target.activeStepStartedAt = Date.now();
                target.activeStepLabel = 'Thinking';
                target.updatedAt = Date.now();
            }
        });
        say(wasWorking ? 'Message queued for next stopping point' : 'Message sent');
    };

    inputEl?.addEventListener('input', () => {
        composerDrafts.set(session.id, inputEl.value);
        autoGrowComposer();
        syncSendDisabled();
        refreshSuggest();
    });
    inputEl?.addEventListener('click', () => {
        refreshSuggest();
    });
    inputEl?.addEventListener('keyup', e => {
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
            refreshSuggest();
        }
    });
    inputEl?.addEventListener('paste', e => {
        const curSess = store.get().sessions.find(x => x.id === session.id);
        if (!canSendSession(curSess)) return;
        const dt = e.clipboardData;
        if (!dt) return;
        const imageFiles = [];
        for (const item of dt.items ?? []) {
            if (item.kind === 'file' && item.type?.startsWith('image/')) {
                const f = item.getAsFile();
                if (f) imageFiles.push(f);
            }
        }
        if (!imageFiles.length) {
            for (const f of dt.files ?? []) {
                if (f.type?.startsWith('image/')) imageFiles.push(f);
            }
        }
        if (!imageFiles.length) return;
        e.preventDefault();
        const list = attachmentsOf(session.id);
        let pending = imageFiles.length;
        const finishOne = (label, thumb) => {
            list.push({ kind: 'image', label, thumb });
            pending--;
            if (pending === 0) {
                store.update(() => {});
                say(imageFiles.length === 1 ? 'Pasted image attached' : `Pasted ${imageFiles.length} images attached`);
            }
        };
        imageFiles.forEach((file, idx) => {
            const label = file.name && file.name !== 'image.png'
                ? file.name
                : `pasted-image-${list.length + idx + 1}.png`;
            if (typeof FileReader !== 'undefined' && file.size > 0) {
                const reader = new FileReader();
                reader.onload = () => finishOne(label, typeof reader.result === 'string' ? reader.result : makeProtoImageThumb(label));
                reader.onerror = () => finishOne(label, makeProtoImageThumb(label));
                reader.readAsDataURL(file);
            } else {
                finishOne(label, makeProtoImageThumb(label));
            }
        });
    });
    inputEl?.addEventListener('keydown', e => {
        if (e.isComposing || e.keyCode === 229) return;
        const rows = suggestHost ? [...suggestHost.querySelectorAll('.ag-suggest-row')] : [];
        if (rows.length > 0) {
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                suggestActiveIdx = (suggestActiveIdx + 1) % rows.length;
                syncSuggestActiveDom();
                return;
            }
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                suggestActiveIdx = (suggestActiveIdx - 1 + rows.length) % rows.length;
                syncSuggestActiveDom();
                return;
            }
            if (e.key === 'Tab') {
                e.preventDefault();
                applySuggestRow(rows[suggestActiveIdx] ?? rows[0], { send: false });
                return;
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                suggestHost.innerHTML = '';
                return;
            }
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                applySuggestRow(rows[suggestActiveIdx] ?? rows[0], { send: true });
                return;
            }
        }
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendComposer();
        }
    });
}

/** Updates wall-clock countdown labels, live elapsed timers, and progress bars without rerendering. */
export function tickLiveCountdowns(root, store) {
    const state = store.get();
    const now = Date.now();

    for (const el of root.querySelectorAll('[data-live-reset]')) {
        const ts = Number(el.dataset.liveReset);
        if (!ts) continue;
        const prefix = el.dataset.liveResetPrefix ?? 'Resets in ';
        el.textContent = `${prefix}${fmtRemaining(ts, now)}`;
    }
    for (const el of root.querySelectorAll('[data-live-elapsed]')) {
        const ts = Number(el.dataset.liveElapsed);
        if (ts) el.textContent = fmtElapsed(now - ts);
    }
    for (const cd of state.countdowns) {
        if (!cd.active) continue;
        for (const secEl of root.querySelectorAll(`[data-countdown-sec="${CSS.escape(cd.id)}"]`)) {
            secEl.textContent = fmtRemaining(cd.endsAt, now);
        }
        const remMs = Math.max(0, cd.endsAt - now);
        const prog = Math.max(0, Math.min(1, 1 - remMs / cd.durationMs));
        for (const barEl of root.querySelectorAll(`[data-countdown-bar="${CSS.escape(cd.id)}"]`)) {
            barEl.style.setProperty('--value', prog.toFixed(3));
        }
    }
    const activeCountdowns = new Map(state.countdowns.filter(c => c.active).map(c => [c.id, c]));
    for (const s of state.sessions) {
        const badge = root.querySelector(`[data-live-row-badge="${CSS.escape(s.id)}"]`);
        if (!badge) continue;
        const cd = s.countdownId ? activeCountdowns.get(s.countdownId) : null;
        if (cd) badge.textContent = fmtRemaining(cd.endsAt, now);
        else if (s.continueAtReset) badge.textContent = fmtRemaining(s.continueAtReset.resetsAt, now);
    }
}
