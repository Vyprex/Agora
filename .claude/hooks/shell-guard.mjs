// Narrow PreToolUse shell guard: refuses four shell patterns that slipped repeatedly despite
// written rules, while leaving general '>' redirections and scripts run from a file allowed:
//   1. sed with -i / --in-place;
//   2. inline node / python (-e, --eval, -c, or heredoc <<) containing a file-write call;
//   3. git commit with -F / --file pointing at .git/COMMIT_EDITMSG;
//   4. tail with -f / -F / --follow (leaked watchers outlive detached runs).
// Used directly by Claude Code (.claude/settings.json) and imported by .agents/hooks/agy.mjs.
// Shared, word for word, by every project: a copy lives at .claude/hooks/shell-guard.mjs.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Replaces single- and double-quoted string bodies with empty quotes so flag checks only see
// tokens outside quotes (e.g. `grep "sed -i"` is ignored while `sed -i 's/a/b/' f` is seen).
function maskQuotes(s) {
  let out = '';
  let q = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (q === '"' && ch === '\\' && i + 1 < s.length) { i++; continue; }
      if (ch === q) { out += q; q = ''; }
    } else if (ch === "'" || ch === '"') {
      q = ch;
      out += ch;
    } else if (ch === '\\' && i + 1 < s.length) {
      out += ch + s[++i];
    } else {
      out += ch;
    }
  }
  return out;
}

const CMD_START = '(?:^|[;&|(\\n])\\s*(?:[A-Za-z_]\\w*=\\S*\\s+)*';
const SED_IN_PLACE = new RegExp(
  `${CMD_START}(?:(?:\\/[\\w./-]+\\/)?sed)(?:\\.exe)?\\b[^;&|\\n]*\\s(?:--in-place(?:[=\\s]|$)|-(?!-)[Enrsu]*i)`
);
const INLINE_NODE = new RegExp(
  `${CMD_START}(?:(?:\\/[\\w./-]+\\/)?node)(?:\\.exe)?\\b[^;&|\\n]*(?:\\s(?:-e|--eval)\\b|<<)`
);
const NODE_WRITE = /\b(?:writeFileSync|writeFile)\s*\(/;
const INLINE_PY = new RegExp(
  `${CMD_START}(?:(?:\\/[\\w./-]+\\/)?(?:python3?|py))(?:\\.exe)?\\b[^;&|\\n]*(?:\\s-c\\b|<<)`
);
const PY_WRITE = /\b(?:write_text|write_bytes)\s*\(|\bopen\s*\([^)]*,\s*(?:mode\s*=\s*)?\\?['"](?:[wa][bt+]?|r\+)\\?['"]/;
const COMMIT_EDITMSG = new RegExp(
  `${CMD_START}git(?:\\.exe)?\\b[^;&|\\n]*\\bcommit\\b[^;&|\\n]*(?:\\s-F\\s*|\\s--file(?:=|\\s+))['"]?[^\\s'";&|\\n]*\\.git[/\\\\]COMMIT_EDITMSG\\b`
);
const TAIL_FOLLOW = new RegExp(
  `${CMD_START}(?:(?:\\/[\\w./-]+\\/)?tail)(?:\\.exe)?\\b[^;&|\\n]*\\s(?:--follow(?:[=\\s]|$)|-(?!-)[qvz0-9]*[fF](?=[qvz]*(?:[\\s;&|]|$)))`
);

// Splits heredoc bodies by opener kind so prose/scripts written via `cat <<EOF` are never misread
// as commands, while heredoc bodies fed to inline node/python are still checked for file writes.
function splitHeredocs(s) {
  const lines = s.split(/\r?\n/);
  const shellOnly = [];
  const forNode = [];
  const forPy = [];
  let endTag = null;
  let kind = '';
  for (const line of lines) {
    if (endTag !== null) {
      if (line.trim() === endTag) {
        if (kind === 'node') forNode.push(line);
        if (kind === 'py') forPy.push(line);
        endTag = null;
        kind = '';
      } else {
        if (kind === 'node') forNode.push(line);
        if (kind === 'py') forPy.push(line);
      }
      continue;
    }
    if (!/^\s*#/.test(line)) shellOnly.push(line);
    forNode.push(line);
    forPy.push(line);
    const m = line.match(/<<-?\s*['"]?([A-Za-z_][A-Za-z0-9_]*)['"]?/);
    if (m) {
      endTag = m[1];
      kind = INLINE_NODE.test(line) ? 'node' : INLINE_PY.test(line) ? 'py' : 'other';
    }
  }
  return {
    shellOnly: shellOnly.join('\n'),
    forNode: forNode.join('\n'),
    forPy: forPy.join('\n'),
  };
}

export function checkCommand(command) {
  if (typeof command !== 'string' || !command.trim()) return null;

  const { shellOnly, forNode, forPy } = splitHeredocs(command);
  const unquoted = maskQuotes(shellOnly);

  if (SED_IN_PLACE.test(unquoted)) {
    return {
      rule: 'sed-in-place',
      reason: 'Do not edit files in place with sed -i (DEVELOPMENT.windows.md). Use the editor tools, or a script in a file that stops on failure.',
    };
  }

  const nodeHit = INLINE_NODE.exec(forNode);
  if (nodeHit && NODE_WRITE.test(forNode.slice(nodeHit.index))) {
    return {
      rule: 'inline-node-write',
      reason: 'Do not write files from an inline node command (DEVELOPMENT.windows.md). Use the editor tools, or run a script from a file.',
    };
  }

  const pyHit = INLINE_PY.exec(forPy);
  if (pyHit && PY_WRITE.test(forPy.slice(pyHit.index))) {
    return {
      rule: 'inline-python-write',
      reason: 'Do not write files from an inline python command (DEVELOPMENT.windows.md). Use the editor tools, or run a script from a file.',
    };
  }

  if (COMMIT_EDITMSG.test(shellOnly)) {
    return {
      rule: 'commit-editmsg',
      reason: 'Do not pass -F .git/COMMIT_EDITMSG to git commit: a refused pre-commit never writes that file, so retrying reuses the previous commit message. Write the message to a scratch file and pass -F <file>.',
    };
  }

  if (TAIL_FOLLOW.test(unquoted)) {
    return {
      rule: 'tail-follow',
      reason: 'Do not watch logs with tail -f / -F / --follow (DEVELOPMENT.windows.md): leaked watchers outlive detached runs. Use a bounded poll loop that stops on the log\'s closing sentinel ("run ended: exit <code>").',
    };
  }

  return null;
}

function isMainModule() {
  if (!process.argv[1]) return false;
  const self = resolve(fileURLToPath(import.meta.url));
  const arg = resolve(process.argv[1]);
  return process.platform === 'win32' ? self.toLowerCase() === arg.toLowerCase() : self === arg;
}

if (isMainModule()) {
  let raw = '';
  process.stdin.on('data', (d) => { raw += d; });
  process.stdin.on('end', () => {
    let command;
    try { command = JSON.parse(raw).tool_input?.command; } catch { return; }
    const hit = checkCommand(command);
    if (!hit) return;
    process.stdout.write(`${JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: hit.reason,
      },
    })}\n`);
  });
}
