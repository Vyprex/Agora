# Agora — Status

## Now

**Round:** Part 1 — Screen 1 hardening pass (commit 1 of 3 committed; commits 2–3 next before final Screen 1 sign-off).
**Build:** none yet (part 2); checks green (`tokens.mjs` 60/60, `align.mjs` 268/268, headless Chrome Commit 1 suite 21/21, 0 browser errors).
**Done this session:** Completed and verified Commit 1 of the Screen 1 hardening pass (`ui/session-view.js`, `ui/app.js`, `ui/format.js`, `ui/proto/bar.js`, `ui/proto/data.js`, `ui/agora.css`): fixed `[data-live-reset]` prefix duplication; moved `ResizeObserver` & `rafId` cleanup to per-host `AbortController`, stored old session id on host reuse, unified `AT_BOTTOM_THRESHOLD` (48 px), respected `isReducedMotion()`, and cleared module UI maps on `store.reset()`; split `canSend`/`canSwitch` so `stopped-limit` cannot send/rewind/compact/answer cards, recomputed `waitingKind` across multiple pending items, disabled `Files only` rewind at 0 diffs with affected counts, attachment restore & context recalc, and tightened terminal handoff; upgraded `queuedMessage` to `queuedMessages` array with attachments, `Remove`, draft preservation, `Edit` focus, `Send now` step label, interrupt tool status & `switchAtNextStop` trigger, and §6.3 switch handoff; wired `orderAccountsForSwitch` (`cli.accountOrder`), countdown `Switch now` routing & empty-countdown pruning, credit/fallback limit labels, §7.2 permission cancel on switch, dynamic exempt note, `Switch all` skipped count, `switchAtNextStop.note`, paused-automation note on failed resume, `all-refused` `continueAtReset` recompute, Account popover stale hint + `Refresh`, and Settings `custom` preset switch on checkbox toggle.
**In flight:** None (Commit 1 committed and pushed; clean working tree).
**Left on disk:** Detached prototype tray server was not running when checked; start it via `DEVELOPMENT.md` before final owner handover (after Commit 3).
**Exact next step:** On `"go"`, execute Commit 2 (*Content, Markdown, diffs, Find & realistic sample data*) from `STATUS.md § Next` (*Screen 1 hardening pass (agreed)* item 2), then Commit 3 (*Narrow-pane layout, composer, keyboard & pop-out sync*, item 3). Read `ui/session-view.js` (~4,300 lines) in targeted ranges rather than whole so context stays small. After Commit 3, verify with `tokens.mjs`, `align.mjs`, and headless Chrome (including 2×2 narrow panes, Find, and pop-outs), ensure the tray prototype server is running, and present numbered browser checks for final Screen 1 sign-off.
**Not yet confirmed by the owner:**
1. Screen 1 hardening pass (Commit 1 done; Commits 2–3 remaining) and final Screen 1 sign-off.
**Waiting on the owner:** `/clear` then `"go"` to continue with Commit 2 of the Screen 1 hardening pass.
**Part 1 in `agy`:** Playwright reach check is provisional until Claude in `house-style` reruns it.
**Turned-down alternatives (agreed):** Permanent inspector on narrow splits, flat 3-level verbosity, right-aligned user bubbles, cloud artboards/embedded browser/side-chat, `Ended today` in live drawer, narrow rail, `Top bar + Ctrl K`, `Slim bar`, `Edge tab`/`Pane corner`, `Snap bar`, explicit pane focus, drawer search, `Split right`/`down` in `⋮`, hover-peek drawer, sessions in tray, splits > `/4`, 3×3 grid, close resizing siblings, Bell in nav, pane tabs, floating windows, 3-row header, Top bar drawer toggle (`After nav`), blue drop-insertion lines, visible Inspector `↑/↓` card buttons, per-session transcript controls in Title menu, side-by-side in-pane diff review tab, auto-splitting on plain drawer click, deferring Screen 1 audit fixes to Parts 2/4.
**Open questions** (numbered as § Next cites them; 1 settled in manifest; `Top bar`, `After nav`, `2×2 grid`, `/4` cap, no pane focus, Find in header & accounts-only tray settled):

2. **Near-limit mark**: whether & when marked (Claude `allowed_warning`; `agy` fraction). (part 5)
3. **Profile own vs linked entries** (junctions, hard links vs symlinks/dev mode; `installation_id`,
   Claude `sessions/`). (parts 3, 4)
4. **Claude user-scope MCP servers** in `.claude.json` without manager writing CLI files. (part 3)
5. **`agy` resume by id across profiles** vs `conversation_summaries.db`. (parts 4, 6)
6. **How `agy` reports a limit refusal over ACP.** (part 4)
7. **Claude signed thinking resumed on another account** (works so far across accounts). (part 6)
8. **Whether Claude `get_usage` starts a 5-hour window** when none is running. (part 5)
9. **Credits in `agy`** (`useG1Credits` lead): whether they exist and how they show. (part 5)
10. **Terminal command** (status, switch) and whether status-line prints own text. (later)
11. **CLI reported command lists** vs what structured mode actually accepts (§6.3). (parts 2, 4)
12. **Claude `can_use_tool` & interrupt in `stream-json`**: flags and transcript shape. (part 2)
13. **`claude auth login` through a pipe**: browser sign-in and pasted-code flow. (part 3)
14. **Running sessions, both CLIs**: Claude `sessions/` accuracy; whether `agy` has one. (parts 3, 4)
15. **How `agy` reports background work over ACP** (subagents, teamwork, swarm). (part 4)
16. **`agy` projects** (`--project`, `.gemini/config/projects`) vs folder (§6.2). (part 4)
17. **One-hour cache writes** pricing without a hand-kept table. (part 7)
18. ***Send now* and interrupt for queued messages** in structured modes (§6.3). (parts 2, 4)
19. **Claude `get_usage` on a running session's pipe** during a turn. (part 5)
20. **Queued message when a limit refuses the turn**: kept or dropped (§6.3). (part 6)
21. **When Claude writes `session-owner` after `/login`** (§11.4). (part 7)
Also open: `agy` sign-in path into new profile (§4.2, part 4); Claude structured-mode queued
messages (§4.2, part 2).

---

## Next

The build plan, one entry per part, nearest first. It fixes what the manager does around the
providers' own coding CLIs and leaves libraries, file formats and the screens' look and
arrangement to the project and its agreed prototype. Each paragraph sits with the first part that
builds it; a later part points back to it; a Round moves into the manifest only what it builds,
and the part leaves this section when the owner closes its Round. A § number names a section of
the plan: §4–§12 and §14 are headed so below, under the part that builds them; §1–§3, §13, §15
and §16 are in `PROJECT_MANIFEST.md` (Architecture rules, Design decisions, Known platform
limits, Non-goals), §17 is this list, §18 the open questions in § Now, §19 the NEVER lines in
`AGENTS.md` and `DEVELOPMENT.md`, *Never*. Rows of §12 (Failure Behavior) sit with the part that
builds them. How each part is first tried away from the real setup is in `DEVELOPMENT.md`,
*Trying a change away from the real setup*.

### Part 1 — The concept

The clickable prototype of the whole interface (§14) on invented data, agreed screen by screen.
Its rules are the manifest's (*The interface*).

*Owner checks:* each screen in the browser, until agreed.

#### 14 The concept (what the prototype covers)

The interface follows the house interface (`house-style/interface/INTERFACE.md`), desktop form:
its look, which control is for what, the parts every app has. This section names only what the
project adds to it, and any departure with its reason. The places, how the sessions are laid
out and the levels of verbosity are not fixed here: the prototype settles them with the owner.

Before any interface is built, a clickable prototype covers the whole app: the running
sessions and a session's view (its conversation, thinking, tool calls with input and output,
subagents' work, background work with its stop, diffs, plans, compactions, permission requests
and questions in place, the message box with the CLI's slash commands and skills, images and
`@` files, rewind, the verbosity control, the title, account, model, effort, permission mode,
context size and limit figures, a model changed by the CLI, interrupt, *Open in the real CLI*, a
session *in the terminal*), the start dialog with its account choice, the models and modes the
account offers, its further options and resume from history (as itself or a copy), the switch
dialog with a model or skills the new account lacks and the account order, *Switch and
continue*, *switch at next stop*, *Switch all*, *Continue at reset*, an automation's countdown
shared by several sessions, a session exempted from them, an account an automation will not
take, a message queued during a turn, *send now* and a queued message taken back into the box, a
failed resume, the accounts with their figures, pace, state, refresh and the adding of an account
through the CLI's sign-in, the default accounts and folder rules, the identities to assign, the
status-line step, the usage figures, a session's page, Settings with the health page, the
automations and the notification settings, the first-run steps, the bell, every notification
(§11.3) and the tray with its menu. It uses invented data in realistic amounts (a dozen sessions
at once on two CLIs and four accounts, long folder paths, three sessions stopped at one account's
limit, both accounts of a CLI refused, a long conversation with large diffs and long tool output,
a pending permission and a pending question, a session switched twice, unknown events from a
newer CLI, sessions run outside the manager with identities to assign, an `agy` conversation
switched in a terminal, figures hours old, a year of usage on three PCs), kept in one place and
never the owner's own, so it is committed like code.

