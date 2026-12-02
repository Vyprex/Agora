# Agora

A desktop manager for one person that runs the providers' own coding CLIs on several
subscriptions, in one window of its own.

> **Everything runs on the owner's own PCs.** Nothing the manager opens is reachable from
> another machine; the PCs share their figures and rules through a private git repository the
> owner creates.

---

## What it does

Agora runs the providers' own, unmodified coding CLIs — Claude Code and Google's Antigravity
CLI (`agy`) in the first build — and shows their sessions in a window of its own, the same
whatever CLI runs behind it. It is for someone who holds several subscriptions at each provider:
start a session on any of them, see in one place what each account has left and what was used
(per account, model, folder, session and PC, with the cost at API prices), and carry a session
over to another account of the same provider when it stops, above all at a limit, by resuming
the same session there. It is not usable yet: the plan is in [`STATUS.md`](STATUS.md), and its
first part is a clickable prototype of the whole interface.

---

## Building from source

There is nothing to build yet; the first code comes with part 2 of the plan.

### How it is put together

[`PROJECT_MANIFEST.md`](PROJECT_MANIFEST.md) is the architecture reference and the
source of truth for structure: the full package tree, the design decisions that
should not be "simplified" away, and the rules the code depends on. Read it before
changing anything structural. [`DEVELOPMENT.md`](DEVELOPMENT.md) has the environment,
the build and run recipes, and the traps.

There are no automated tests yet: the first, a UI suite over the prototype, comes with part 1.

---

## Licence

**All rights reserved.** Copyright © 2026 Vyprex. See [LICENSE](LICENSE).
