#!/usr/bin/env bash
# Says, at the start of a Claude Code session, what is off on this device, and nothing when
# nothing is; its output is added to the session's context (.claude/settings.json runs it).
#   - The branch behind its remote, after a fetch: work started on an old state is done twice.
#     With nothing uncommitted and no commit of its own it is fast-forwarded here, and said so;
#     otherwise it is named. Offline the fetch fails and the check says nothing new.
#   - Every other clone of the layout (README *The folders*: house-style, Specs and the
#     projects beside each other), found from where this one stands, never from a path written
#     here: each fetched at once, beside this one's fetch, and fast-forwarded the same way,
#     quietly; one behind that could not be is named, and why. A clone outside the layout
#     touches no other.
#   - What never left this device: commits not pushed, on this branch or another, files
#     changed or untracked, a stash. The work moves between devices, and what stays on one
#     is missing on the others. A git-ignored file is not counted: it is ignored on purpose.
#   - Auto memory files left on this device. Auto memory is off (.claude/settings.json), as
#     it stays on one machine; a file left from before holds what has to be written into the
#     repository (rule 15), and then the file goes. Claude Code names the folder after the
#     repository's top folder, every character but a letter or a digit made a "-", the same
#     for all its worktrees.
#   - When AGENTS.md exists and CLAUDE.md does not (and not running under agy), checks that
#     ~/.claude/settings.json enables cc-plugin-agents-md with claude-md-or-agents-md or
#     agents-md; if missing, warns that AGENTS.md was not auto-loaded and must be read now.
# Shared, word for word, by every project: a copy lives at .claude/hooks/session-start.sh.

cd "${CLAUDE_PROJECT_DIR:-.}" 2> /dev/null || exit 0
git rev-parse --git-dir > /dev/null 2>&1 || exit 0

say() { echo "- $1"; }
fetch() {   # fetch <clone>: a failure (offline) leaves the last fetch's view
  if command -v timeout > /dev/null; then
    GIT_TERMINAL_PROMPT=0 timeout 15 git -C "$1" fetch --quiet > /dev/null 2>&1
  else
    GIT_TERMINAL_PROMPT=0 git -C "$1" fetch --quiet > /dev/null 2>&1
  fi
}
why_not() {   # why_not <clone> <ahead>: why it cannot be fast-forwarded, or nothing
  if [ "$2" -gt 0 ]; then echo "it has $2 commit(s) of its own"
  elif [ -n "$(git -C "$1" status --porcelain)" ]; then echo "something in it is uncommitted"
  fi
}
other() {   # other <clone>: fetched and, when it can be, fast-forwarded; named when it cannot
  local branch up behind ahead why
  branch="$(git -C "$1" branch --show-current)"
  [ -n "$branch" ] || return 0
  up="$(git -C "$1" rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2> /dev/null)" || return 0
  fetch "$1"
  behind="$(git -C "$1" rev-list --count 'HEAD..@{u}' 2> /dev/null)"
  [ "${behind:-0}" -gt 0 ] || return 0
  ahead="$(git -C "$1" rev-list --count '@{u}..HEAD' 2> /dev/null)"
  why="$(why_not "$1" "${ahead:-0}")"
  if [ -z "$why" ]; then
    git -C "$1" merge --ff-only --quiet '@{u}' > /dev/null 2>&1 && return 0
    why="its fast-forward failed"
  fi
  say "${1##*/}: $branch is $behind commit(s) behind $up, not brought up to date: $why."
}

out="$(
  common="$(git rev-parse --path-format=absolute --git-common-dir)/.."
  top="$(cd "$common" && pwd)"
  # The layout's folder: two up from a project, one up from house-style or Specs.
  case "$top" in
    */Projects/*) root="${top%/Projects/*}"; [ "$root/Projects/${top##*/}" = "$top" ] || root= ;;
    */house-style | */Specs) root="${top%/*}" ;;
    *) root= ;;
  esac
  jobs="$(mktemp -d)"
  i=0
  if [ -n "$root" ]; then
    for d in "$root/house-style" "$root/Specs" "$root"/Projects/*; do
      [ "$d" != "$top" ] && [ -e "$d/.git" ] || continue
      i=$((i + 1))
      other "$d" > "$jobs/$i" 2>&1 &
    done
  fi
  branch="$(git branch --show-current)"
  if [ -z "$branch" ]; then
    say "HEAD is detached, on no branch."
  elif up="$(git rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2> /dev/null)"; then
    fetch .
    behind="$(git rev-list --count 'HEAD..@{u}' 2> /dev/null)"
    ahead="$(git rev-list --count '@{u}..HEAD' 2> /dev/null)"
    if [ "${behind:-0}" -gt 0 ]; then
      was="$(git rev-parse HEAD)"
      if [ -z "$(why_not . "${ahead:-0}")" ] && git merge --ff-only --quiet '@{u}' > /dev/null 2>&1; then
        read_again="$(git diff --name-only "$was" HEAD -- AGENTS.md CLAUDE.md | tr '\n' ' ')"
        say "$branch was $behind commit(s) behind $up and is brought up to date${read_again:+; changed with it: ${read_again% }, read again now}."
      else
        say "$branch is $behind commit(s) behind $up."
      fi
    fi
    [ "${ahead:-0}" -gt 0 ] && say "$branch has $ahead commit(s) not pushed to $up."
  else
    say "$branch has no remote branch: nothing on it has left this device."
  fi
  others=""
  for b in $(git for-each-ref --format='%(refname:short)' refs/heads); do
    [ "$b" = "$branch" ] && continue
    [ "$(git rev-list --count "$b" --not --remotes)" -gt 0 ] && others="${others:+$others, }$b"
  done
  [ -n "$others" ] && say "other branch(es) with commits on no remote: $others."
  n="$(git status --porcelain | wc -l)"
  [ "$n" -gt 0 ] && say "$n file(s) changed or untracked, not committed."
  n="$(git stash list | wc -l)"
  [ "$n" -gt 0 ] && say "$n stash(es)."
  topw="$(cd "$common" && { pwd -W 2> /dev/null || pwd; })"
  dir="$HOME/.claude/projects/$(printf '%s' "$topw" | sed 's/[^A-Za-z0-9]/-/g')/memory"
  n="$(ls "$dir" 2> /dev/null | grep -v '^MEMORY\.md$' | wc -l)"
  [ "$n" -gt 0 ] && say "$n auto memory file(s) on this device, in $dir."
  if [ -f AGENTS.md ] && [ ! -f CLAUDE.md ] && [ "${HOUSE_SESSION_HOST:-}" != "agy" ]; then
    cfg="$HOME/.claude/settings.json"
    if [ ! -f "$cfg" ] || ! node -e '
      const c = JSON.parse(require("node:fs").readFileSync(0, "utf8")).pluginConfigs || {};
      const ok = Object.entries(c).some(([k, v]) =>
        (k === "cc-plugin-agents-md" || k.startsWith("cc-plugin-agents-md@")) &&
        /^(claude-md-or-agents-md|agents-md)$/.test(v?.options?.instructionFiles ?? ""));
      process.exit(ok ? 0 : 1);
    ' < "$cfg" 2> /dev/null; then
      say "AGENTS.md was not auto-loaded (missing cc-plugin-agents-md instructionFiles setting in ~/.claude/settings.json): read AGENTS.md now."
    fi
  fi
  wait
  for ((k = 1; k <= i; k++)); do cat "$jobs/$k"; done
  rm -rf "$jobs"
)"
[ -n "$out" ] && printf 'The start-of-session check found, on this device:\n%s\n' "$out"
exit 0
