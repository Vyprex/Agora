// Antigravity (agy) hook adapter for house-style projects (.agents/hooks.json runs it):
//   - SessionStart: runs .claude/hooks/session-start.sh through Git's bash (found via
//     `git --exec-path` on Windows so no device path is written here) and wraps any output
//     as injectSteps.
//   - PreInvocation: reads PLANNER_RESPONSE input_tokens + cache_read_tokens from transcriptPath
//     and emits the same context warnings as .claude/hooks/context.mjs wrapped as injectSteps:
//       * On the first model call after an owner message (USER_INPUT with no PLANNER_RESPONSE
//         after it): 50k new-subject warning below MAX (150k), or "past <milestone>k" from MAX on.
//       * Mid-turn (after a PLANNER_RESPONSE): silent below MAX; from MAX on, emits
//         "past <milestone>k" once per crossed band (MAX and every +STEP, default 50k) per turn,
//         deduplicated statelessly from SYSTEM_MESSAGE (source SYSTEM_SDK) records in the
//         transcript.
//   - PreToolUse: runs .claude/hooks/shell-guard.mjs on run_command's CommandLine and returns
//     { decision: "deny", reason } when refused, or { decision: "allow" } otherwise (decision
//     is required on agy PreToolUse; "allow" passes through to default policy evaluation).
//   - Anything wrong (no input, missing transcript, failed shell): outputs {} and exits 0.
// Shared, word for word, by every project: a copy lives at .agents/hooks/agy.mjs.
import { execFileSync, spawnSync } from 'node:child_process';
import { closeSync, existsSync, fstatSync, openSync, readSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const GROWN = Number(process.env.HOUSE_CONTEXT_GROWN) || 50000;
const MAX = Number(process.env.HOUSE_CONTEXT_MAX) || 150000;
const STEP = Number(process.env.HOUSE_CONTEXT_STEP) || 50000;
const WARN_RE = /Context \d+k \(opened at \d+k\): past (\d+)k,/;

function writeJson(out) {
  process.stdout.write(`${JSON.stringify(out)}\n`);
}

function reply(text) {
  writeJson(text ? { injectSteps: [{ systemMessage: { systemMessage: text } }] } : {});
}

function findBash() {
  if (process.platform !== 'win32') return 'bash';
  try {
    let dir = execFileSync('git', ['--exec-path'], { encoding: 'utf8', windowsHide: true }).trim();
    for (let i = 0; i < 4; i++) {
      for (const rel of ['bin/bash.exe', 'usr/bin/bash.exe']) {
        const hit = join(dir, rel);
        if (existsSync(hit)) return hit;
      }
      dir = dirname(dir);
    }
  } catch {
    // fall back to PATH lookup
  }
  return 'bash';
}

function findRoot(data) {
  const fromScript = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const candidates = [data.cwd, data.workspacePaths?.[0], fromScript];
  return candidates.find((d) => d && existsSync(join(d, '.claude', 'hooks', 'session-start.sh')));
}

function sessionStart(data) {
  const root = findRoot(data);
  if (!root) return '';
  const r = spawnSync(findBash(), ['.claude/hooks/session-start.sh'], {
    cwd: root,
    env: { ...process.env, CLAUDE_PROJECT_DIR: root, HOUSE_SESSION_HOST: 'agy' },
    encoding: 'utf8',
    windowsHide: true,
  });
  return r.status === 0 ? (r.stdout || '').trim() : '';
}

// Scans a piece of an agy transcript for USER_INPUT, PLANNER_RESPONSE, and hook-injected
// SYSTEM_MESSAGE records. A line cut at a piece boundary is skipped.
function parse(text) {
  let first;
  let last;
  let sawUser = false;
  let sawResponse = false;
  let seenResponseAfterUser = false;
  let maxWarnedK = 0;
  for (const line of text.split('\n')) {
    if (!line.includes('"PLANNER_RESPONSE"') && !line.includes('"USER_INPUT"') && !line.includes('"SYSTEM_MESSAGE"')) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.type === 'USER_INPUT') {
      sawUser = true;
      seenResponseAfterUser = false;
      maxWarnedK = 0;
    } else if (o.type === 'PLANNER_RESPONSE') {
      sawResponse = true;
      seenResponseAfterUser = true;
      const n = (o.input_tokens ?? 0) + (o.cache_read_tokens ?? 0);
      if (n > 0) {
        if (first === undefined) first = n;
        last = n;
      }
    } else if (o.type === 'SYSTEM_MESSAGE' && o.source === 'SYSTEM_SDK' && typeof o.content === 'string') {
      const m = WARN_RE.exec(o.content);
      if (m) {
        const band = Number(m[1]);
        if (band > maxWarnedK) maxWarnedK = band;
      }
    }
  }
  return { first, last, sawUser, sawResponse, seenResponseAfterUser, maxWarnedK };
}

