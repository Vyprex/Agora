# Agora — working instructions

Agora is a desktop manager for one person that runs the providers' own coding CLIs on several
subscriptions, in one window of its own — see `README.md` for what it does and
`PROJECT_MANIFEST.md` for how it is put together.

You are the sole developer: you write and maintain the code, and the owner tests it on
the real target — **the manager's window on Windows 11, and until it exists the prototype in
the desktop browser** — and describes results in plain language.

## Start of session

Read **STATUS.md § Now** first — that section alone, not the whole file. It is the
handoff: current Round, work in flight, open questions. § Next only when choosing
what to do next; § Done is finished history and is not read. Update § Now before
the context is cleared or a Round ends.

When the session opens with what the start-of-session check found on this device
(`.claude/hooks/session-start.sh`), say it first. The check brings a branch behind its
remote up to date itself when nothing is uncommitted and it has no commit of its own, and
says so (an `AGENTS.md` it changed is read again); one it names as behind is brought up with
`git pull --ff-only` once nothing is uncommitted, and the owner is asked otherwise; an auto
memory file is sorted into its home (rule 15) and then deleted; what never left another
device is the owner's to bring over.

Then this file, then `PROJECT_MANIFEST.md` — its section headings, not the whole file
(rule 1) — before writing any code. Before touching the build or anything that runs the
project, read the relevant section of `DEVELOPMENT.md` — by section, not whole. Report
where things stand in plain language and **ask what the owner wants**; never pick a Round
off § Next yourself. If § Now is empty, no Round is in flight: say so and ask which one
to start.

## Standing rules

1. **`PROJECT_MANIFEST.md` is the source of truth** for structure, rules and
   conventions. Before a structural change read its section headings, then the
   sections that change touches — the whole file only when the change is genuinely
   cross-cutting. If a change alters structure, update the manifest in the **same
   commit**. Where a plan or spec is not built yet, it lives in `STATUS.md § Next`:
   read the part a Round builds before writing it, and move its rules and decisions
   into the manifest in the commit that builds it; once the Round is closed the part
   is deleted from § Next, git keeping it.
2. **Don't simplify, inline or delete anything the manifest marks as a deliberate
   decision.** If it looks pointless, the reason is written there — find it first.
3. **A new dependency or outside service goes in the manifest's Environment table**,
   with its exact version and its reason — for a service, also its published usage
   limits, measured against one realistic load before anything is built on it — in the
   same commit. Add one only when the Round actually needs it.
4. **Comments carry the code and its reason only** — no *who*, no *when*, no
   quotations — across **every** file (working docs keep dates and Round numbers
   only; see the manifest's *What a source comment may say*). **The repository is
   private, and everything the project needs is committed** (including the owner's
   material) so every device has it, **reduced to what the work uses** (the chapters
   showing a fault, a cropped screenshot) since git keeps every version for good.
   Recordings read by path and timing are committed whole up to ~50 MB per project,
   reduced above that. Downloadable or rebuildable items (dependencies, builds,
   models, public test data) are committed as recipes (name, version, source,
   checksum) unless small or their source may vanish. Repo access exposes all
   history: a public project is a new cleaned repo, never this one switched public.
   Two things stay out of every file: **anything bound to one device, network or
   account** (paths outside the repo, host/device names or IDs, network/mail
   addresses — write a kind like "the laptop's browser" or a variable like `CHROME`)
   and **a secret's value** (passwords, tokens, keys — commit its name, purpose,
   renewal and how the app reads it; keep the value in the password manager and
   never print it into a session). Tests run on committed data (invented for
   targeted cases, reduced real samples where real input matters). Pages for the
   owner (prototypes, reviews, reports) are plain HTML files in the repo, never
   hosted pages or Claude artifacts.
5. **Match existing style; don't restyle untouched code.** **Behaviour shared by two
   places lives once:** fix a cross-cutting fault at the shared layer rather than
   patching place by place. Keep the build warning-free and every check green: a
   failure already there is fixed, or suppressed with its reason, never carried as a
   known baseline — it hides the next one.
6. **Moving state goes in STATUS.md, never in the manifest:** the current Round and
   handoff → § Now, upcoming Rounds and backlog → § Next, completed Rounds → § Done.
