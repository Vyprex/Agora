// Tells the session how large its context has grown once that matters for a handover (rule 11 of
// AGENTS.md): a session cannot see its own size, and sessions told only "hand over past 150k"
// ran far past it. .claude/settings.json runs this on UserPromptSubmit and PostToolUse:
//   - Silent until the context has grown HOUSE_CONTEXT_GROWN (50,000) past what the session
//     opened with: below that a handover sheds too little to pay for itself.
//   - UserPromptSubmit: prints one line (added to context) — hand over on a new subject below
//     HOUSE_CONTEXT_MAX (150,000); from MAX on, "past <milestone>k" (MAX and every +STEP,
//     HOUSE_CONTEXT_STEP default 50,000), whatever the next step is.
//   - PostToolUse (mid-turn): silent below MAX; from MAX on, emits hookSpecificOutput
//     additionalContext once per crossed band (150k, 200k, 250k, ...) per turn, deduplicated
//     statelessly from the transcript (if UserPromptSubmit already emitted past 150k this turn,
//     PostToolUse stays silent until 200k).
//   - The sizes come from the transcript Claude Code names in the hook's input: the first and the
//     last call's input, cache written and cache read, as the status line counts them.
//   - Anything wrong (no input, no transcript, nothing parsable): silent, and exit 0 always, as
//     a hook that fails on UserPromptSubmit or PostToolUse would disrupt the turn.
// Shared, word for word, by every project: a copy lives at .claude/hooks/context.mjs.
import { closeSync, openSync, readSync, fstatSync } from 'node:fs';

const GROWN = Number(process.env.HOUSE_CONTEXT_GROWN) || 50000;
const MAX = Number(process.env.HOUSE_CONTEXT_MAX) || 150000;
const STEP = Number(process.env.HOUSE_CONTEXT_STEP) || 50000;
const WARN_RE = /Context \d+k \(opened at \d+k\): past (\d+)k,/;

function isOwnerPrompt(content) {
  if (typeof content === 'string') return true;
  if (Array.isArray(content)) return !content.some((p) => p && p.type === 'tool_result');
  return false;
}

function warnedBand(o) {
  if (o.type !== 'attachment' || o.isSidechain || !o.attachment) return 0;
  const a = o.attachment;
  if (a.type === 'hook_success' && a.hookEvent === 'UserPromptSubmit' && typeof a.content === 'string') {
    const m = WARN_RE.exec(a.content);
    return m ? Number(m[1]) : 0;
  }
  if (a.type === 'hook_additional_context' && a.hookEvent === 'PostToolUse') {
    const parts = Array.isArray(a.content) ? a.content : typeof a.content === 'string' ? [a.content] : [];
    let best = 0;
    for (const s of parts) {
      if (typeof s !== 'string') continue;
      const m = WARN_RE.exec(s);
      if (m) best = Math.max(best, Number(m[1]));
    }
    return best;
  }
  return 0;
}

// Scans a piece of the transcript for call sizes, owner-turn boundaries, and emitted band
// warnings in the latest turn; a line cut at the piece's edge is skipped.
function parse(text) {
  let first;
  let last;
  let sawOwner = false;
  let maxWarnedK = 0;
  for (const line of text.split('\n')) {
    if (!line.includes('"usage"') && !line.includes('"user"') && !line.includes('"attachment"')) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain) continue;
    if (o.type === 'assistant' && o.message?.usage) {
      const u = o.message.usage;
      const n = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
      if (n > 0) {
        if (first === undefined) first = n;
        last = n;
      }
    } else if (o.type === 'user' && !o.isMeta && isOwnerPrompt(o.message?.content)) {
      sawOwner = true;
      maxWarnedK = 0;
    } else if (o.type === 'attachment') {
      const band = warnedBand(o);
      if (band > maxWarnedK) maxWarnedK = band;
    }
  }
  return { first, last, sawOwner, maxWarnedK };
}

function read(fd, from, length) {
  const buf = Buffer.alloc(length);
  const n = readSync(fd, buf, 0, length, from);
  return buf.toString('utf8', 0, n);
}

let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  try {
    const data = JSON.parse(input);
    const path = data.transcript_path;
    if (!path) return;
    const isPostTool = data.hook_event_name === 'PostToolUse';
    const fd = openSync(path, 'r');
    try {
      const size = fstatSync(fd).size;
      const piece = 1 << 20;
      // The opening is near the start and the size now near the end; a transcript of more than
      // one piece is read at both ends, and whole when an end holds no call or a mid-turn check
      // at MAX+ does not see the turn's start in the tail.
      let first;
      let last;
      let maxWarnedK;
      if (size <= piece) {
        const p = parse(read(fd, 0, size));
        first = p.first;
        last = p.last;
        maxWarnedK = p.maxWarnedK;
      } else {
        const tail = parse(read(fd, size - piece, piece));
        if (isPostTool && tail.last !== undefined && tail.last < MAX) return;
        first = parse(read(fd, 0, piece)).first;
        last = tail.last;
        maxWarnedK = tail.maxWarnedK;
        if (first === undefined || last === undefined || (isPostTool && last >= MAX && !tail.sawOwner)) {
          const all = parse(read(fd, 0, size));
          first = all.first;
          last = all.last;
          maxWarnedK = all.maxWarnedK;
        }
      }
      if (first === undefined || last === undefined || last - first < GROWN) return;
      const k = (n) => `${Math.round(n / 1000)}k`;
      if (isPostTool) {
        if (last < MAX) return;
        const milestone = MAX + Math.floor((last - MAX) / STEP) * STEP;
        const bandK = Math.round(milestone / 1000);
        if (bandK <= maxWarnedK) return;
        const msg = `Context ${k(last)} (opened at ${k(first)}): past ${bandK}k, so hand over at this stopping point, whatever the next step is (rule 11).`;
        process.stdout.write(`${JSON.stringify({
          hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: msg },
        })}\n`);
        return;
      }
      const milestone = last >= MAX ? MAX + Math.floor((last - MAX) / STEP) * STEP : 0;
      const what = last >= MAX
        ? `past ${k(milestone)}, so hand over at this stopping point, whatever the next step is (rule 11)`
        : `hand over at this stopping point if the next step is a new subject (rule 11)`;
      process.stdout.write(`Context ${k(last)} (opened at ${k(first)}): ${what}.\n`);
    } finally {
      closeSync(fd);
    }
  } catch {
    // silent: see the header
  }
});
