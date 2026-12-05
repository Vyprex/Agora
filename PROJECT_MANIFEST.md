# Agora — Project Manifest

**State:** not built yet — no code; the plan is `STATUS.md § Next`, the concept (part 1) first.

---

## What a source comment may say

The code is read by people and sessions that have none of these documents, so a
comment explains **the code** and nothing about the people around it.

**A comment carries:** what the thing does and **why it is that way** (above all the
reason invisible in the code); the trap it exists to prevent; an alternative that was
tried and failed, when re-trying it is the likely mistake; what the code costs, when
that cost is the reason for its shape.

**A comment never carries:** *who* (no "the owner", no "we agreed", no names, no
attribution); *when* (no dates, no "recently", no round numbers); quotations of
anything anyone said; anything bound to one device, network or account (paths off
the project, device names and ids, mail addresses), a secret, or real content. The
reason stays; only its provenance moves. This rule applies to `README.md` and this
file too — and, as they sit beside it, to `STATUS.md`, `DEVELOPMENT.md` and
`AGENTS.md`. The one licence the working documents keep is
dates and Round numbers: those are the project's own history, not anyone's personal
detail.

---

## Environment

| Piece | Version | Notes |
|---|---|---|
| Rust | 1.99.1 | toolchain `stable-x86_64-pc-windows-msvc`, through rustup 1.29.3; the manager is one Rust program (*Design decisions*, Rust and Tauri) |
| Cargo | 1.99.1 | with the toolchain |
| Node | 24.20.0 | npm 11.19.0; serves the concept (the kit copy's `tools/serve.mjs`) and runs the UI suite |
| `@playwright/test` | 1.65.2 | UI regression suite over the prototype and, from part 2, the manager's window; drives the installed desktop Chrome (`channel: 'chrome'`, or `CHROME` env override) with no bundled browser download |
| WebView2 Runtime | 158.0.4370.45 | evergreen; where Tauri draws the window on Windows |
| House kit | H7 | copied word for word into `ui/house-kit/` (house-style commit 8108863, stamp in `ui/house-kit.from`); Lucide 1.56.0 comes with it |
| Claude Code | 2.1.334 | not a dependency: a CLI the manager runs, unmodified; the version the adapter's research was done on |
| `agy` (Antigravity CLI) | 1.5.22 | as Claude Code above |

Each library and outside service joins this table with the part that needs it, with its exact
version and reason: Tauri with part 2, OpenRouter's public model list with part 7 (its published
limits measured then), the shared GitHub repository with part 8.

---

## Package tree

- `ui/` — the desktop web interface and Part 1 prototype (served by `ui/house-kit/tools/serve.mjs 0`
  at `/index.html`):
  - `ui/index.html`, `ui/app.js`, `ui/agora.css` — entry page, router, pop-out window bridge, live
    countdown ticker and Agora's own part styles (built on house-kit tokens without restyling kit
    parts).
  - `ui/data.js` — single switch choosing invented (`ui/proto/`) vs live data (part 2).
  - `ui/format.js`, `ui/markdown.js`, `ui/reorder.js`, `ui/shell.js` — English number/time
    formatting and four global transcript presets, safe Markdown renderer (headings, lists, GFM
    tables, blockquotes, syntax-highlighted copyable code blocks), shared pointer-driven FLIP
    reorder animation helper, and the calm 60 px house top-bar shell with Quick Jump dialog
    (`Ctrl+K`), Keyboard shortcuts dialog (`?`), New section dialog, and Quit dialog.
  - `ui/workspace.js`, `ui/session-view.js`, `ui/screens/sessions.js` — Screen 1: strict 2×2
    (`/4`) spatial snapped tiling split tree with layout presets (`Alt+1..4`), empty slots, and
    no explicit pane focus; resizable (220–420 px) smooth-sliding live Sessions drawer (omitting
    ended sessions except failed resumes) with collapse button left of "Sessions" in the drawer
    header and left-edge middle proximity reveal button (with subtle attention dot when collapsed),
    CLI filter, `By status` / `By project` grouping, `Pinned` and custom sections, smooth
    pointer-driven FLIP reorder (preserving seamless drag-out to the 2×2 workspace canvas) and
    `Shift+↑/↓` keyboard reorder, Customize view popover (grouping, Comfortable/Compact density,
    Focused/Wide reading width, layouts, new section, shortcuts), and right-click / `⋮` row context
    menu; and the unified Session view with full-width inline title rename (keeping start of long
    names visible), strictly session-specific Title menu (with global Transcript view presets and
    live toggles in Settings under `ui.transcript`), resizable (220–420 px, double-click reset to
    288 px), collapsible & FLIP-reorderable right Session Inspector (left drag grip + `Shift+↑/↓`,
    docked on wide panes and slide-over with backdrop on narrow panes via `@container`), Full
    Context Overview dialog, grouped exploratory tool timelines, per-turn changed-files pills,
    sticky auto-scroll with Jump-to-latest, zero-DOM-mutation Find, right-edge prompt jump rail,
    and compact 1-row auto-growing composer (`36–160 px`).
  - `ui/popout.html`, `ui/popout.js` — standalone pop-out window host synchronized with the main
    workspace so any session can detach to its own window and dock back.
  - `ui/proto/data.js`, `ui/proto/bar.js` — single invented dataset (§14) and slim collapsible
    prototype bar outside the app (state switcher, accounts-only Windows tray menu preview, and
    reset), gated by `isPrototype`.
  - `ui/house-kit/` — verbatim copy of the H7 house kit (*The interface*).