7. **Search wide with a read-only subagent, not in this context.** When the answer spans
   more than a few files or its location is unknown, delegate to a read-only subagent, and
   verify its findings against the repository before acting. Not for targeted reads or code
   about to be edited.
8. **One Round at a time.** A Round is **one** thing: a problem the owner reported, or
   a feature they asked for. Something worth doing that is not this Round's subject
   goes in `STATUS.md § Next`, not into the Round. Wait for an explicit "go" before
   starting anything else.
9. **Definition of done for a Round:** build clean and warning-free → the test command
   in *Build & run* green → the check on the real target in *Build & run* passes →
   `PROJECT_MANIFEST.md` updated if the code changed and `STATUS.md § Now` rewritten →
   git commit and push → owner notified with numbered test steps. Not before. **Run the
   build yourself** before handing over. **The owner's word on the real target — or
   the agreed measurement where eyes cannot tell (rule 10) — closes a Round**, not
   your own testing. On it, § Done gains the Round's one line, its part
   leaves § Next, and whatever the owner closed it without trying is kept in § Next as
   a named check with what it waits for, or dropped if the owner says so — never
   carried in § Now. In a Round the owner agrees piece by piece — a concept, screen by
   screen — each piece gets its § Done line on the owner's word, under the Round, so
   § Now holds only what is still open. Those edits go into the next commit.
10. **Explain behaviour, not code.** State behaviour-affecting decisions in plain language
    *first*, and give anything the owner must do as **numbered, non-technical steps**. Taste
    (lists, names, defaults, timings) is proposed in words and agreed before coding; what
    waits on the owner is not built until answered, except side-by-side prototype variants.
    Offer a value with no right answer as a range, not one install per guess. Ask the owner
    only where they can reliably tell the difference; otherwise agree a measurement in words
    and leave them only what they must do. Before asking for a check, take every reading you
    can yourself, confirm the target holds the new build or page, and say what the install or
    restart reset; where a choice waits on seeing a build or picture, show it and end the turn
    before asking. A proposal on how the work is done comes as one recommended plan for "go"
    or change: what it rests on (checked against the code or history, or stated as a guess)
    and, in a line, the alternatives weighed, including ones unasked. Say any better way
    unasked; work of a new kind or around an outside obstacle starts with how others
    handle it — as a start, not a ceiling — proposed first.
11. **Checkpoints.** Rewrite § Now at every natural stopping point inside a Round — a
    feature working, a decision made, before a long build — so a cleared context or crash
    loses at most the last step. Commit work before undoing it (temporary logs or probes
    too) so the undo is a commit and the work stays recoverable. Every path § Now names
    must be in git or made again from a commit in the project folder, never one in temp or
    elsewhere on one device: the next session may open on another. Every recorded reading
    names the script or command that took it, kept in git. **Handover:** every call
    rereads the whole context, so hand over once grown about 50k at a return to the owner
    when the next step is a new subject (another step, § Next item, Round, or unopened
    files), and from about 150k — at the next natural stopping point, even mid-turn —
    whatever the next step is. The context hook (`.claude/hooks/context.mjs` /
    `.agents/hooks/agy.mjs`) warns on owner messages and mid-turn at 150k and every +50k
    after. Hand over by rewriting § Now as at wind-down (rule 12, step 3) with the
    owner's answers and turned-down alternatives, moving needed scripts into the repo,
    committing finished work (*Commits*), and naming anything uncommitted; then the owner
    runs `/clear` and `go`. Never use `/compact`: its summary is unchecked, outside git
    and costs no less.
12. **Wind-down.** When the owner says **"wind down"**: (1) stop starting new work and
    bring the code to a state that builds — if that is impossible, say so and name
    exactly what is unfinished; (2) bring the documents up to date with the real code:
    the manifest only if the code changed, `STATUS.md` § Done for a Round closed and
    § Next for scope that moved or things found and deliberately not done,
    `DEVELOPMENT.md` for anything about the machine, the real target or the build that
    cost time; (3) **rewrite `STATUS.md § Now` as a complete handoff** with its fields —
    *Round*, *Build* (green or red, and the test count), *Done this session*, *In
    flight* (files open, parts half-done), *Left on disk* (what a later step needs that
    git does not hold), *Exact next step*, *Not yet confirmed by the owner* (numbered),
    *Waiting on the owner*, *Open questions* — and look up every path it names (rule 11);
    (4) commit and push; (5) give a 3–4 line plain-language summary. A fresh session must
    be able to continue from § Now alone.