What the project adds that no other project has: the session view (a conversation with tool
calls, diffs and permission requests), the limit figures with their pace, and the switch. No
other project owns a part to promote for these; Novara's progress strip with a rate-limit
countdown is the nearest and is looked at before a limit figure is drawn.

#### How part 1 is done

- The session view, the limit figures and the switch are the project's own parts (rule 14):
  each is listed under *Own parts & reusable code* in the manifest when built. A general gap
  uses the closest kit part meanwhile and is asked for as `**For the house interface:**` here.
- The message box and the diffs may pull the house kit's waiting several-line and code fields
  forward (house-style `STATUS.md` § Next, Vocara's and Novara's several-line and code fields):
  asked for, not built here.
- Before the limit figure is drawn: Novara's rate-limit strip (`novara/web/app.js`, `countDown`;
  its manifest's *Pinned SSE job progress strip*).
- The UI suite is Playwright, and it becomes the test command. The part first tries whether
  Playwright reaches the pages both served to Chrome and through WebView2's debugging port,
  where Tauri renders them; how is settled in the part. In `agy` this result is provisional
  until Claude reruns it (§ Now).
- The invariant *nothing listens beyond the PC* holds: a WebView2 debugging port only in a
  development build, on loopback, never in the installed manager.

#### Screen 1 hardening pass (agreed)

Three-commit pass before final Screen 1 sign-off (verified with `tokens.mjs`, `align.mjs`, and
headless Chrome including 2×2 narrow panes, Find, and pop-outs):

1. **Behavior, state & switching (`ui/session-view.js`, `ui/app.js`, `ui/format.js`, `ui/proto/bar.js`):**
   - Live countdowns: fix `[data-live-reset]` prefix duplication (`"resets in Resets in …"` / `"in Resets in …"`) in `tickLiveCountdowns`.
   - Multi-pane `ResizeObserver` & scroll: attach `sbRo.disconnect()` to the per-host `AbortController` instead of global `activeSessionCleanups`; guard `syncScroll` with `streamEl.isConnected` and cancel `rafId` on abort; store old session id when reusing a host; unify `atBottom` threshold and respect `isReducedMotion()`; clear module UI maps on `store.reset()`.
   - Read-only & state guards: split `takesCommands` so `stopped-limit` cannot send or rewind; disable/guard unresolved permission & question cards when `!takesCommands` and recompute `state`/`waitingKind` when multiple pending items exist; preserve `waitingKind` on `Files only` rewind; disable `Files only` when 0 diffs exist, show affected counts, restore attachments, and adjust `contextUsed`/`contextBreakdown`; disable `Open in real CLI` in Title menu for `in-terminal`/`ended`/`stopped-restart` and clear `failedResume`/`countdownId`/`continueAtReset`/`switchAtNextStop`/`limitReason`/`waitingKind` on terminal handoff.
   - Multi-message queue & draft safety: convert `queuedMessage` to `queuedMessages` array retaining attachments (`files`/`images`), add `Remove`, focus composer on `Edit`, fix `Send now` `activeStepLabel`, preserve existing drafts when returning queued text / interrupting / rewinding, fix `doInterrupt` toast when nothing is queued, mark running tools interrupted, evaluate `switchAtNextStop` on stop, and carry/handle queued messages in `switchSession` per §6.3.
   - Switching & automations: respect `cli.accountOrder` via shared helper; route countdown *Switch now* to `countdown.toAccountId` and deactivate empty countdowns; label credits / model-fallback on limit banners and note skipped credit accounts on `Continue at reset`; cancel pending permissions on switch (§7.2 step 1); compute exempt reason dynamically, report skipped count on `Switch all`, show `switchAtNextStop.note`, note paused automations on failed resume, and recompute `continueAtReset` in `all-refused`; surface stale-figures hint and a Refresh button in the Account popover.
   - Transcript presets: switch `preset` to `'custom'` (or decouple flags) when individual Settings checkboxes change while on `raw`.
2. **Content, Markdown, diffs, Find & realistic sample data (`ui/session-view.js`, `ui/markdown.js`, `ui/proto/data.js`, `ui/agora.css`):**
   - Subagents, tools & events: drop blind last-subagent fallback in `resolveSubagentCardId` (link `bg-2` and `bg-perf-1` to running `subagent` cards with elapsed timer + Stop); render `status` (`running`/`error`) on tool/subagent cards and break/badge errors in groups; add `error`, `cli-notice`, `model-change`, `interrupted`, and `bg-event` renderers (convert `s-failed-resume` `fr-3` to `error`); surface unknown events with Copy + pretty JSON beyond Raw-only; map `starting` tone to `'active'` with live indicator; show compaction time & expandable summary; fix `Grep` group pill basename mangling.
   - Permissions, questions, folds, Copy & `/compact`: display `suggestedRule`(s) visibly on permission cards (omit `Always allow` if none) and use danger/muted tone on denied `×`; wire `Enter`, empty-disable, draft persistence, and optional `multiSelect` on Question "Own answer"; use per-item manual override map so Detailed/Raw folds can be collapsed; fix Copy button `"Copied"` feedback across all buttons and route Diff review Copy through `copyText()`; keep `/compact` `contextBreakdown` segments consistent with `contextUsed`.
   - Per-turn changed files & diffs: deduplicate `turnDiffs` by file path, open Diff review (or expand only the target group in Clean view); exclude `diff --git`/`--- `/`+++ `/`\ No newline` from +/- line coloring/counts in `formatDiffLinesHtml`; support `created`/`deleted`/`renamed` badges, inline `Review` + `Wrap` pills, and 4–5 digit line-number gutters; omit empty tool Input/Output and add `Wrap` + expand toggle.
   - Markdown (`ui/markdown.js`): anchor code fences to line starts (matching backtick and tilde fence lengths), skip syntax highlighting for plain/unlabelled blocks, guard apostrophes, split table cells outside backticks/`\|`, support nested lists and recursive blockquotes, fix nested bold/italic and balanced-paren URLs.
   - Find (`Ctrl+F`): match across inline element boundaries with multi-node `Range`s, scan collapsed blocks to report/auto-expand hidden matches, scroll nested `.ag-code-scroll` containers, reset Find on session switch, and restore focus on close.
   - Realistic data (`ui/proto/data.js`): enrich `s-auth-refactor` with assistant replies after edit turns (so per-turn changed-files pills appear), a 70–100 line diff + created/deleted file diff, 60+ line tool output, failed tool call, linked running subagent cards, user prompt with image attachment, and fix `i-8b` `added: 4`.
3. **Narrow-pane layout, composer, keyboard & pop-out sync (`ui/session-view.js`, `ui/screens/sessions.js`, `ui/popout.js`, `ui/app.js`, `ui/shell.js`, `ui/agora.css`):**
   - Short / 2×2 pane layout: float `.ag-composer-suggest` above composer (`position: absolute; bottom: calc(100% + 6px)`), cap `.ag-notices-stack` height with scroll, prevent `.ag-stream-wrap` collapse; wrap/truncate `.ag-divider-text`, `.ag-user-text`, `.ag-md-body`, `.ag-inline-code`, `.ag-inline-card-head`, `.ag-diff-head`, `.ag-queued-banner`, and narrow Question `.hk-own` rows; reserve right padding for `.has-jump-rail` (or hide below 460 px); tighten narrow header (`<= 380px`) and Find bar min-widths.
   - Composer & keyboard: make `Enter` on `@` file (and arg-taking slash) suggestions insert without sending, parse around `selectionStart`, `.trimStart()` slash check, extract `@` file references into `item.files`, add clipboard image paste + thumbnails, and visually disable empty Send/Queue; add `e.isComposing` guard on all text inputs; target keyboard-focused pane in `getTargetOccupiedPane()` and handle `R`/`P`/`U` on focused drawer rows; add `Escape` dismissal, `inert`, and focus return on narrow slide-over Inspector, drawer collapse, Find close, and inline rename; fix nested-button ARIA on `.ag-drawer-row` and splitter `aria-valuemin`/`max` (`25`–`75`).
   - Pop-out sync & CSS hygiene: share drafts/attachments via store bridge, preserve focus/caret in `popout.js` `draw()`, pass `document` to `toggleInspector`, guard pop-out `Ctrl+F`/`Ctrl+I` with `topLayer()`, fix ended-session toast and double-render on dock-back, sync theme/motion + opener disconnect; fix z-index & toast `--hk-message-top`, `.ag-proto-pill` collision, submenu popover clamping, slim-scrollbar coverage, hardcoded shadows (`var(--shadow)`), and dead CSS.