- `package.json`, `package-lock.json`, `playwright.config.mjs`, `tests/` — the Playwright UI suite
  and runner over the prototype (drives installed Chrome with no bundled browser download):
  - `tests/run.mjs` — unified test command: boots an ephemeral `serve.mjs 0` on loopback, runs
    house-style `tokens.mjs` and `align.mjs` unchanged (requiring a `<n> tokens compared` /
    `<n> pairs compared` line with `n > 0`), then runs the Playwright suite against that server
    and stops it cleanly.
  - `tests/helpers.mjs` — shared page-error collector, animation-frame wait helper, human-paced
    typing helper, and workspace navigation helpers.
  - `tests/screen1-state.spec.js`, `tests/screen1-content.spec.js`, `tests/screen1-layout.spec.js`
    — committed Screen 1 regression specs using semantic locators, post-action waits, and paced
    input across state guards, multi-queue, switching, subagents, diffs, Markdown, Find, narrow
    2×2 layouts, composer autocomplete, keyboard/ARIA hygiene, and synchronized pop-out windows.

Core and adapter trees grow from part 2.

---

## Architecture rules

*The owner* in the rules below is the one person Agora is for: the person whose accounts (several
subscriptions at each provider: two Claude, two Google), PCs and sessions it manages.

**Principles.**

- One person's own accounts, on their own PCs. No one else's sessions, no network service.
- The CLIs run unmodified, signed in by their own flows. The manager never reads, copies,
  stores or swaps a login.
- A normal `claude` or `agy` session outside the manager is never changed by it: the same
  login, the same settings, the transcripts where they were.
- A switch between accounts is the owner's act, or an automation the owner turned on: the
  manager offers the switch; it makes one by itself only where the owner turned that on (off
  by default), after a countdown the owner can cancel (*7.7 Automations*).
- Figures, never content: what the manager keeps of a session is its numbers and its record
  (start, switches, refusals, *9.1 What is kept*); what the session said is shown live and read
  back from the CLI's transcript, never stored by the manager.
- One central core holds every rule; each CLI is a thin adapter.

**Invariants.** Every part keeps these.