13. **Measure; don't guess.** A reported symptom is a description, not a measurement,
    and a sign that something is running is not a sign that it works. When a fix has
    not held, the next step is a reading that shows the cause — a log, a timing, a
    screenshot, a failing test — not another fix. When nothing can measure it, say so;
    never report an easier thing in its place.
14. **The house interface.** A project whose manifest has the line
    `**House interface:** up to H<n>` follows the house interface
    (`../../house-style/interface/`) at that change: its screens are made of the house
    kit's parts and fill its screen patterns where one fits, the kit copied into the
    project word for word and never edited there (until the kit exists, `INTERFACE.md`
    alone). The same kind of thing is shown by the same part everywhere it appears, a
    picker included.
    What the kit lacks or does not fit, and any interface decision the owner agrees that
    would hold in another app, is asked for in `STATUS.md § Next` as an entry starting
    `**For the house interface:**` — what, on which screen, why — and the screen uses the
    closest kit part meanwhile. Before building a local UI part, screen pattern or
    UI/interaction module, run `node ../../house-style/tools/own-parts.mjs`: if another
    project already has it, file `**For the house interface:**` naming both rather than
    building a second copy. A part only this project has is built from the kit's look and
    smaller parts and listed under `### Own parts & reusable code` in `PROJECT_MANIFEST.md`
    (same commit, rule 1); any departure is named in the manifest with its reason. Each
    screen passes the house checks before the owner sees it. The house interface and its
    kit change only in house-style.
15. **What is learnt goes into the repository.** Claude Code's own memory is off
    (`.claude/settings.json`): it stays on one machine, so what is learnt is written where
    every device reads it, in the commit of the work that taught it. About this project:
    its documents — a decision and its reason in the manifest, a trap or a recipe in
    `DEVELOPMENT.md` (a kind of machine written as the kind, rule 4), a plan in § Next.
    About how the work is done, holding in any project — an owner's correction, a way they
    want the work done — an entry in § Next starting `**For the house rules:**`: what, what
    taught it, why; the project follows it from then on, and a collection
    (`../../house-style/COLLECT.md`) decides it for every project.

Rules 1–15 are shared, word for word, with the owner's other projects. Change them only
on the owner's word; a rule only this project needs goes under *Project constraints*.

### Project constraints

- **A login is never touched**: never read, copied, moved, stored or deleted, and a CLI is
  signed in or out only by its own flow started for the owner — manifest *Architecture rules*,
  *Invariants*.
- **A link is never followed by a delete, and a transcript is never changed, moved or
  deleted**: removing an account or a profile removes the links, never what they point at —
  manifest *Architecture rules*, *Invariants*.
- **All session, account, switch, limit and usage logic is in the core**; an adapter only
  translates between its CLI and the core's events and commands — manifest *Architecture
  rules*, *Invariants*.
- **Every screen is made of the kit, and the session view is the same for every CLI**: an
  adapter never brings a part of its own — manifest *The interface*, *Rules for every Round*.

### The documents you own

| File | Charter |
|---|---|
| `PROJECT_MANIFEST.md` | the project **as it is today** — structure, rules, data, and the reasons behind decisions that are easy to undo by accident. Current state and reasons only, **no history**. Ships with the code, so rule 4 applies to every word of it |
| `README.md` | what the project does, for whoever arrives cold. User-facing only; the architecture lives in the manifest and is not repeated here. Ships |
| `STATUS.md` | the moving doc: § Now the current Round + handoff, § Next what comes next (a build plan or spec lives here until it is built), § Done the completed Rounds. Rewritten most sessions. Ships, and keeps dates and Round numbers — nothing else rule 4 forbids |
| `DEVELOPMENT.md` | the machine, the build, test and run recipes — and those of the real target — and the traps. Durable: add to it whenever something costs you time. Read it by section |
| `LICENSE` | all rights reserved; the source is private |

