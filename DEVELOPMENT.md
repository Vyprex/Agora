# Agora — how to work on it

---

## The machine

| | |
|---|---|
| Rust 1.99.1, Cargo 1.99.1 | through rustup (toolchain `stable-x86_64-pc-windows-msvc`); `rustup show` names the toolchain a shell uses |
| Node 24.20.0, npm 11.19.0 | on `PATH`; serves the concept and runs the UI suite |
| WebView2 Runtime | evergreen, installed with Windows 11; Tauri draws the window in it |
| Claude Code, `agy` | the CLIs the manager runs, on `PATH` as `claude` and `agy`; `claude --version` and `agy --version` give the version the adapters were researched on (manifest *Environment*) |
| Shell | Git Bash for the commands here, PowerShell 5.1 for Windows cmdlets (below) |

`@playwright/test` (1.65.2) is installed via npm and drives the installed desktop Chrome without
downloading bundled browsers; Tauri's CLI arrives with part 2 and joins the manifest's
*Environment* table then.

## The shells on this machine

Two shells, each for what it does well: **Git Bash** for pipelines, here-docs, anything that
handles binary output, and the commands in these documents written in POSIX form;
**PowerShell 5.1** for the registry and Windows cmdlets. Git checks text files out with CRLF
endings (`core.autocrlf` is on); `.gitattributes` keeps shell scripts and `.githooks/` at LF.

- **A `.ps1` does not run directly**: the execution policy is `Restricted`. Run it as
  `powershell -ExecutionPolicy Bypass -File <script>`, or through a `.cmd` shim.
- **PowerShell 5.1 writes a byte-order mark** with `Set-Content -Encoding utf8` and
  `Out-File`, and its `>` re-encodes whatever passes through it, so binary output (a
  screenshot, a database pulled off a device) comes out corrupt. Edit files with the editor
  tools; take binary output in Git Bash.
- **A script that writes `\n` turns a whole CRLF file into LF**, and the diff shows every line
  changed. Read the file as bytes and write back the line endings it had.
- **A long quoted here-doc chokes on apostrophes and backticks** in code or Markdown. Write
  the text with the Write tool into the scratchpad and use the file.
- **A document or source file is edited with the editor tools, never by a script** —
  `node -e`, `python -c`, `sed`, a here-doc. A quoted one-liner loses backticks and
  apostrophes, a doubled backslash arrives halved even inside a quoted here-doc, a pattern
  that no longer matches changes nothing and says nothing, and a read and a write in one line
  empty the file. A script that must edit lives in a file, stops at its first failure (an
  edit that finds nothing to replace is one), and the commit follows it only through `&&`.