**For the house interface:** Multi-line text field (`<textarea>` in the house look with focus,
validation and resize rules), on the Session view's message box (`ui/screens/sessions.js`), because
a single-line `hk-field` cannot hold multi-line prompts with Shift+Enter; using a kit-tokenized
`<textarea>` meanwhile (joins Vocara's/Novara's waiting several-line field).

**For the house interface:** Monospaced code / unified diff display block, on the Session view's
tool input/output, raw unknown CLI events and edit diffs (`ui/screens/sessions.js`), because no kit
part formats monospace output or diff lines; using kit-tokenized `<pre>` blocks meanwhile (joins
Novara's waiting code field).

**For the house interface:** Prototype bar outside the app (screen state switcher and out-of-window
previews, collapsible out of the way), on every concept screen (`ui/proto/bar.js`), because every
house-interface prototype switches states before the owner agrees each screen; using a slim
collapsible local bar built from `hk-segmented` and `hk-button` meanwhile.

**For the house interface:** Lucide icons for overview/dashboard (`layout-dashboard`), statistics
(`bar-chart-2`), maximize/restore pane (`maximize-2` / `minimize-2`), and sidebar drawer toggle
(`panel-left`), on the centered rail and Sessions workspace (`ui/shell.js`, `ui/screens/sessions.js`,
`ui/session-view.js`), because the current H7 icon set lacks dashboard, chart and pane-window
meanings; using the closest existing kit icons (`patterns`, `highest-first`, `view-covers`,
`layers`) meanwhile.

### Part 2 — The core, the Claude adapter and the stand-ins

The core's sessions, events and commands (§4); the Claude adapter; a stand-in CLI that replays
recorded exchanges (the `initialize` answer, a turn, thinking, tool calls, a subagent, background
work, a permission, a question, an image in a prompt, a rewind, a compaction, an interrupt, a
limit refusal, credits, a `get_usage` answer, an error, an unknown message); a stand-in home
folder with invented transcripts in the observed format. The stand-ins and a test suite over
them are the test command from here on. Measured and written down: Open Questions 11 and 12. The
screen kit (§14) from the agreed prototype, then the session view and the start dialog on this,
its sessions on one profile named in the development settings (the account choice and resume
from history come in part 3); *Open in the real CLI*. A message typed during a turn and *send
now* (§6.3, Open Question 18 for Claude Code).

*Owner checks:* a session on the stand-in home runs a conversation with a permission, a
question, a message queued during a turn and an interrupt without a fault.

#### 4.1 The core

**Job.** Hold every session, account, switch, limit figure and usage row, and every rule about
them, once, for every CLI.

It knows a session as: the CLI, the folder (§6.2), the session's id as the CLI gives it, the
account it runs on and the accounts it ran on before (with the times of each switch), its
model, effort and permission mode, its state (§4.3), its live events while it runs and its
record (§9.1). It knows an account as: the CLI, its id and a name the owner gives (unique per
CLI, §5.1), its profile folder, its latest limit figures with their time, its state, and for a
subscription the plan's monthly price the owner may enter (§9).

The match of an identity to an account: part 3. One watcher: part 7. One reading of an account
at a time: part 5.

**Must not.** Contain anything a CLI names: a flag, a file name, a message type. Those are the
adapter's.

#### 4.2 The adapters

One per CLI, each a module that says (the `agy` column: part 4):

| What | Claude Code |
|---|---|
| How a session starts | `claude -p --input-format stream-json --output-format stream-json --verbose`, `CLAUDE_CONFIG_DIR` set to the profile, in the session's folder |
| How it resumes | the same with `--resume <id>` |
| Permissions and questions | `can_use_tool` control requests (an `AskUserQuestion` call is a question), answered on the pipe; `--permission-prompts host`, the default on 2.1.334 |
| Interrupt | the `interrupt` control request |
| Model, effort, permission mode | `set_model`, the matching slash commands, `set_permission_mode` |
| What the CLI offers: models with their effort levels, permission modes, slash commands (skills and plugins' included), subagents | the `initialize` control answer's `models`, `commands`, `agents`, output styles and `current_permission_mode`; `commands_changed` |
| A message typed during a turn (§6.3) | a user message on the pipe, queued by the CLI and put into the running turn at its next step (a `queued_command` attachment), or run as the next turn when the turn ends first (`queue-operation` in the transcript; measured on interactive sessions, the structured mode in part 2); *send now* as the CLI's own (Open Question 18) |
| Limits in a session | `rate_limit_event` |
| Limits of an account | the `get_usage` control request (`skip_behaviors` set): on the pipe of a session running on the account (Open Question 19), else to `claude -p` in the structured mode with the profile and `--no-session-persistence`, no prompt sent |
| Limits in a terminal session (§11.4) | the status-line input's `rate_limits` |
| Sign-in into a new profile | `claude auth login` with the profile |
| Who is signed in, and the identity (§4.1) | the `initialize` answer's `account` (mail, organization, plan, `stored_login_organization_uuid`); `claude auth status --json` outside a session (`email`, `orgId`). Identity: the organization id (measured equal to the transcripts' on 2.1.334) |
| Who ran a session outside the manager (§9.1) | the transcript's `session-owner` records (organization id; undocumented) |
| What a profile keeps of its own; everything else in the normal folder is linked (§5.2) | `.credentials.json` (the login) and `.claude.json` |
| Background work (§7.1) | `background_tasks_changed`; subagents' messages by `parent_tool_use_id` |
| Rewind | `rewind_files`, `rewind_conversation` |
| Transcripts | the `projects/` JSONL files |
| Whether a session runs elsewhere (§6.1) | the configuration folder's `sessions/<pid>.json` (process id, session id, status; undocumented), with the process alive |
| *Open in the real CLI* | `claude --resume <id>` in a terminal, `CLAUDE_CONFIG_DIR` set |

The flags and files are what research found on Claude Code 2.1.334 and `agy` 1.5.22 (the reports
in the Specs repository's `research/agent-manager/`, removed when the spec was finished and kept
in its history at commit `f522fba`); each is confirmed in the part that builds its adapter, and a
later version that changes one changes only its adapter.

**Must not.** Decide anything: whether to switch, which account, what a figure means. An
adapter that needs a decision raises an event and waits for the core's command.

#### 4.3 The events and the commands

**Events, adapter to core:** what the CLI offers (its models with their effort levels, its
permission modes, its slash commands and subagents, the signed-in account), and a change of
it; message text (streamed); thinking; a tool call, its input and its result; a subagent's own
messages and tool calls, under the call that started it; background work started and ended; an
edit's diff; a plan or step list; a permission request (with the CLI's suggested rules); a
question (with its choices); usage of a turn (tokens per model, cost where the CLI gives it, the
context size); a compaction; the model changed by the CLI (a fallback); the session's title; a
notification of the CLI's own; a limit figure or refusal; a stopping point; the session's id;
an error; the end of the process.

**Commands, core to adapter:** prompt (text, with images and files referenced, where the CLI
takes them), also during a turn; send now a message queued during a turn; answer a question;
allow or deny a permission (with a rule to keep, where the CLI offers one); interrupt; stop a
piece of background work; rewind to an earlier point (files, conversation or both, where the CLI
offers it); change model, effort or permission mode; a slash command from the CLI's own list;
end the process.

The adapter also says which of these its CLI lacks (`agy`'s rewind, so far); the interface then
leaves that control out for its sessions rather than drawing it differently.

**A session's states:** *starting*; *working* (a turn is running); *waiting on the owner* (a
question or permission pending); *idle* (a turn ended); *stopped at a limit*; *ended*; *in the
terminal* (§6.5); *stopped by a restart* (§12). The last three take no commands.

**Why this way.** Every rule then holds for every CLI alike: a stopping point is one event,
whatever the CLI calls it, so the switch (§7) is written once.

#### 6.1 Starting one (the start dialog)