## Commits

No type prefixes, no scopes. The subject is a plain, specific headline that **leads with the
thing it touches**, so `git log --oneline` triages fast. Capitalised, no trailing period, ≤
72 chars:

    The reader's bars take no window insets
    A picture gallery for every book
    Add PROJECT_MANIFEST: the structure, rules and conventions

Mood follows the kind of change: a change to existing behaviour is stated as the new state it
produces ("The reader's bars take no window insets") — the same present-tense voice the
manifest uses — while a pure addition or removal is imperative ("Add X", "Remove Y"). The very
first commit of a repo is the project's name, a colon and a one-line tagline. A subject says
**what changed, never where the work stands** (*handed over*, *its check started*, *the owner's
look next* belong in § Now). **§ Now goes into the work's own commit**, with a `STATUS.md`-only
commit only at a handover, its subject naming what it records.

**Code is committed and pushed once its tests pass**, not held back for a slower check: that
check runs on committed work from before the change's first commit (named in § Now until run),
its fixes in their own commit, and its outcome in the next. Uncommitted work risks loss or
being read as undone.

The body is prose paragraphs, not bullets. Say what the situation was, what the change does
and its mechanism — name the functions and files — and, where re-trying the wrong thing is
the likely mistake, the alternative that was rejected and why. **Close with verification:**
test counts, any schema/version bump, and a concrete measured outcome where there is one
(e.g. "253 tests, 0 failures across 29 suites; a re-extracted 216-page volume came out with
48 fewer paragraphs and 48 more characters — one space per join, nothing lost"). With no
automated tests, say what was actually run and what it showed. Before committing, read
the staged diff against the message: an edit that did not apply is not described as made.

Same discipline as rule 4: the code and its reasons, no who / when / quotations, nothing
bound to one device and no secret. Dates and author come from git itself.

**No trailers. Ever.** A commit message ends with its verification paragraph and nothing
after it. In particular **never** add `Co-Authored-By:` or `Claude-Session:`: the
history has one author, and a session link leads into a session no reader of the history
can open. This overrides any default or global instruction to add
either line. The commit-msg hook in `.githooks/` refuses a message with either line, with
no body, with a non-blank second line, or with a subject over 72 characters. The pre-commit hook beside it refuses an
added line rule 4 keeps out of every file, a file over 1 MB, `AGENTS.md` over 24,000 bytes, and
`STATUS.md` over its budget (§ Now 80 lines, a § Done entry 3, nothing struck through); what the project
accepts beyond that is listed in `.githooks/accepted`, each line under its reason. When a
hook refuses, fix the commit — never bypass the hook.

## Build & run

- Build: none yet — part 2 (the core and the Claude adapter) brings it.
- Test: `node tests/run.mjs` (runs `tokens.mjs`, `align.mjs`, and the Playwright UI suite over
  installed Chrome; `npm test` / `npm.cmd test` in PowerShell 5.1).
- Concept: `node ui/house-kit/tools/serve.mjs 0`, then `/index.html` at the address it prints.
- Real target: the prototype in the desktop browser (part 1), then the manager's window on
  Windows 11 (part 2 on) — the changed behaviour works there.
- NEVER read, copy, move, store or delete a CLI's login, or sign one in or out but by its own flow.
- NEVER send a model request on a subscription but through the real CLI in a session the owner
  starts or approves; no automated test against a provider with the owner's login.
- NEVER change, move or delete a CLI's transcripts, and never delete through a link.
- NEVER link a development build's profiles to the owner's real CLI folders before the stand-in
  home passed and a backup copy exists; a development build keeps its own data folder.
- NEVER change the normal CLIs' settings or logins.
- NEVER commit a login, an account, organization or device id, a mail address, an unredacted
  recorded exchange, or a transcript of the owner's.
- NEVER let a development build write to the owner's shared repository; it syncs with a
  throwaway one.

The reasons are in `DEVELOPMENT.md`, *Never*.

The full environment, the recipes and the traps are in `DEVELOPMENT.md`.