function readChunk(fd, from, length) {
  const buf = Buffer.alloc(length);
  const n = readSync(fd, buf, 0, length, from);
  return buf.toString('utf8', 0, n);
}

function preInvocation(data) {
  const path = data.transcriptPath;
  if (!path) return '';
  const fd = openSync(path, 'r');
  try {
    const size = fstatSync(fd).size;
    const piece = 1 << 20;
    let first;
    let last;
    let sawUser;
    let midTurn;
    let maxWarnedK;
    if (size <= piece) {
      const p = parse(readChunk(fd, 0, size));
      sawUser = p.sawUser;
      midTurn = p.seenResponseAfterUser;
      first = p.first;
      last = p.last;
      maxWarnedK = p.maxWarnedK;
    } else {
      const tail = parse(readChunk(fd, size - piece, piece));
      if (tail.seenResponseAfterUser && tail.last !== undefined && tail.last < MAX) return '';
      if (tail.sawUser) {
        sawUser = true;
        midTurn = tail.seenResponseAfterUser;
        first = parse(readChunk(fd, 0, piece)).first;
        last = tail.last;
        maxWarnedK = tail.maxWarnedK;
        if (first === undefined || last === undefined) {
          const all = parse(readChunk(fd, 0, size));
          first = all.first;
          last = all.last;
        }
      } else {
        const all = parse(readChunk(fd, 0, size));
        sawUser = all.sawUser;
        midTurn = all.seenResponseAfterUser;
        first = all.first;
        last = all.last;
        maxWarnedK = all.maxWarnedK;
      }
    }
    if (!sawUser || first === undefined || last === undefined || last - first < GROWN) return '';
    const k = (n) => `${Math.round(n / 1000)}k`;
    if (midTurn) {
      if (last < MAX) return '';
      const milestone = MAX + Math.floor((last - MAX) / STEP) * STEP;
      const bandK = Math.round(milestone / 1000);
      if (bandK <= maxWarnedK) return '';
      return `Context ${k(last)} (opened at ${k(first)}): past ${bandK}k, so hand over at this stopping point, whatever the next step is (rule 11).`;
    }
    const milestone = last >= MAX ? MAX + Math.floor((last - MAX) / STEP) * STEP : 0;
    const what = last >= MAX
      ? `past ${k(milestone)}, so hand over at this stopping point, whatever the next step is (rule 11)`
      : `hand over at this stopping point if the next step is a new subject (rule 11)`;
    return `Context ${k(last)} (opened at ${k(first)}): ${what}.`;
  } finally {
    closeSync(fd);
  }
}

function findGuard(data) {
  if (process.env.SHELL_GUARD && existsSync(process.env.SHELL_GUARD)) return process.env.SHELL_GUARD;
  const fromScript = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const candidates = [data.workspacePaths?.[0], data.cwd, fromScript];
  for (const d of candidates) {
    if (!d) continue;
    const hit = join(d, '.claude', 'hooks', 'shell-guard.mjs');
    if (existsSync(hit)) return hit;
  }
  return '';
}

async function preToolUse(data) {
  const cmd = data.toolCall?.args?.CommandLine;
  if (typeof cmd !== 'string' || !cmd) return { decision: 'allow' };
  const guard = findGuard(data);
  if (!guard) return { decision: 'allow' };
  const { checkCommand } = await import(pathToFileURL(guard).href);
  const hit = checkCommand(cmd);
  return hit ? { decision: 'deny', reason: hit.reason } : { decision: 'allow' };
}

let raw = '';
process.stdin.on('data', (d) => { raw += d; });
process.stdin.on('end', async () => {
  const cliEvent = process.argv[2];
  try {
    const data = JSON.parse(raw);
    const event = cliEvent || data.hookEventName;
    if (event === 'SessionStart') reply(sessionStart(data));
    else if (event === 'PreInvocation') reply(preInvocation(data));
    else if (event === 'PreToolUse') writeJson(await preToolUse(data));
    else reply('');
  } catch {
    if (cliEvent === 'PreToolUse') writeJson({ decision: 'allow' });
    else reply('');
  }
});