- **The CLIs run unmodified, with their own arguments and environment only.** The manager adds
  flags and variables the CLI documents, lists in its help or names in its changelog (the
  profile folder, the session to resume, the protocol; `agy`'s file setting is of the last
  kind, *Known platform limits*), and the system's own home-folder variables where a CLI has no
  other way to be pointed at a profile (`agy`'s `USERPROFILE` outside ACP, *4.2 The adapters*);
  never a patched binary, an injected library or a changed request. Both providers' terms
  forbid a modified runtime.
- **A login is never touched.** The manager never reads, copies, moves, stores or deletes a
  CLI's login file or keyring entry, never puts one in an environment variable, and never signs
  a CLI in or out except by starting that CLI's own sign-in or sign-out for the owner. Both
  providers forbid a program holding or intermediating the login.
- **The normal CLIs are left as they are.** The manager never changes the login, settings or
  folders a `claude` or `agy` started outside it uses. What a manager session's CLI itself
  writes into the shared setup (an "always allow", a `/config` change) lands there as in a
  normal session; that is the CLI's act, and the owner knows it. The status line is the owner's:
  the manager never sets it; its status-line command (*11.4 The status-line command*) runs only
  where the owner put it.
- **Transcripts are never changed, moved or deleted.** The manager reads them; a profile links
  to them.
- **A link is never followed by a delete.** Removing an account or a profile removes the
  profile's own files and the links themselves, never what a link points to. A delete through a
  link would erase the owner's whole history.
- **Only the CLIs make model requests.** The manager sends none; reading an account's limits
  uses the CLI's own usage reading, which makes no model request (*8.2 Where the figures come
  from*).
- **A switch is the owner's act or an automation the owner turned on.** Nothing moves a
  session to another account unless the owner pressed it, queued it (*7.4 Switch at next stop*)
  or turned on an automation (*7.7 Automations*); a queued switch and an automation are
  cancelable until they act, and an automation acts only after its countdown.
- **A session runs on one process at a time.** The manager never lets two CLI processes resume
  the same session at once (a switch ends the first before starting the second; *Open in the
  real CLI* hands the session over, *6.5 Open in the real CLI*). Two writers to one transcript
  corrupt it.
- **No conversation content is kept.** The manager keeps figures and each session's record
  (*9.1 What is kept*). The events a running session streams (*4.3 The events and the
  commands*) are held in memory while it runs and dropped when it ends; what a session shows
  later is read again from its transcript, never copied into the manager's data.
- **Nothing in the shared repository is secret or content**: figures, limit figures, rules and
  account ids and names only. A PC writes only its own files and never rewrites pushed history.
- **Nothing listens beyond the PC.** The manager talks to its CLIs over their pipes and opens
  no port.
- **All session, account, switch, limit and usage logic is in the core.** An adapter only
  translates its CLI's protocol and files into the core's events and back (*4.2 The adapters*).

**Extensibility.**