- **Pass commit messages with `git commit -F <scratch-file>`**, never PowerShell `-F -`
  (which splits on quotes) and never `-F .git/COMMIT_EDITMSG` (a refused `pre-commit` never
  writes it, so retrying reuses the previous commit's message). Chain `git push` and
  `git tag` with `&&`.
- **A command typed into a Bash tool arrives with every doubled backslash halved**:
  `printf '%s\n' 'a\\b'` prints `a\b`. A pattern that needs a backslash writes it as `[\]`;
  anything longer goes into a file the command reads.
- **Git Bash rewrites any argument that looks like a Unix path** — `/sdcard/x` reaches the
  program as a path under the Git install. `export MSYS_NO_PATHCONV=1` stops it, and then a
  local path has to be given in Windows form, drive letter and backslashes.
- **Python dies with `UnicodeEncodeError: 'charmap' codec` when its output is piped or
  redirected**, and it looks like the script failing part-way. Set `PYTHONIOENCODING=utf-8`.
- **Python starts a `.bat` or `.cmd` only through the shell**:
  `subprocess.run("gradlew.bat …", shell=True)`. The list form fails with `'.' is not
  recognized` or `WinError 2`.
- **A command keeps running when the tool call that started it times out**; its output goes
  to the task's output file. Read that instead of starting it again, which only queues behind
  the first (a Gradle build waits on its lock).
- **Start multi-minute runs detached to a log with a closing sentinel**
  (`run ended: exit <code>`), never watched with `tail -f` / `tail -F` (leaked watchers
  outlive the run). PowerShell `*>` writes UTF-16LE, so Bash readers strip `\0`.
- **What stays up for the owner is started through Windows, under any tool**, so it is no
  child of the session: under `agy` a command ends every process it started when it finishes
  (a server or app is gone about a second later), and a background task, `agy`'s or Claude
  Code's, is the session's (`agy`'s lasts only for the session, Claude Code's is stopped when
  the machine runs short of memory) and shows the owner nothing to stop it by. It is started
  hidden, under house-style's `tools/tray.ps1`: it runs the command with no window,
  as one icon in the notification area (its name and port as tooltip; **Open**, or a click,
  opens the address; **Stop** ends it), gone when the command ends; on a fixed port, since
  its output reaches no one:
  `$si = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }; Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = 'powershell -NoProfile -ExecutionPolicy Bypass -File ..\..\house-style\tools\tray.ps1 -Name "<what> :<port>" -Url <address> -Command "<full command>"'; CurrentDirectory = "$PWD"; ProcessStartupInformation = $si }`.
  Seen outliving the `agy` session (Agora's prototype server, 2026-12-02).
- **Windows open-file locks block delete, rename, and atomic replace:** close file handles as
  soon as reads finish, and retry atomic replaces and temp-folder deletions briefly past
  Windows scanner and helper locks.
- **Finding where a tool is installed costs minutes if you guess.** Ask the registry rather
  than searching the disk:
  `Get-ChildItem HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*,HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\* | ForEach-Object { Get-ItemProperty $_.PSPath } | Where-Object DisplayName -like "<name>*" | Select-Object DisplayName, InstallLocation, DisplayIcon`.
- **A worktree inside the scratchpad cannot be removed by git** once a build has nested deep
  in it (`Filename too long`). Put a worktree on a short path; to clear one that is stuck,
  `rm -rf <path>` from Git Bash, then `git worktree prune`.

## Build and test

There is no build yet: part 2 (the core and the Claude adapter) brings it, and its command
comes here then.

**Install (UI suite):** `npm install` (in PowerShell 5.1, `npm.cmd install`, since `npm.ps1` is
blocked under the `Restricted` execution policy). Installs `@playwright/test` from
`package-lock.json`; do **not** run `playwright install`, because `playwright.config.mjs` drives
the installed desktop Chrome via `channel: 'chrome'` (or the `CHROME` environment variable when
set) with no bundled browser download.

**Test command:** `node tests/run.mjs` (also `npm test` / `npm.cmd test`). It starts an ephemeral
`ui/house-kit/tools/serve.mjs 0` on loopback, runs house-style `tokens.mjs` and `align.mjs`
unchanged against it (refusing a 0-comparison cold-load pass), runs the Playwright suite in
`tests/*.spec.js` against the same server, and stops the server on exit. To run Playwright alone
(using the fallback server on port `4179`), run `node node_modules/playwright/cli.js test` (or
`npm run test:pw`).

Part 2 adds the stand-ins and core test suite alongside this command. Green means every check and
test passing and, from part 2, the build warning-free.

## Testing practice

- **A new test is seen to fail.** Plant the fault it guards against, watch the test catch
  it, then take the fault out. A test that has never failed has not shown that it can.
  Take it out by undoing that one edit, or from a copy made before it — never with
  `git checkout -- <file>`, which throws away every uncommitted change in the file with it.
- **An instrument is checked before a plan rests on it.** A script, a simulator or a reading
  of a log runs first on a case whose answer is known, and once on the clean tree, where it
  must find nothing. A result that is missing means "did not run", never "passed". When a
  passing reading disagrees with what the owner sees, audit it against the full output or
  recorded frames before asking the owner to describe it.
- **A test that builds its own input repeats its own mistakes.** A parser is checked against
  data of the real shape; a chain is proven end to end in the conditions it really runs in,
  not one half at a time with input written for it.
- **A flaky test is a real bug until proved otherwise:** read its run time and state before
  blaming the machine — a duration matching a wait or timeout signals a race or uncancellable
  block.
- **Judge speed and optimizations on normal use.** Keep a mechanism only while normal-use
  readings prove its gain; stress runs diagnose, never judge.
- **Take timing readings cleanly:** alternate A/B runs (`A, B, A, B`) with free memory logged
  and instrumentation cost checked; run normal-use baselines under everyday load.
- **An old failure is told from a new one on the commit before the change**: check it out in
  a worktree on a short path (`git worktree add --detach <path> <commit>`) and run the same
  check there. A failure there too predates the change.
- **A fault the owner reports is a sample of its class.** A check is built for the whole
  class and run from then on, so the cases not yet seen are found too.
- **A new diff-only check runs once over existing tracked files when introduced**, so
  pre-existing violations are not left hidden until a later edit.

**The test material.**

- Committed tests use the stand-in CLI's recorded exchanges, invented transcripts in the
  observed formats, generated usage data and a saved price list reduced to a few models.
- Recorded exchanges are made on invented tasks in throwaway folders and committed only with
  every login, account and organization id, mail address and device id removed.
- The owner's own transcripts hold conversations and are never committed or copied; the
  owner's real folders are used where they live, and only from parts 3 and 4 on, after the
  stand-in passed and a backup copy was made.

## Trying a change away from the real setup

Each part is tried first on stand-ins, and reaches the owner's real accounts and folders only
after that passed. What each part is tried on first:

- **Part 2, the core and the Claude adapter:** the stand-in CLI and home only; the recordings
  are made from the real `claude` on an invented task in a throwaway folder, signed in to a
  profile inside the stand-in home.
- **Part 3, Claude accounts and profiles:** profiles in the stand-in home linked to its own
  stand-in folder, with the remove tested to leave every linked file in place; then the real
  `claude`, signed in there. Then the owner's real folder is linked, only after that passed and
  after a backup copy of it is made.
- **Part 4, the `agy` adapter and profiles:** recorded ACP exchanges on the stand-in CLI; then
  the real `agy` on profiles in the stand-in home; the owner's real folder after a backup copy.
- **Part 5, limits:** recorded `rate_limit_event`s and saved `get_usage` and `agy usage --json`
  answers; then the real commands on each profile.
- **Part 6, switching:** the stand-in CLI, refusing one account then both, with the automations
  off and on; then a real Claude session with heavy thinking switched between the two accounts
  and back; then an `agy` conversation switched.
- **Part 7, usage, transcripts and prices:** invented transcripts, invented status-line input
  and a generated year of heavy use; a saved copy of the price list.
- **Part 8, sharing between PCs:** a throwaway private repository with two development managers
  on one PC; then two of the owner's PCs, still on the throwaway repository.

## Checking the concept

The prototype is opened by one command: `node ui/house-kit/tools/serve.mjs 0`, then
`/index.html` at the address it prints (the page comes with part 1). A page that loads the kit is
served by the kit copy's own `tools/serve.mjs` (which serves the folder holding the copy; a
browser refuses the kit's modules from a file), given port `0` for a free one, and opened at the
address it prints, `/index.html`, in the desktop browser; a prototype that is built first is
built and opened from its built page.
The session starts it for the owner on a fixed port, as a tray icon started through Windows
(*The shells on this machine*), never as its own background task, and gives the address.

The prototype is checked in a real browser, in real time: for repeatable Web UI regression
suites, use Playwright (semantic locators, auto-waiting, isolated browser contexts with no
leaked temp profiles, installed Chrome/Brave, and `context.newCDPSession(page)` when raw CDP
telemetry is needed); keep ad-hoc Node CDP scripts (`--headless=new --remote-debugging-port=<port>`
with built-in `WebSocket` and `fetch`, `Runtime.evaluate` with `awaitPromise`,
`Page.captureScreenshot`) for one-off checks and specialized perf probes. Pass absolute
Windows paths for `CHROME` and `--user-data-dir` via one shared helper that deletes temp
profiles on exit (retrying past Windows helper locks), and keep automated windows unoccluded
(`--disable-backgrounding-occluded-windows`). `--dump-dom` and `--virtual-time-budget` are
for still states only: under virtual time transitions and animation frames do not advance and a
reply from a server never arrives, and `--dump-dom` shows a script that failed to parse as an
empty page with no error. A check reads after it waits: each step clicks, waits, then reads and
takes the picture. Read before the wait, it reports the state from before the click, which looks
like the page not working. It paces its input as a person does: a pause between typing and
leaving the field or pressing Enter, a drag started where a finger would start it; input sent
all at once measures nothing. A check does what the owner will do with the change and reads what
that promises — the scroll kept after a click, the mark gone once an edit is undone, the next step
reached; no script error and a still picture show only that the page drew. Before asking the owner
to check a backend change on screen, confirm that screen reads the live API rather than prototype
data. A screenshot is read
into the session only where no number can say it, cropped to what is checked: each picture stays
in the context for the rest of the session, and a check that measures says it in one line.

Part 1 drives the served prototype through the installed desktop Chrome (`node tests/run.mjs`).
Reaching WebView2 where Tauri renders the pages (`chromium.connectOverCDP` to a loopback port) is
tried on part 2's first Tauri window: the debugging port is compiled only in debug builds
(`#[cfg(debug_assertions)]`), bound strictly to `127.0.0.1`, and absent from release builds
(manifest *Architecture rules*, nothing listens beyond the PC).

## Never

- **Never read, copy, move, store or delete a CLI's login, and never sign a CLI in or out but by
  its own flow started for the owner.** The accounts are the owner's and cannot be replaced.
- **Never send a model request on a subscription except through the real, unmodified CLI in a
  session the owner starts or approves** (the recordings of part 2 and the real checks of later
  parts included); no hand-made request, and no automated test against a provider with the
  owner's login. The accounts are the owner's and a suspended one cannot be replaced.
- **Never change, move or delete the CLIs' transcripts, and never delete through a link.**
- **Never link a development build's profiles to the owner's real CLI folders before the
  stand-in home passed and a backup copy exists**; a development build keeps its own data folder
  and profiles, apart from the installed manager's.
- **Never change the normal CLIs' settings or logins.**
- **Never commit a login, an account or organization id, a mail address, an unredacted recorded
  exchange, or a transcript of the owner's.**
- **Never let a development build write to the owner's shared repository**; it syncs with a
  throwaway one.

## Traps that have cost time

- **PowerShell 5.1 blocks `npm` and `npx` shims (`Restricted` execution policy):** running `npm`
  or `npx` loads `npm.ps1` and fails with `UnauthorizedAccess`. Use `npm.cmd` / `npx.cmd` in
  PowerShell 5.1, or invoke scripts directly with `node` (`node tests/run.mjs`,
  `node node_modules/playwright/cli.js test`).
- **`house-style/checks/align.mjs` fixed 1 s load wait can read `0 pairs compared` on a cold
  start and still exit 0:** `tests/run.mjs` requires `<n> tokens compared` from `tokens.mjs` and
  `<n> pairs compared` from `align.mjs` with `n > 0` (retrying `align.mjs` once on a cold load),
  and exits 1 if the count line is missing or `n` is 0.

## Publishing to GitHub

There is one branch, `main`. The repository is private (rule 4), and still none of its
documents says who decided something or when (dates and Round numbers in `STATUS.md`
excepted), and none holds a secret or anything bound to one device, network or account: the
work moves between several devices.

Every commit passes the two hooks in `.githooks/` (`AGENTS.md`, *Commits*). The pre-commit
hook searches every added line for a mail address, a path on a drive or in a home folder, a
private network, an adb serial and a token's value, refuses a file over 1 MB and `AGENTS.md`
over 24,000 bytes, and measures a staged `STATUS.md` against its budget; it names the file and
line of a hit and never prints
the hit itself. What this project accepts beyond that is listed in `.githooks/accepted`, each
line under a comment saying why — a pattern of its own to search for as well (`find`), a text
that is meant (`text`), a file that plants these very texts (`skip`), a large file the work
needs (`large`); nothing is accepted yet. A fresh clone turns the hooks on once with
`git config core.hooksPath .githooks`.