The start dialog: the folder, the CLI, the account, the model, effort and permission mode, and
the first message; or a session to resume, picked from the shared history of that CLI and
folder, as itself or as a copy under a new id (Claude Code's `--fork-session`). Further options,
where the CLI offers them: more folders the session may use (both CLIs' `--add-dir`), a git
worktree of its own (Claude Code's `--worktree`), `agy`'s project. The models, effort levels
and permission modes offered are those the CLI last reported for the chosen account (§5.3). For
an account that has not run a session yet, the dialog starts the CLI on it (a structured-mode
start with no prompt, §4.2) and reads its offer; that process becomes the session when the
owner starts it, the owner's picks set over the pipe, and it ends if the dialog is cancelled or
another account picked. Reason: one start, not one to ask and another to run. How the account is
filled in: part 3.

Rules choose the account only, never the model: the CLIs already set the model per folder and
per session, and a second place would compete. So the dialog's model, effort and permission mode
start as *the CLI's own*, and only a value the owner picks there is passed to the CLI; *the
CLI's own* passes nothing, and the session shows what the CLI reports it chose.

**No trust question.** The manager asks none of its own, and Claude Code's structured mode skips
its trust dialog: a folder the owner starts a session in is trusted, its project settings, hooks
and MCP servers included (§2).

#### 6.3 While it runs

The session view shows what the CLI reports, as the core's events (§4.3): messages, thinking,
tool calls with their input and result, subagents' own work under the call that started each,
edit diffs, plans, compactions; permission requests and questions, answered in place; the
background work still running, each with a stop; the session's title, account, model, effort,
permission mode, context size and the account's limit figures, and a model the CLI changed by
itself, marked. A verbosity control decides how much of the work is shown, per session, its
default a setting; its levels are settled in the concept (§14).

The owner may interrupt a turn, change model, effort and permission mode among those the CLI
offers, rewind to an earlier point (files, conversation or both, where the CLI offers it), and
type a message with images and files referenced (`@`, suggested from the session's folder). The
message box offers the slash commands the CLI reported for this session, its skills and plugins'
commands among them, with their descriptions; a slash command not in that list is refused with a
pointer to *Open in the real CLI*.

**A message typed during a turn** is sent at once and the CLI does with it what it does in a
terminal (Claude Code queues it and puts it into the turn at its next step, or runs it next;
`agy` steers the turn with it; §4.2); the box shows it as queued until the CLI takes it. *Send
now* on a queued message does what each CLI's own key for it does (Open Question 18). A *switch
at next stop* (§7.4) and an automation (§7.7) wait until no message is queued, so a queued
message runs on the account it was typed for. A queued message is never lost and never sent
twice: one the CLI drops from its queue unsent (an interrupt, a switch at a pending question,
*Open in the real CLI*, *Quit*) goes back into the message box, the adapter telling which
(Claude Code's `queue-operation` lines); one a limit refused and the conversation does not hold
is sent on the new account as the first message, in place of *Continue* (Open Question 20).
Reason: the CLIs already decide this, and the same message should not behave differently in the
manager.

Several sessions run at once, each on its own CLI process. Each turn's usage is shown as it
arrives; the figures kept come from the transcripts (§9).

#### 6.4 Sessions started outside the manager

A `claude` or `agy` session the owner runs in a terminal (or any other program) is never
controlled by the manager. Its usage is read from its transcript like every other (§9) and
shown with it; it does not appear among the running sessions. Reason: the manager has no pipe
to it, and guessing at a running process is not worth a wrong state.

#### 6.5 Open in the real CLI

At a stopping point, the button ends the session's process and opens the owner's default
terminal with the CLI resuming the same session on the same account (§4.2). The session shows
*in the terminal* and takes no commands. The terminal's CLI is handed over, not kept: it is not
bound to the manager's life, so *Quit*, a crash or a restart of the manager leaves it running
(§12), and *Quit* does not count it. The terminal starts the CLI, not the manager, so the
manager has no process of its own to watch: whether the session still runs there is §6.1's
running check, the same one logic. *Resume here* takes the session back at once when that
check finds it ended, and otherwise with the warning of §6.1. Reason: one process per session
(§3), and the terminal is the owner's.

#### 6.6 When a session ends

When its process ends: the owner ends it, the CLI exits, or *Quit* (§12). An ended session
stays in the list of the day, then in the history, from which it can be resumed (§6.1).

#### 14 The screen kit

Built from the agreed prototype before the first real screen: the design tokens and the
components. It is the only place styling lives.

#### 12 Failure Behavior (part 2's rows)

| Situation | Behavior | Rationale |
|---|---|---|
| A CLI process exits unexpectedly mid-session | The session shows *ended* with the CLI's last error and a *Resume* button; nothing restarts by itself. | A restart by itself could resume into the same failure, or onto a changed account. |
| A CLI sends a message the adapter does not know (a new version) | Shown in the session as an unknown event, raw, at the fullest verbosity; the session goes on. The health page names the version. | A new message type is usually harmless; hiding it hides a fault, stopping on it stops work. |
| A CLI changes its protocol so the session cannot run | The session ends with the reason and offers *Open in the real CLI*. | The terminal always works; the adapter is mended in the next build. |
| Many sessions at once | Each runs on its own process; nothing is shared but the account. | |

### Part 3 — Claude accounts and profiles

Adding and removing an account through `claude auth` into a profile; the profile's links (§5.2);
the default and folder rules (§6.1, §6.2); the accounts screen; the start dialog's account choice
and resuming from the shared history. Confirmed here: which entries are linked and how, that
Claude Code works with a linked history and setup, how user-scope MCP servers reach a profile,
that `claude auth login` runs through the manager's pipe (Open Questions 3, 4, 13).

*Owner checks:* two accounts each run a session in their own folder; a normal `claude` in a
terminal still runs on its own login and sees both sessions in `/resume`.

#### 4.1 The core: the match of an identity to an account

An adapter reports who is signed in as an identity: the value its CLI gives that tells one
provider account from another (§4.2). The core alone matches an identity to one of its accounts,
by the identity each account's CLI last reported for it, and this one match serves every place
that asks: adding an account (§5.1, the same login added twice), and the account of a session
outside the manager (§9.1).

#### 5.1 Adding an account

The manager has no accounts until the owner adds one, even when a CLI is already signed in on
the PC (the normal login is the normal CLI's, not the manager's). Adding one:

1. The owner picks the CLI and either picks an account another PC already has for that CLI
   (offered from the shared list, §10), which this PC then joins, or gives a new one a name.
2. The manager makes an empty profile folder in its own data folder, links the shared parts
   into it (§5.2), and starts the CLI's own sign-in there (§4.2), which opens the provider's
   page in the browser. The step shows what the CLI prints (a link to open, a request for a
   code) and passes on what the owner types in answer; that is still the CLI's own flow.
   *Cancel* ends the sign-in's process.
3. When the sign-in ends, the manager asks the CLI who is signed in and shows it; the account
   is added. A sign-in that fails or is cancelled leaves no account and removes the folder. If
   the identity matches an account already added (§4.1), the step says so and offers to
   cancel: two profiles of one login would show its limits twice.

The first account of a CLI becomes its default (§6.1). For a subscription the owner may enter
the plan's monthly price (§9.3).

**An account is known by an id** made when it is first added on any PC; a PC that joins it
takes the same id. Rules, limit figures and usage rows name the id, so the name is only a label
the owner may change on any PC; the change is shared like a rule change, the latest winning
(§10). Two PCs that add a new account of one CLI under the same name before they have synced
are joined to one id at the next sync, the earlier made, and the other PC's rows follow it.
Reason: matched by name, a rename on one PC would cut the others' rules loose.

**Removing an account** asks first, and is refused while a session runs on it (the owner ends
or switches those first); it then removes the profile as the invariant on links says; the
account's usage rows stay, under its id and last name. A removed default leaves the CLI with
none until the owner picks one; the start dialog asks meanwhile. Signing out at the provider is
the owner's own step in the CLI, never the manager's.

#### 5.2 What a profile holds and links

A profile holds only what is that account's own: the login the CLI wrote, and the CLI's own
per-account file (Claude Code's `.claude.json`; `agy`'s `conversation_summaries.db`, a SQLite
file that must not be shared because SQLite keeps its journal beside it), as the adapter lists
them (§4.2). Every other entry of the normal CLI folder is a link to its one copy: the
transcripts, settings, memory files, skills, agents, commands, plugins, output styles, the
checkpoints a rewind restores, the task lists, the prompt history, `agy`'s MCP servers, plugins
and projects (`.gemini/config/`), and whatever a later version adds. So a profile sees every
session of the normal CLI and of every other profile, a resumed session keeps its checkpoints
and task list, and the owner's setup is the same everywhere. Reason: a list of what to link goes
stale when a CLI adds a folder; the short list of what is the account's own does not. When a
profile is made, and at each check of the health page (§11.2), an entry found in the normal
folder and not linked in a profile, or in a profile and not in the normal folder, is named and
the link offered. A folder is linked by a directory junction, which needs no administrator
rights on Windows. A single file (Claude Code's `settings.json` and `CLAUDE.md`, `agy`'s
settings) cannot be a junction and is a hard link, which needs no rights either. A hard link is
cut when a CLI replaces the file instead of writing into it; the health page finds that (§11.2)
and offers to restore it, as below. Where part 3 or 4 measures that a CLI always replaces a
file, that file is a symbolic link instead, which needs Windows' developer mode (Open Question
3). Rejected: a symbolic link for every file from the start (developer mode on every PC for what
a hard link may do).

Which entries are each CLI's account's own, and that each CLI works with the rest linked, is
confirmed in the part that builds it (Open Question 3). What cannot be linked is named on the
account's page: user-scope MCP servers of Claude Code live in `.claude.json` beside the account
and are not shared as a whole (Open Question 4).

**What belongs to the account, not the setup.** Some of what a session can use comes with the
signed-in account: Claude's skills and MCP connectors synced from claude.ai, the models the plan
offers, and the sign-ins of MCP servers that sign in, which the CLI keeps with the account's
login (each profile signs in to them once, through the CLI). So two accounts of one CLI may offer
a session different skills, connectors and models. The account's page shows what the CLI
reported for it at its last session; after a switch, the session view names what the new
account lacks that the session had.

**Precedence.** The normal folder is the one copy; a profile never holds a second copy of a
linked entry. Where a CLI replaces a link with a real folder or file (an update that rewrites its
folder), the health page says so (§11.2) and the manager offers to restore the link, moving
nothing the CLI wrote there without the owner's word.

#### 5.3 What the manager keeps per account

Its limit figures read since each window last reset, each with its time and the PC that saw it
(§8): the latest is shown, the earlier ones are what the pace reads (§8.5), and they are
dropped at the window's reset; each window's learned size (§8.6), kept across resets; what the
CLI last offered it (models with their effort levels, permission modes, slash commands), with the
time, for the start and switch dialogs; its state: *ready*, *near the limit* (Open Question 2),
*on credits until …*, *refused until …*, *signed out* (the CLI reports no login); its sessions. A
state ends at the reset it named, by the PC's clock, or at the next figure that reads otherwise.

#### 6.1 Starting one (the account, resume)

The account is filled in by the first that applies:

1. A folder rule for the CLI: the rule of the deepest folder matching the session's folder.
2. The CLI's default account.

The owner may change it in the dialog (rules choose the account only: part 2).

**A rule or default naming an account this PC lacks** does not apply; the next one does, and
the dialog says why. With no account of that CLI, the dialog offers to add one.

**Resuming a session that may be running elsewhere** (a terminal, another program) warns and
starts only on the owner's word: two processes on one session corrupt it. Whether it may be
running is asked of the adapter (§4.2), by the first that applies:

1. The CLI's own record of its running sessions, where it keeps one: the session counts as
   running when a live process holds it. Claude Code keeps one per configuration folder; the
   manager reads each distinct one once (with `sessions/` linked, §5.2, the normal folder's
   serves every profile, unless Open Question 3 finds it per account). Exact, so the warning
   comes only when it is true.
2. Otherwise, or when that record cannot be read (a newer version changed it): the session's
   transcript was written to within the last 10 minutes (a fixed figure). A guess: it misses a
   session idle at its prompt for longer, and warns for one that ended moments ago.

Rejected: no warning (the corruption is silent and lasting); the time check alone for every CLI
(wrong in both directions where an exact record exists).

#### 6.2 Which folder counts

The folder the session started in, for the whole session. A folder inside a git repository is
known by the repository and the path inside it, so it is the same folder on every PC; a folder
outside any repository by its path, on that PC only. The repository is known by the address of
its remote named `origin`, else of its first remote by name, else by the repository's own
folder name; an address is compared by its host and path alone, without scheme, user name or a
closing `.git`, since one PC may clone over HTTPS and another over SSH. A rule for a folder
covers its subfolders; where several match, the deepest folder's wins. Folders are compared as
the system compares them (on Windows without regard to case). A rule for a folder outside any
repository applies only on the PC that made it; the other PCs show it under that PC's name. A
change of directory inside the session changes nothing.

#### 12 Failure Behavior (part 3's rows)

| Situation | Behavior | Rationale |
|---|---|---|
| An account's login is refused (signed out, expired) | The account turns *signed out*; its sessions stop with the CLI's error; the account offers the CLI's own sign-in again into its profile. | Signing in is the CLI's own flow. |
| A profile's link is broken or replaced | The health page and the account say so; the account takes no new session until mended; the manager offers to restore the link, moving nothing without the owner's word. | A session on a broken link would write history where no other account sees it. |

### Part 4 — The `agy` adapter and profiles

ACP, the `agy` profile with the file setting and `--gemini-dir`, its links (all but the login and
`conversation_summaries.db`, which stay per profile); its events in the same session view.
Confirmed here: how ACP reports a limit refusal (Open Question 6), which slash commands ACP takes
(Open Question 11), which sign-in path holds (§4.2), a conversation started on one profile
resumed by id on the other (Open Question 5), background work and projects (Open Questions 15,
16).

*Owner checks:* an `agy` session on each account; a normal `agy` still on its own login.

#### 4.2 The adapters: the `agy` column

The adapter's module, as part 2's table, for `agy`; the paragraph on versions and *Must not*
there hold for it.

| What | `agy` |
|---|---|
| How a session starts | `agy acp --gemini-dir <profile>/.gemini`, `AGY_CLI_FORCE_FILE_TOKEN_STORAGE=1` set, in the session's folder |
| How it resumes | ACP's session load or resume with the id |
| Permissions and questions | ACP permission requests and elicitation forms |
| Interrupt | ACP `session/cancel` |
| Model, effort, permission mode | ACP's per-session model and thinking level |
| What the CLI offers: models with their effort levels, permission modes, slash commands (skills and plugins' included), subagents | `session/new`'s `models`, `modes` and `configOptions` (model, thinking level, mode); `available_commands_update` |
| A message typed during a turn (§6.3) | an ACP prompt during the turn, which steers it; *send now* as the CLI's own (Open Question 18) |
| Limits in a session | none (§8.2) |
| Limits of an account | `agy usage --json` with `USERPROFILE` set to the profile and the file setting |
| Limits in a terminal session (§11.4) | the status-line input's `quota` |
| Sign-in into a new profile | `agy` with `USERPROFILE` set to the profile and the file setting set (proven), or `agy acp --gemini-dir <profile>/.gemini --login` (keeps the real home); part 4 takes the second if it works, else the first |
| Who is signed in, and the identity (§4.1) | `agy usage --json`, `session/new`'s plan tier. Identity: the mail |
| Who ran a session outside the manager (§9.1) | the status-line record (§11.4), from the status-line input's `email` and `plan_tier` (with `product: "antigravity"`) |
| What a profile keeps of its own; everything else in the normal folder is linked (§5.2) | in `.gemini/antigravity-cli/`: `antigravity-oauth-token` (the login) and `conversation_summaries.db`; `.gemini/config/` and the rest linked |
| Background work (§7.1) | not yet known (Open Question 15) |
| Rewind | none known; the view offers none |
| Transcripts | `brain/<id>/.system_generated/logs/transcript.jsonl` and `conversations/` |
| Whether a session runs elsewhere (§6.1) | none known: the transcript's last write (Open Question 14) |
| *Open in the real CLI* | `agy --resume <id>` in a terminal, `USERPROFILE` set to the profile, the file setting set, `HOME` the real home so git and ssh find theirs |

### Part 5 — Limits

§8: the figures from the stream and the usage readings, the refresh and its setting, credits,
the pace, the near-limit mark as Open Question 2 settles it; on the accounts screen and the
session view; the tray (§11.3) and the notifications seam with every notification §11.3 lists,
each with its setting (until here a session *waiting on you* shows in the session list only); a
running session asked for its account's limits on its own pipe (Open Question 19).

*Owner checks:* the figures match each provider's own usage page.

#### 4.1 The core: one reading of an account at a time

A limit reading (§8.2) of an account already in flight serves every session and screen that asks
for it meanwhile; a second is not started.

#### 8.1 One form for every CLI

The core keeps each limit as: the account, the window (Claude: five-hour, weekly, weekly per
model family, credits; `agy`: per model group, five-hour and weekly), used from 0 to 1, the
reset time, its state (allowed, refused, disabled) and the time it was read. An adapter turns
its CLI's figures into this form (Claude Code gives used, `agy` remaining); it is the one place
that conversion lives.

#### 8.2 Where the figures come from

- **A running Claude Code session:** each `rate_limit_event` in its stream; live, and it names
  the limit that refused.
- **A running `agy` session:** ACP carries no limits, so its account's figures are read with
  `agy usage --json` at each stopping point of the session and at a refusal, one reading per
  account at a time (§4.1). It makes no model request.
- **A session in a terminal**, either CLI: the limit figures its status-line input carries,
  recorded by the status-line command when they change (§11.4); live while the owner works
  outside the manager, at no cost.
- **Every account, idle or not:** the CLI's own usage reading with the account's profile
  (§4.2): Claude Code's `get_usage` control request, asked on the pipe of a session running on
  the account where there is one, `agy usage --json`. When the window opens or is refreshed, by
  each account's refresh button, for the CLI's other accounts at a stop at a limit (§7.2), and
  for an account at the reset a *Continue at reset* waits for (§7.3). Two settings: *read when
  the window opens*, on by default; *read every*, off by default, or 15, 30 or 60 minutes. It
  covers accounts with running sessions too, since a session's events name only the windows its
  own answers touched, so a weekly figure could otherwise grow old behind a busy five-hour one.
  Both answers are structured; one that cannot be read (a changed shape) shows the figures as
  old, never as wrong.

The latest figure read wins, whatever its source (§10 for other PCs').

None of these makes a model request or starts a limit window by a request of its own (Open
Question 8 confirms the last for Claude's `get_usage`).

#### 8.3 Near the limit

Whether and when an account is marked *near the limit* is not settled (Open Question 2).
Claude Code's `get_usage` grades each limit itself (`severity`), a candidate source.

#### 8.4 Usage credits

Where Claude Code reports a turn paid from usage credits (`overageStatus` allowed), or its
`get_usage` answer shows credits being spent, the account turns *on credits until <reset>* and a
notification says credits are being spent, with the switch to an account not on credits (its
switch: part 6). Spending them was the owner's choice at Anthropic; the manager only says so.
`agy`'s equivalent, if it has one, is Open Question 9.

#### 8.5 The pace

From the change in an account's used fraction over its recent figures, the manager estimates
when the five-hour window would run out at the present pace, and for the weekly window when it
would be reached or how much would be left at its reset (*resets Thu, ~55% unused*). Only time
with use counts. It is shown as an estimate with the figures it rests on; with fewer than three
figures in the window, nothing is shown. It never notifies and never acts.

#### 11.3 The tray

The tray icon is plain, and amber while something waits on the owner: a pending question or
permission, a session stopped at a limit with nothing queued and no countdown running (one with
*Continue at reset* queued or an automation counting down waits on no one), an account *signed
out*, a failing check. Its menu is settled in the concept (§14) and built in part 9. Reason,
from the router's design: one colour that means *look*, not a palette to learn.

**Notifications**, each kind on or off in Settings, all on by default: a stop at a limit,
credits being spent, a session waiting on the owner, a turn finished, a reminder at a reset, an
automation's countdown (§7.7), a signed-out account, a restart that stopped sessions. *A turn
finished* shows only while the manager's window is not in front.

#### 12 Failure Behavior (part 5's rows)

| Situation | Behavior | Rationale |
|---|---|---|
| A pending question or permission while the owner is away | It stays pending; the session shows *waiting on you*, the tray amber, a notification once. | Only the owner answers. |
| A usage reading's answer cannot be read | The figures stay, shown as old with the reason. | A wrong figure is worse than an old one. |

### Part 6 — Switching

§7 whole, on the figures of part 5: the stopping points, the account order, the dialog, *Switch
and continue*, *switch at next stop*, *Switch all*, *Continue at reset*, the automations with
their countdown and exemption, a queued message at a switch (Open Question 20), a failed resume,
the session's record and the split of usage at the switch; the credits notice's switch (§8.4).
*Most room* uses §8.6's fallback until part 7 learns the windows' sizes.

*Owner checks:* a session stopped at a real limit in ordinary use goes on on the other account
with one click.

#### 7.1 What counts as a stopping point

| Stopping point | Claude Code reports it as | `agy` reports it as |
|---|---|---|
| A turn ended | the turn's `result` | the end of the ACP prompt's turn |
| A limit refused the turn | a `rate_limit_event` with `status: "rejected"` and the turn's error result | not yet known (Open Question 6) |
| A question or permission is pending | a pending `can_use_tool` | a pending permission request or elicitation |

While a turn is working there is none, and none while background work of the session still runs
(a subagent, a background command; §4.2): ending the process would end it. Reason: background
work is never lost to a switch. The session shows what still runs, each with its stop, so the
owner can end it and reach the stopping point at once. A limit refusal with background work
still running becomes a stopping point when that work has ended, most of it refused by the same
limit; *switch at next stop* (§7.4) waits the same way.

#### 7.2 What the switch does

**The account order**, one setting per CLI, orders the other accounts wherever one is picked
for a switch: this dialog, *Switch all* (§7.3) and the automations (§7.7). Its choices: *most
room* (the default: the most room left, §8.6); *my order* (the owner ranks the accounts);
*weekly reset first* (the account whose weekly window resets soonest, so room that would lapse
unused is spent first). An account *refused until* its reset always comes last and cannot be
chosen. At a stop at a limit the CLI's other accounts are read first (§8.2), so the order rests
on figures of that moment, not on ones hours old. Reason: one order in one place, so the
dialog's first choice is what an automation would pick (less the accounts §7.7 leaves out).

The switch dialog lists the other accounts of the session's CLI with their limit figures and
their age, in the account order; an account *refused until* its reset is shown with the reset
and cannot be chosen; one *on credits* is labelled *paid from credits*. It shows the session's
context size, since the first turn after a switch reads the whole conversation again uncached
(§13). The owner picks one.

Then:
1. If a question or permission is pending, it is cancelled (Claude Code: interrupt; `agy`:
   cancel). A question stays shown, and the owner's answer to it goes to the new account as
   the first message. A permission is not answered: the first message is *Continue*, and the
   CLI asks for it again on the new account, where the owner answers it as usual. Reason: an
   allow or deny has no wording of its own, and the CLI's own request carries its exact rule.
2. The CLI process ends cleanly.
3. The CLI starts on the chosen account's profile, in the same folder, resuming the same
   session (§4.2), with the model, effort and permission mode the owner had picked (§6.1).
   Where the new account's offer (§5.3) lacks that model, the switch dialog says so before the
   switch and the session starts with *the CLI's own*; where the CLI refuses it all the same,
   the session starts again with *the CLI's own* and the session view says so. It always shows
   the model the CLI reports, and names the skills and connectors the new account lacks (§5.2).
4. The session view marks the switch: the time, from which account to which, and why (a limit,
   the owner's choice). It stays one session in the manager, its usage split by account at the
   switch (§9.1).

Nothing has to be copied: both profiles see the same history (§5.2). A new account found
refused at the first turn after the switch (its figures were old) is a stop at a limit like
any other (§7.3), not a failed resume.

#### 7.3 At a limit

When a session stops at a limit, the session view and a notification offer the switch, its
main button **Switch and continue**: the switch, then the message *Continue* sent on the new
account, so the cut-off work carries on. A second button switches only. When every other
account of the CLI is refused too, nothing is offered but the earliest reset among all the
CLI's accounts, the session's own included, with its account, *Remind me at reset* (a
notification at that time) and **Continue at reset**: at that reset the manager reads the
account (§8.2) and, once it reads allowed (else at the reset it then names), switches the
session to that account if it is another and sends *Continue*, once, as the owner queued it;
the session shows it, cancelable until then. Reason for the reading: a PC clock ahead of the
provider's, or a reset that comes late, would send *Continue* into a refusal. It is the owner's
act, like *switch at next stop*; a restart of the manager drops it (§12).

**Several sessions stopped at one account's limit**: each offers its own switch, and the
notification also has one **Switch all to <account>**, naming the account the switch dialog
would list first (the account order, §7.2), which does for each stopped session what its main
button does. Sessions on that account that are idle or working are not touched.

#### 7.4 Switch at next stop

While a turn is working, the owner may ask for *switch at next stop* to an account. The
session shows it, cancelable until then. At the next stopping point it is carried out: after a
turn that ended, as a switch only; at a limit, as *Switch and continue*; at a pending question
or permission, as §7.2's first step, the question shown again for the answer. If the chosen
account is refused by then, the switch is not made, the session shows why, and the stop is
handled as if nothing had been queued (an automation applies where it is on). A second
*switch at next stop* replaces the first. A restart of the manager stops the session (§12) and
drops its queued switch.

#### 7.5 A resume that fails

When the CLI fails to resume on the new account (it exits, or the first turn is refused for the
conversation's content, such as Claude's "Invalid signature in thinking block"), the session
view says so and offers: the switch back to the first account (where it has room), a fresh
session in the same folder, or *Open in the real CLI*. Nothing is retried by itself.

#### 7.6 Precedence

- The rules (§6.1) choose only the account a session starts on; a switch never consults them,
  and a rule changed later does not move a running session.
- A switch the owner makes wins over a queued *switch at next stop*, which is then cancelled.
- The owner's own act wins over an automation: a queued *switch at next stop* or *Continue at
  reset* is carried out instead of it, and a switch pressed during a countdown cancels it. A
  queued act that cannot be carried out is dropped, and the stop is handled as if it had not
  been queued.
- Running sessions are not shared between PCs (§10), so each PC shows and switches only its
  own.

#### 7.7 Automations

Two automations, each a setting per CLI, **off by default**:

- **Switch at a limit:** when a session stops at a limit (§7.3), its main button, *Switch and
  continue*, is pressed for the owner, to the first account in the account order (§7.2) that an
  automation may take.
- **Continue at the earliest reset:** when a session stops at a limit and no account is left
  that an automation may take, *Continue at reset* (§7.3) is queued for the owner at once.

**What an automation never takes:** an account *on credits* (§8.4), so no money is spent
unattended; an account whose last offer (§5.3) lacks the session's model, so the work does not
carry on unattended on another model. By hand both stay choices, labelled in the dialog.

**The countdown.** Before an automation acts, the session view and a notification show a
countdown with *Cancel*: for *Switch at a limit* at the stop, for *Continue at the earliest
reset* at the reset, once the account reads allowed (§7.3). Its length is a setting: a fixed
time (30 seconds by default), or a time drawn at random between two figures the owner sets;
either way it is shown. Sessions stopped at one account's limit share one countdown, in the
*Switch all* notification (§7.3); a session stopping at the same limit while it runs joins it.
Cancelled, each session keeps the offer of §7.3 for the owner to press. Times are the clock's:
a reset passed while the PC slept acts at wake, and a countdown whose end passed while it slept
starts over at wake, so an automation is always seen counting down before it acts.

**Per session:** the session view has a switch that exempts that session from the automations;
an exempted session behaves as if they were off. Exempting a session, or turning an automation
off, cancels its running countdown and a *Continue at reset* the automation queued.

**The same rules as by hand.** An automation acts only at a stop at a limit, never at a
finished turn or a pending question; it waits for background work (§7.1) and a queued message
(§6.3) like any switch. A resume that fails (§7.5) is not retried: the automations stop for that
session until the owner sends a message, switches or resumes it. An account found refused at
the first turn after an automatic switch is a new stop at a limit and is marked *refused until*
its reset, so the order moves on and cannot come back to it. The session's record (§9.1) marks
each automatic act as such.

Reason: going on overnight or while away without a click, kept visible and cancelable. The terms
risk of §2 is why both are off until the owner turns them on.

#### 12 Failure Behavior (part 6's rows)

| Situation | Behavior | Rationale |
|---|---|---|
| A switch's resume fails | §7.5; after an automatic switch, the automations stop for that session until the owner acts (§7.7). | A loop of failed resumes on its own would hide the fault. |
| The manager restarts during an automation's countdown or a queued *Continue at reset* | Dropped with the session's other queued acts; the session shows *stopped by a restart*. | A restart ends the session's process; acting on a session that is not running would start one unasked. |
| Every account of the CLI is refused | §7.3: the reset, *Remind me at reset* and *Continue at reset*; the automation of §7.7 where turned on. | There is nowhere to go before the reset. |

### Part 7 — Usage, transcripts and prices

§9: reading the transcripts with the history before the manager, each session's account timeline
and the identities to assign, the status-line command and its record (identities and limit
figures, a file per session) with the one-time import of the owner's old ledger (§11.4), the
core's watcher (§4.1), prices, the usage screens and a session's page; the windows' learned sizes
(§8.6), which *most room* uses from here on (before, its fallback); a Claude figure's placement
(Open Question 21).

*Then:* House-Style's status line changed to hand its input on (in House-Style). The ledger stays
in house-style until this part: the part reads `~/.model-router/accounts.jsonl`'s `agy` lines
once into Agora's record (§11.4) and copies none of `statusline.js`' code; then house-style's
status line is changed to hand its input on and drops its ledger.

*Owner checks:* a day's real use reads right per account, model and folder; sessions run in a
terminal are counted, an `agy` conversation switched between accounts in a terminal included.

#### 4.1 The core: one watcher

The core reads files only when the system reports them changed: the transcripts (§9.1), the
status-line record (§11.4) and the profiles' links (§5.2), through one watcher of the system's
change notifications. At start it rescans each, so a change made while the manager was not
running is still found; when the system reports that it lost notifications for a folder (an
overflow), that folder is rescanned at once. Reason: no reading on a timer where the system
tells, and a cut link shown when it is cut.

#### 8.6 Room left

Used fractions of different windows cannot be compared: a weekly window holds several five-hour
windows' worth, so 1 % of it is more work than 2 % of a five-hour one. So the manager learns each
window's size per account, in API cost (§9.2): between two figures of a window, the cost of the
account's usage rows (§9.1) over the rise of its used fraction; the median of these observations
is the size, kept across resets (§5.3). An account's room left is the smallest remaining size
among the windows the session's model draws on (five-hour, weekly, the weekly of its model
family; for `agy`, its model's group). *Most room* (§7.2) orders by it; while a window's size is
not learned yet, the order falls back to the used fractions, the five-hour window first, then the
weekly one. Reason: comparing fractions does not work reliably. Use outside the CLIs (§9.3)
raises a fraction without a row, which the median dampens.

#### 9.1 What is kept

From the CLIs' transcripts, every session's on the PC (the manager's, those run outside it,
and those from before the manager): per turn or model step the time, session, folder (§6.2),
CLI, model, token counts (input, output, cache read, cache write) and the account. Each model
request is counted once, by the identity its CLI gives it, across every file: Claude Code
writes one line per part of an answer, each repeating the request's usage, and a fork or a
resume copies earlier lines into a new file (measured, research report `review-v0.4.md`, §4.2);
the adapter names the key (Claude Code: the message id and the request id). A subagent's own
transcript belongs to the session that started it and takes that session's account timeline;
the adapter says which file belongs to which session. At the first run the manager reads every
transcript still on the PC in the background; from then on it reads new turns as the core's
watcher reports them written (§4.1), keeping its place in each file, so a restart reads on from
there. Never content.

**The account of a row** is one rule in the core, the same for every CLI: a row takes the
account that held its session at the row's time. Each session has one account timeline (which
account, from when), and a session may change account partway (a switch, or a sign-in changed
in a terminal). The timeline is filled from one source per kind of session:

1. **A session the manager runs:** its own record, which profile its own process ran from when
   to when (§7.2). Exact for those spans, and there it wins over anything below. A span *in the
   terminal* (§6.5) is not the manager's and falls to 2: the owner may sign in to another
   account there.
2. **A session outside the manager** (a terminal, another program, the history before the
   manager): the sign-in identities the adapter reports for that session over time, from the
   one source its CLI has (§4.2): Claude Code's transcript account record (`session-owner`, its
   organization id), `agy`'s status-line record (§11.4, its mail). Each identity is matched to
   an account by the core's one match (§4.1).
3. **An identity no account matches** (an account not added to the manager, or one Claude
   organization holding two of them): listed with its count of sessions, their first and last
   date and the mail where the source names one; the owner assigns it to an account once, on
   that PC.
4. **A session with no identity at all** (an `agy` conversation from before the status-line
   record, or one that never drew a status line): *the normal `agy` login*, which the owner may
   assign to an account once, from a time on.
5. Otherwise *account unknown*, until assigned.

Reason: one timeline and one match, so a rule about accounts is written once, and each CLI
contributes only the one place it says who ran a session. Asking the owner what the files
already say is a question for nothing. Claude Code's status-line input is not used: its
transcript record is the CLI's own, covers the history before the manager, and a second source
for the same fact could disagree.

**Each session's record** is kept beside its rows: start, switches and why, refusals, resumes,
failed resumes, *Open in the real CLI* and back, each with its time; no content. It stays on
the PC.

**An assignment made later** (an identity or the normal `agy` login given an account), or an
account added later whose identity matches earlier sessions, re-attributes that PC's rows it
covers (every row of the identity; the normal `agy` login's from the time it names); the changed
rows are shared as a new change, never by rewriting pushed history (§10).

Kept forever by default; a setting sets a period instead (1, 2 or 5 years), after which a PC's
own rows are deleted, in the shared repository too; git's history keeps them.

#### 9.2 Costs

A row's cost is its tokens at the model's API prices; for a subscription, which has no price per
token, it is what the same use would have cost by API, shown as such. Prices come from
OpenRouter's public model list, fetched at most once a day while the manager runs; a price the
owner edits is marked and never overwritten by a fetch. A cost is kept at the price in force
when the turn was made; a turn from before the first price the manager fetched (the history
read at the first run) is priced at that first price, and shown as such.

**A model with no price** (one the CLI gained before the price list has it, or one the list
never carries): its rows keep their tokens and show *no price yet*, never a guess or another
model's price, and its totals say how many tokens are unpriced. When the list gains it or the
owner enters one, its earlier rows are priced at that first price, and shown as such.

#### 9.3 What is shown

Usage per account, CLI, model, folder, session and PC, over a chosen period, all PCs together,
with the share of input read from the cache per session and per account. For a subscription
whose monthly price the owner entered, its use at API prices per month against that price. A
subscription's use elsewhere (the chat apps, the IDE) has no transcript here: for Claude it
shows as the week's share by surface that `get_usage` reports (Claude Code, chats, other); for
`agy` only as a risen limit figure.

**A session's page**, for a running or ended session: its folder, branch and PC, its record as a
timeline, its tokens and cost per account, its context size and the share read from the cache.

#### 11.4 The status-line command

**Job.** Record, as it happens and on any PC, which account a session outside the manager runs
on, for a CLI whose transcripts do not say (`agy`; §9.1), and the limit figures a session in a
terminal sees, for every CLI (§8.2).

**How.** The manager's program, started with one argument (`agora status-line`), is a command a
CLI's status line runs: either the CLI's `statusLine` setting itself, or the owner's own
status-line script handing its input on to it. It reads the status-line input the CLI passes,
hands it to the adapter of the CLI that sent it, and appends to the record in the manager's data
folder, one small file per session: a line with the time, the CLI, the session id and what the
adapter found, the identity with the plan where its CLI's transcripts name no account (`agy`:
the mail; Claude Code: none, §9.1) and the limit figures. It writes only when what the adapter
found differs from the session file's last line, since a status line is redrawn many times a
turn; one file per session keeps that check to a few bytes. Two redraws at once may append the
same line twice, which is harmless: the core reads changes. The core reads the record as it
reads transcripts, keeping its place (§9.1); a limit figure takes its account from the identity
in the same line, or, for Claude Code, from the session's account timeline (§9.1), placed only
once the session's transcript has been read up to the figure's time and waiting until then: the
record and the transcript reach the core by separate notifications, and after a `/login` in the
terminal a figure of the new account must not land on the old one (Open Question 21). It prints
nothing in the first build (Open Question 10).

**Where the logic is.** The command is a thin entry into the core: the input's meaning is the
adapter's, the record and the match the core's (§4.1). An owner's script that calls it only
hands on its input; it decides nothing and keeps no record of its own. The House-Style status
line (`tools/statusline.js`) is changed to that, its own ledger (`~/.model-router/accounts.jsonl`)
dropped; that change is made in House-Style. It hands on its input for both CLIs, since both
carry limit figures. Its existing lines for `agy` are imported into the record once, at the
first run where the file exists; its lines for Claude Code are not needed.

**Must.** Run without the manager running; return within a few milliseconds; on any fault exit
quietly with nothing printed, so it never costs the status line; find the manager's data folder
through the system's local app-data folder, which a profile's home (§4.2) leaves alone, so a
session opened in the real CLI on a profile still reaches it.

**Must not.** Read anything but its input and its own record: no CLI file, no login, no key;
write anything but its own record; change a CLI's settings. Setting up the status line is the
owner's act: the first run (§11.1) and the health page show the line to add.

**Whether it reaches the manager** is judged by what happens, not by reading settings: a
conversation of that CLI run outside the manager (its own sessions draw no status line) in the
transcripts newer than the record's last line from that CLI, with the manager installed, shows
on the health page as *the status line does not reach the manager*.

#### 12 Failure Behavior (part 7's rows)

| Situation | Behavior | Rationale |
|---|---|---|
| A transcript cannot be read (a new format) | Reading stops for that CLI version and the window says so; when an update reads it, reading goes on from each file's place. | A wrong figure is worse than a missing one. |
| A PC on which the manager did not run for longer than a CLI keeps its transcripts | That gap's history is lost; the manager reads what is still there. | The transcripts are the CLIs', deleted by their own cleanup (Claude Code: 30 days by default). |
| The price list cannot be fetched | The last prices stay, with their age. | A day-old price is better than none. |
| A great deal of usage data | The usage screens stay fast at years of rows (a goal, measured in part 7 against a generated year of heavy use). | Rows are kept forever by default. |

### Part 8 — Sharing between PCs

§10.

*Owner checks:* two PCs show the same usage and rules within one interval.

#### 10 Sharing between PCs

**Job.** Let every PC of the owner's show the usage of all of them, the latest limit figures any
of them read, and one set of rules.

**How.** The owner creates an empty private repository on GitHub once and gives each PC's
manager its address in Settings, with a name for that PC. Each PC is known by an id the manager
makes once; the name is its label. The manager clones the repository into its own data folder
and uses the git sign-in already on the PC. It never creates, changes or deletes anything on
GitHub besides pushing to that repository.

**What is shared**, each PC writing only its own files: its usage rows, figures only; the limit
figures it read per account, with the time read (UTC); its changes to the rules (default
accounts and folder rules), each with the time of its last change and the PC that made it, a
deleted rule kept as a deletion mark; its accounts per CLI as id and name, a rename with its
time and PC, no login. Each shared file carries its format's version; a PC that meets a newer
one reads none of that file, never rewrites it, and asks for the manager to be updated.

**Not shared:** logins and profiles (each PC signs in its own, joining the shared ids, §5.1);
running sessions and their records; the status-line record (§11.4) and the identities assigned
(§9.1), which stay on the PC like the transcripts they explain; the settings.

**When.** Each PC pulls every 5 minutes (a setting: 1, 5, 15 or 60), at start and when the
window opens, and pushes at the same times when it has something new. Another PC's figures are
shown with their age. Goal, measured in part 8 against a generated year of heavy use from three
PCs: a sync stays quick and the repository small enough to clone in a minute.

**Precedence.** For a limit figure, the latest read wins, whichever PC read it (by the PCs'
clocks, §13). For a rule or an account's name, the latest change; at the same time, the PC
with the lower id. Usage rows never compete.

**Must not.** Write content or secrets to the repository; write another PC's files; force-push
or rewrite pushed history; hold up a session while syncing.

#### 12 Failure Behavior (part 8's rows)

| Situation | Behavior | Rationale |
|---|---|---|
| The shared repository cannot be reached, or a push is refused | The manager works on; it tries again at the next interval; after a day without a sync (a fixed figure) the window shows the reason. Nothing is force-pushed. | Sharing must never stop a session. |
| A shared file in a newer format | Not read, never rewritten; the window asks for an update on this PC. | An older manager must not misread or overwrite a newer one's data. |
| Two PCs change the same rule between syncs | The later change wins (§10); the Rules show which PC changed it last. | Rules change rarely; a merge dialog costs more than it saves. |

### Part 9 — The whole program

Settings completed, the health page, the tray's menu, the first-run steps, start at sign-in,
*Quit*, a restart after a crash (§12), the conversion of the manager's own data at an update.

*Owner checks:* the first run on a clean Windows user profile; then daily use.

#### 11.1 The first run

A page of steps:
1. **Sharing** (may be skipped): this PC's name and the repository's address (§10), first so a
   joining PC learns the others' accounts and rules.
2. **The CLIs:** the manager finds `claude` and `agy` on the PC and shows their versions; one
   not found is shown with how to install it, and its accounts wait.
3. **The first account** (§5.1).
4. **The status line** (may be skipped), for each CLI whose adapter reads a status-line record
   (`agy` in the first build): the line to add to its settings, and whether it reaches the
   manager yet (§11.4).

Reading the transcripts already on the PC starts on its own (§9.1). Nothing in the CLIs'
settings is changed by the manager: step 4 shows a line for the owner to add.

#### 11.2 The health page

At the top of Settings, a page of checks that make no model request: each CLI found and its
version, and a version not seen before (its protocol may have changed, §13); each profile's
links intact, and no entry found in only one of the normal folder and a profile (§5.2); each
account still signed in; the running-session record readable (§6.1); the transcript reader's
state; the status line reaching the manager (§11.4); the last sync; the price list's age. The
checks run at start, when the window opens and when Settings opens; a link cut or replaced is
found when it happens, by the core's watcher (§4.1). A failing check marks Settings and turns
the tray amber.

#### 12 Failure Behavior (part 9's rows)

| Situation | Behavior | Rationale |
|---|---|---|
| The manager crashes or is ended | Its CLI processes end with it (they are its children, bound to it); one handed to a terminal (§6.5) is not and runs on. At the next start the sessions that were running show *stopped by a restart*, each with *Resume*, and those *in the terminal* stay so. A turn running at the crash is lost as far as the CLI had not written it. | A CLI left without its pipe cannot be answered; one process per session must hold after a restart too. Rejected: a watcher restarting the manager, which the router needed to keep requests flowing and which cannot save a running session. |
| *Quit* while sessions run | Asks first, naming how many (*Quit and end 3 sessions*), and ends them as an interrupt does, so each turn is recorded. Sessions *in the terminal* are not counted and not ended. | Undo cannot reach an ended process; the terminal is the owner's. |
| The manager is updated and its own data's format changed | Converted at the first start after a copy of the old data is kept beside it; a failed conversion restores the copy and says so. | Years of figures must survive an update. |

### Later

Each its own part: API keys and budgets; a second CLI family (Codex); other systems; inspect live subagent work from the background-work popover (richer live subagent stream/tool inspection beyond the jump-to-card link).

---

## Done