- **A CLI is a module** (*4.2 The adapters*): how it starts and resumes, its protocol, how it
  signs in into a profile and what a profile links, how its limits are read, where its
  transcripts are and how they read. Nothing outside the module names a CLI. A CLI that speaks
  ACP (Gemini CLI, others) reuses the generic ACP part `agy` uses; one with its own protocol
  (Codex's `app-server`, with `CODEX_HOME` for a profile) gets its own thin module.
- **API keys** are an account whose login is a key rather than a CLI's sign-in. A key has to be
  held by the manager and given to the CLI, so it comes with an encrypted secrets file whose key
  is in the system's credential store, a seam of its own; budgets per key come with it. A key's
  identity (*4.1 The core*, the match) is a short fingerprint of it, never the key; where a
  CLI's transcripts do not name the key a session ran on, its adapter takes it from the
  status-line command (*11.4 The status-line command*), the same path `agy`'s accounts take.
- **The systems**: the tray, notifications, start at sign-in, links, opening a terminal and the
  credential store each behind one seam, so another system replaces only them.

### The interface

**House interface:** up to H7

The interface follows the house interface (`../../house-style/interface/INTERFACE.md`), desktop
form: its look, which control is for what, the parts every app has. Only what the project adds
is its own, and any departure is named here with its reason.

**The prototype.** Before any interface is built, a clickable prototype covers the whole app on
invented data in realistic amounts, kept in one place and never the owner's own, so it is
committed like code (what it covers: `STATUS.md § Next`, part 1). It is made of the house kit's
parts, from the project's copy in `ui/house-kit/`, and what the kit lacks is asked for as rule
14 says. It is agreed with the owner screen by screen, and the agreed prototype is the
specification the interface Rounds build. The interface is a web page in a desktop window, so
the prototype is that interface, in its own technology: its invented data and its switches in
one `proto/` folder beside the screens, and one place choosing invented or real data, so nothing
is built twice. That same switch gates every mock timer, prototype switcher, and unbacked section
or shortcut so none runs in the live app. Every change to it is committed and pushed as it is
made, so any version the owner saw can be got back, and a screen the owner agrees gets its
§ Done line; it is never in the git-ignored folder and never a published page (rule 4). The
owner opens it in the desktop browser, by the one command in `DEVELOPMENT.md`, *Checking the
concept*. Where a screen's look or arrangement is a matter of taste, two or three variants are
built side by side, switched in the prototype bar outside the app (a kit part; the project's own
until the kit has it) beside the screen's states — empty, full, an error; once the owner
chooses, the others are removed, so the kit holds only what the agreed screens use.

**The screen kit** is built from the agreed prototype before the first real screen: the design
tokens and the components. It is the only place styling lives.

**Rules for every Round.**

- Every screen is assembled from the kit, never given its own way of showing or editing.
- The same kind of thing is shown by the same part everywhere it appears, a picker included.
- The session view is the same for every CLI: an adapter never brings a part of its own.
- The project's interface rules are written and numbered from the first agreed screen; every
  remark of the owner's that holds beyond one screen becomes one, or a candidate for the house
  interface.
- What the kit lacks is added to the kit first, as a reusable part, then used.
- A screen is done when it matches the agreed prototype; nothing ships as "good enough".
- A change to a screen — including one real data forces — is made in the prototype first and
  agreed by the owner there, then in the app. A difference found between the prototype and the
  app is mended in the Round that finds it, never left standing.

Reason, to keep with it: screens built each as the smallest thing that shows their feature end
up with as many ways of editing as features, and get rebuilt in a clean-up at the end. A
prototype drawn with parts of its own is rebuilt once the kit comes, and one change made in the
app alone leaves the prototype behind for good.

### Own parts & reusable code

- **Snapped tiling workspace, live Sessions drawer & pop-out host** (`ui/workspace.js`,
  `ui/screens/sessions.js`, `ui/reorder.js`, `ui/popout.html`, `ui/popout.js`, `ui/agora.css`):
  strict 2×2 (`/4`) spatial binary split tree with `Alt+1..4` layout presets (full, halves, and
  corners only — at most one row split and one column split per path; `2×2` grid inner splitters
  lock together into a single aligned crosshair during drag and resize; auto-splits created via
  `Ctrl+Click` / *Open in split* in the Sessions drawer collapse back to restore the sibling's
  prior size when hidden, while deliberately dragged/resized layouts leave an empty slot so
  siblings stay steady, returning to the empty canvas with *New session* only when the last session
  closes; no explicit pane focus — clicking a drawer row switches the active session in 1-pane
  mode, fills an empty slot in multi-pane mode, hides an already-open session on plain click in
  multi-pane mode or on `Ctrl+Click` in any mode including 1-pane (leaving an empty slot for
  deliberate layouts, collapsing an auto-split, or returning to the empty canvas when the last
  session hides — enabling 2-click drawer swapping and symmetric `Ctrl+Click` toggling), pulses an
  already-open pane on plain click in 1-pane mode, and leaves
  occupied multi-pane layouts steady on clicks to unopened sessions (use `Ctrl+Click`, *Open in
  split*, or drag onto a pane/edge to split or replace), clamped draggable dividers with quiet-when-default
  double-click equalize, maximize/restore beside hide), resizable (220–420 px, quiet-when-default
  double-click reset to 276 px) smooth-sliding live Sessions drawer with collapse button left of
  "Sessions" in the drawer header and left-edge middle proximity reveal button (revealed within
  `56 px` horizontally and `±72 px` vertically of the button, or keyboard `:focus-visible`, showing
  a subtle attention dot when collapsed; `Ctrl+B`
  still toggles), CLI filter with per-CLI live counts (`.hk-count`), `By status` / `By project`
  grouping, `Pinned` and custom sections, smooth pointer-driven lifted floating-card FLIP reorder
  (pointer-position hit-testing against untransformed layout midpoints) with clean recessed
  placeholders (preserving seamless cursor-following drag-out to the 2×2 canvas) and `Shift+↑/↓`
  keyboard reorder plus `R`/`P`/`U` row shortcuts with focus restoration (using a stretched
  sibling row-hit button so row actions are never nested inside `role="button"`), Customize view
  popover (grouping, density, reading
  width, layouts, new section, shortcuts), right-click / `⋮` context menus across session rows
  (switch/open/hide, open in split, inline rename, pin, unread, `Section` flyout submenu,
  pop-out/dock, fork, end) and drawer group
  headers (inline section rename, collapse/expand, reorder, new/delete section), clean `2×2 grid`
  hairline drop blueprint, and standalone synchronized pop-out windows (sharing live composer
  drafts/attachments, theme/motion, focus/caret preservation, and opener disconnect recovery).
- **Session view, Inspector, Markdown renderer, Find & jump rail** (`ui/session-view.js`,
  `ui/markdown.js`, `ui/format.js`, `ui/reorder.js`, `ui/agora.css`): single-line pane bar
  (content-sized inline click-to-rename title that temporarily hides other header controls, grows
  with its text from `96 px` up to the header width, and keeps `scrollLeft = 0`, session-specific
  Title menu with a stay-open `Section` flyout submenu and global Transcript view presets and live
  toggles in Settings under `ui.transcript`, clickable account/quota chip opening live window bars,
  clock-anchored reset countdowns, pace, switch and terminal handoff, Find, Inspector toggle,
  Maximize, Hide; narrow-pane `@container` truncation keeps every action inside the bar), resizable
  (220–420 px left-edge handle, quiet-when-default double-click reset to 288 px, shared across
  panes), smoothly animated collapsible (`inert` wrapper matching the drawer) and pointer-FLIP
  lifted-card (pointer-position hit-testing against untransformed layout midpoints) / `Shift+↑/↓`
  reorderable right Session Inspector (Environment, Context, Session stats, Changed files opening
  a Diff review dialog with file tabs, a two-row non-wrapping toolbar (path + stats + `Path`/`Copy`
  above `Combined`/`Edit 1..N` + *Show in chat*/`Wrap`), and combined net diff + per-edit
  switches, Plan & background; docked on wide panes
  and slide-over with fading backdrop on narrow panes, plus Full Context Overview dialog),
  uniform clickable count-only background-work pill bar grouped by kind (each pill shows only
  pulse dot + count/kind and opens a popover with task labels, live timers, **Show** jump for
  subagent cards, and per-task **Stop**), safe Markdown renderer with
  syntax-highlighted copyable/wrappable code blocks, conversation stream aligned to the composer
  via measured scrollbar-gutter padding (`--ag-sb-w`) with grouped exploratory tool timelines, diff
  line numbers, per-turn changed-files pills, Claude-Code-style user-prompt rewind (reverts before
  the prompt and restores its text to the composer), sticky auto-scroll with Jump-to-latest,
  zero-DOM-mutation Find via CSS Custom Highlights (`CSS.highlights` + `::highlight(...)`, preserving
  spaces in non-empty queries), right-edge user-message jump rail, popover-preserving re-render
  wrapper (`withPreservedPopover`), and compact 1-row auto-growing composer (`36–160 px`) with
  floating caret-aware slash/`@` autocomplete (`↑`/`↓`, `Tab` autocomplete only, `Enter` accepting
  and sending slash commands while inserting `@` files without sending, and extracting `@`
  references into `files`),
  clipboard image paste with thumbnails, IME composition guards across text inputs, keyboard-focused
  pane targeting and `Escape` dismissal with `inert`/focus return for narrow slide-over Inspectors,
  a merged Model & Effort stay-open popover (compact model list with right-aligned accent checkmark
  and digit shortcuts, hairline divider, and an `Effort` row opening a side flyout submenu with
  per-model effort levels, automatic step-down fallback, and CLI fallback warning note) and
  permission mode selector, identical across CLIs with adapter-lacked controls omitted.
- **Prototype bar, global search & tray menu preview** (`ui/proto/bar.js`, `ui/shell.js`,
  `ui/agora.css`): house `Top bar` (60 px) with centered global search pill (`Ctrl+K` / `/`)
  opening the Quick Jump dialog, alongside a slim collapsible out-of-app prototype bar gated by
  `isPrototype` (whose collapsed pill docks clear of the search bar beside the right-end icons) for
  switching screen states, opening the accounts-only Windows tray menu preview, and resetting
  prototype data (local until the house kit's prototype bar arrives).

---

## Known platform limits

- **Claude Code's control protocol is the Agent SDK's wire format, not a documented interface**,
  and may change with any version. The Claude adapter stays thin, its recorded exchanges are
  test fixtures, and a new Claude Code version is checked against them (`STATUS.md § Next`).
- **`agy`'s login per profile rests on an undocumented setting**
  (`AGY_CLI_FORCE_FILE_TOKEN_STORAGE`), named in its changelog only as a fallback. If Google
  removes it, `agy` keeps one login per Windows user, and its accounts can only take turns: the
  switch then becomes the CLI's own sign-out and sign-in, by the owner, with one `agy` account
  usable at a time. The risk is accepted: a quiet removal is unlikely.
- **`agy` outside ACP is pointed at a profile only through `USERPROFILE`** (`--gemini-dir` is
  an option of `agy acp` alone, 1.5.22): in *Open in the real CLI* every tool the agent runs
  that finds the home folder through it (npm, Python, Windows' OpenSSH) sees the profile;
  `HOME` set to the real home helps only git and the MSYS tools. The manager's own sessions run
  over ACP and are not affected.
- **The first turn after a switch reads the whole conversation again uncached** (the prompt
  cache is kept per organization): billed as a cache write of everything, at the full time.
  Thinking blocks are signed per conversation; a resume on another account may be refused for
  them (*7.5 A resume that fails*).
- **A turn in progress cannot move to another account**; only a stopping point can.
- **ACP carries no limits**; an `agy` session's figures are as fresh as its last stopping point.
- **Claude Code's `get_usage` answer is part of the undocumented control protocol**, its shape
  called experimental in the CLI's own source; a change of it shows the figures as old until the
  adapter is mended.
- **Claude Code's structured mode skips its workspace trust dialog**, so a repository's project
  settings, hooks and MCP servers run in the first session there unasked (*6.1 Starting one*);
  and it ignores a settings file that fails validation without a word.
- **Some of a session's skills, connectors and models come with the account** (*5.2 What a
  profile holds and links*), so a switch can take them away; MCP servers that sign in are signed
  in per profile.
- **Claude Code's record of its running sessions is undocumented**: a version that changes it
  drops the resume warning to the time check (*6.1 Starting one*) until the adapter is mended;
  the health page names it.
- **Transcripts are the CLIs' own, undocumented files**: they may change with any version, they
  name the signed-in account rather than the one that paid, and the CLIs delete them after
  their cleanup period.
- **An `agy` conversation outside the manager is known by account only while a status line is
  drawn** (*11.4 The status-line command*): a headless run, a PC whose status line does not call
  the command, and the time before it was set up fall back to *the normal `agy` login* (*9.1
  What is kept*).
- **A slash command that needs the terminal** (`/login`, the full-screen menus) does not work in
  the structured modes; *Open in the real CLI* covers it.
- **Another PC's figures are as old as the last sync**; limit figures from two PCs are ordered by
  their clocks.
- **A subscription's use outside the CLIs** (the chat apps) shows only as a risen limit figure.

---

## Non-goals

- Routing requests, or several providers in one session: the wrapper's reason is to leave the
  CLIs' requests alone, and the mix is not needed.
- Moving a turn in progress (a hot swap), or handing a session over as a summary.
- Switching by itself unless the owner turned it on, or without a visible countdown the owner
  can cancel (*7.7 Automations*).
- An embedded terminal: *Open in the real CLI* uses the owner's own.
- Controlling sessions started outside the manager.
- Changing the normal CLIs' logins, settings or folders.
- A list of models, modes or commands of the manager's own; a trust check of its own.
- Other people's accounts or sessions; a network service; a public release, for now.
- In the first build: other CLIs, API keys, budgets.
- A forecast that acts: the pace is shown, never acted on.

---

## Design decisions

The research reports named below (`cli-surface.md`, `review-v0.4.md`) were in the Specs
repository's `research/agent-manager/`, removed when the spec was finished and kept in its
history at commit `f522fba`. A section named in italics with a number (*7.7 Automations*) is
the plan's, in `STATUS.md § Next`, until the part that builds it moves it here.

- **The name is Agora** (the Greek square where everything gathers: every agent, account and
  limit in one window); the program's command is `agora`, its data folder `Agora`.
- **A wrapper that runs the providers' own CLIs, not a router.** The CLIs' terms allow a
  personal program running the unmodified binary with the user's own login (Anthropic's legal
  page: it does not prevent "an end user from signing in to the unmodified Claude Code binary
  with their own Claude subscription"; Antigravity's terms, section 6 since 2026-12-01:
  "running the unmodified Antigravity harness through its supported interfaces … including
  wrapping it with a third-party UI"). Both forbid a program holding or intermediating the
  logins, which a router does. Rejected: the router, an earlier design between Claude Code and
  the providers that held the subscription logins and put one on each request (account risk
  under the providers' terms; Google subscriptions excluded by its own rules). A wrapper running
  the CLIs does neither. Mixing providers in one session, the router's costliest part, is given
  up (*Non-goals*).
- **First build: Claude Code and `agy` on subscriptions.** Other CLIs and API keys are built for
  (*Architecture rules*, Extensibility) but not built. They are the accounts the owner holds.
- **The manager draws its own interface for every session; the CLIs run in their structured
  modes, not in an embedded terminal.** An *Open in the real CLI* button resumes the session in
  the owner's terminal for what the interface does not cover. The aim is one clean interface
  that looks the same whatever CLI runs behind it, with usage, commands and verbosity of its
  own. A terminal inside the window shows each CLI's own screen, so nothing could be drawn
  alike, and it adds a terminal emulator for no gain.
- **Claude Code is driven as its binary: `claude -p` with `stream-json` input and output and its
  control messages.** It is what the terms allow on a subscription, and it carries everything
  the interface needs: messages, thinking, tool calls, permission requests and questions
  (answered over the same pipe), interrupt, model changes, limit events. Rejected: the Agent SDK
  (the product the terms restrict on a subscription, and a Python or Node runtime beside a Rust
  program, while it only starts the same binary over the same protocol); an ACP adapter for
  Claude (built on the SDK). The cost: the control protocol is the SDK's wire format, not a
  documented interface (*Known platform limits*).
- **`agy` is driven over ACP (`agy acp`).** Its headless `stream-json` mode cannot answer a
  permission or a question, and ends on a slash command. ACP can, is the interface Google's
  terms name, and is an open protocol other CLIs speak.
- **The core's events and commands are the manager's own, shaped like ACP's.** ACP has no
  usage, quota or limit messages, which are the manager's reason for being, and Claude Code
  does not speak it. Shaped like ACP, a later CLI that speaks ACP needs only the generic ACP
  adapter `agy` already needs.
- **No hooks in the CLIs.** Every stopping point and every figure the manager needs arrives in
  the session's own stream; hooks would change the owner's CLI settings for nothing.
- **The manager keeps no list of models, effort levels, permission modes or slash commands:
  each CLI reports its own at the start of a session, for the account signed in** (research
  report `cli-surface.md`, *4.2 The adapters*). A model, command or skill the CLI gains is in
  the manager at once, with no manager update; a list kept by hand goes stale and differs per
  account and plan.
- **An account is a profile folder per CLI holding only that account's own files (its login and
  the CLI's per-account file), made by the CLI's own sign-in; every other entry of the normal
  CLI folder is linked to its one copy.** The manager starts with no accounts. The aim: the
  manager never changes what a normal session uses, the transcripts stay where they are, every
  account sees every session. Linked history is what lets a session resume on the other account
  with nothing copied. Linking all but the account's own, rather than a list of what to link,
  keeps up when a CLI adds a folder. Rejected: a full folder per account (splits settings,
  skills and history); copying a transcript at a switch (two copies drift, usage counted
  twice); swapping the login file in one folder (the manager would handle logins, which the
  terms forbid, and two accounts could never run at once).
- **A switch happens only at a stopping point, by ending the CLI and starting it again on the
  other account's profile, resuming the same session.** No hot swap mid-turn, no summary handed
  to a fresh session. A switch is a resume, as done by hand with `/login` and `/resume`. A turn
  in progress cannot move: its answer is streaming from one account.
- **Switching by itself is a setting, off by default** (*7.7 Automations*): at a limit, switch
  to the next account in the CLI's account order and continue; when every account is refused,
  continue at the earliest reset. Each is turned on per CLI, a session may be exempted, and each
  acts only after a visible countdown with *Cancel*. It lets work go on overnight or while away
  without a click, kept visible and cancelable. The risk: Anthropic's limits "assume ordinary,
  individual usage", and a reply on Google's developer forum (2026-09-28, not marked as staff)
  calls "an orchestrator to cycle through multiple Google AI Pro accounts to bypass quota
  limits" a violation that "will trigger abuse detection" (research report `review-v0.4.md`,
  *4.2 The adapters*). Off by default, the manager behaves as without it until the owner decides
  otherwise.
- **Limit figures come from the session's own stream, and for an idle account from the CLI's
  own usage reading, which makes no model request.** `rate_limit_event` arrives with Claude
  Code's own answers; Claude Code's `get_usage` control request and `agy usage --json` were
  measured at zero turns and zero tokens. So, unlike the router, reading an idle account costs
  nothing and spends nothing. `get_usage` answers in structured data, five-hour, weekly and
  credits figures with the CLI's own severity; rejected: `claude -p "/usage"`, the same figures
  as text meant for people.
- **Usage comes from the CLIs' own transcripts, figures only. Each session has one account
  timeline: the manager's own record for its sessions; for one outside it, the identity its
  CLI's one source names (Claude Code's transcript record; for `agy`, the manager's status-line
  command, *11.4 The status-line command*), matched to an account by the core's one match; only
  what neither settles is assigned by the owner** (*9.1 What is kept*). One source for every
  session's usage, the manager's and those run outside it, history before the manager included.
  The manager's record wins because it saw which profile ran each part of a session. `agy`'s
  transcripts name no account, and only its status line is told who is signed in, so the
  manager records it itself rather than leaning on a script of the owner's that a PC may lack.
  Rejected: asking the owner what the files already say; the owner's status-line ledger as the
  source (the same logic in two repositories, and absent on a PC without that setup).
- **Prices from OpenRouter's public model list, once a day; the owner's edit wins.** Current
  without a hand-kept table; a request to a public list carrying nothing of the owner's.
  Rejected: a table shipped with the manager (goes stale).
- **The PCs share through a private GitHub repository the owner creates** (*10 Sharing between
  PCs*). No server, no listening, no new account; uses the git sign-in every PC has. Rejected: a
  folder synced by another tool; a hosted database. The cost: many small commits there.
- **A folder inside a git repository is known by that repository and its path inside it**; a
  folder outside any repository by its path, on that PC only. The same project sits at
  different paths on different PCs; usage per folder and the shared rules must still find it.
- **A new session's account: the provider's default, or a folder rule's; changeable in the
  start dialog.** Most work is meant for one account; rules keep projects apart without asking
  each time.
- **No trust check of the manager's own: a folder the owner starts a session in is trusted.**
  The owner picks the folder. Claude Code's structured mode skips its own trust dialog, so a
  repository's project hooks, MCP servers and settings run in the first session there unasked
  (*Known platform limits*).
- **Rust and Tauri, one program**: the manager in the background with a tray icon, its window
  drawn with the house web kit. Windows 11 first; each Windows-specific part (tray,
  notifications, start at sign-in, the credential store, links, opening a terminal) behind one
  seam. One process to start and trust; the house kit gives the house look without a second
  toolkit; the owner's PCs run Windows.
- **Closing the window leaves the manager and its sessions running in the tray**; *Quit* asks
  before ending running sessions; start at sign-in is a setting, off by default. Sessions run
  for long stretches; the window is only a view of them. Nothing fails while the manager is not
  running, so it need not start with the PC.
- **Built for one person.** A release is no goal now. The terms the design rests on are about a
  person's own use.

---

## Build & run

- Build: none yet — part 2 (the core and the Claude adapter) brings it.
- Test: `node tests/run.mjs` (or `npm test` / `npm.cmd test` in PowerShell 5.1) — runs house-style
  `tokens.mjs`, `align.mjs`, and the Playwright UI suite over installed Chrome;
  `node node_modules/playwright/cli.js test` runs Playwright alone.
- Concept: `node ui/house-kit/tools/serve.mjs 0`, then `/index.html` at the address it prints
  (the page comes with part 1).
- Real target: the prototype in the desktop browser (part 1), then the manager's window on
  Windows 11 (part 2 on).

The recipes, the environment and the traps are in [`DEVELOPMENT.md`](DEVELOPMENT.md).
