# Manual-test audit — first-run friction backlog

**Date:** 2026-12-22 · **Commit:** `085642b` (main, after PR #24) ·
**Method:** fresh `make sdk-up` on a stopped stack, then walked every
journey below for real. Live Playwright specs corroborate the browser
journeys; API calls corroborate the CLI-only surfaces. Known solved
harness traps from [full-integration-live-e2e](full-integration-live-e2e.md)
(socket-DSN port, enroll-before-environment mechanics, Vite preview lock)
are cross-checked, not re-reported as product bugs — where they still bite
a *first-time human* (as opposed to the test harness) they are listed with
that framing.

The maintainer's manual-test impressions seed this audit; each item below
was independently reproduced or is directly visible in code/docs. Fixes
are **not** in this milestone — this is the ranked backlog they will be
drawn from.

## Journeys walked and results

| Journey | Result |
| --- | --- |
| Fresh `make sdk-up` (13s warm), `/health` + `/ready` | Pass |
| Studio sign-in → workspace/project → components → publish → run → approve → report/cancel (live spec) | Pass (19.9s) |
| Viewer role read-only surface (live spec) | Pass |
| Authorized environment: enrolled local runner + static page → Playwright adapter → artifact PNG download (live spec) | Pass — against state persisted from an earlier session (see F5) |
| SDK plugin import/approve/publish/run (Go + Python, live specs in the PR #22 verification run) | Pass |
| Intelligence endpoints on a fresh workspace (model profiles, knowledge sources, audit) | Pass — empty states only; see F9 |

## Findings, ranked

Severity: **P0** blocks first run or a team's first use · **P1** slows or
confuses a core task · **P2** cosmetic/expectation-setting.
Size: **quick-win** = docs/small UI/help text · **structural** = new
surface or workflow change.

### P0

**F1 — Team onboarding does not exist in Studio (structural).**
`frontend/README.md` states it plainly: "Membership, provisioning and
audit workflows remain outside Studio." Adding a teammate today means
`bin/control provision` in a terminal, copying a bearer token out of
band, and editing `principals.disabled` in SQL to revoke. For the
target buyer in [monetization](monetization.md) (QA teams), this is the
single largest gap: the seat model exists in the API
(`PUT /v1/workspaces/{ws}/members/{principal}`) but has no UI and no
invite flow. Owner: `frontend/src/*` (new members surface) +
`cmd/control` provisioning docs.

**F2 — Sign-in token handling is hostile to first-timers (quick-win +
structural).** The token is a `type="password"` input
(`frontend/src/main.tsx:37-40`), lives only in memory, and is forgotten
on reload by design. The README's transfer instruction is macOS-only
(`jq … | pbcopy`). Even the test suite has to bypass React's value
tracking with a native-setter hack to fill the field
(`frontend/tests/hybrid-evidence-live.spec.ts`). A new user who reloads
the page starts over with no explanation beyond the form copy.
Quick-win: paste-friendly field, "token is not stored" hint with a
pointer to `bin/manual/owner.json`, macOS/Linux variants. Structural:
an optional local-file or `?token` dev affordance for loopback only.

**F3 — Environment creation fails opaquely before enrollment (quick-win).**
`POST .../environments` binds to a pre-registered target created by
enrollment; creating the environment first returns an unhelpful error
(reproduced: bare 404/500-style failure with no "enroll a runner first"
guidance). The correct order — `make enroll`, then create environment —
is only learnable from `docs/execution.md`. Quick-win: error message
naming the missing target and the enrollment command; a Studio hint on
the empty environments state.

**F4 — Prerequisites are heavy and all-or-nothing (quick-win).**
Go 1.25+, Node 22.12+/24, Python 3.12, PostgreSQL tools, Temporal CLI,
`uv`, OpenSSL with `-addext`. `scripts/local.py` checks for them up
front (good), but there is no single "doctor" output summarizing what is
present/missing and the install command per platform, and the
prerequisite list itself is split across README and `docs/control.md`.
Quick-win: `make doctor` (or a `scripts/local.py doctor` mode) printing
present/missing with install hints; one canonical list in README.

### P1

**F5 — Local state persists invisibly; there is no reset (quick-win).**
`make down` preserves `bin/manual/` by design, so "fresh" runs inherit
old workspaces, credentials, and an already-enrolled runner (observed in
this audit: `runner running` immediately after boot, hybrid journey ran
against a weeks-old workspace). There is no `make reset` and no UI
indication of which state is accumulated. Quick-win: `make reset`
(down + wipe `TORVETH_LOCAL_DIR`, with confirmation) and a status line
showing workspace/principal counts.

**F6 — The sdk-up Studio preview blocks Playwright (quick-win, docs).**
Vite's command lock in `frontend/` prevents Playwright's preview server
from starting while the stack's Studio (port 5173) runs; the failure is
a raw vite `command-lock` stack trace. The workaround (stop only the
`studio` service; Playwright serves its own preview on 4173 proxying to
the same API) is known but documented nowhere a contributor will find
it. Quick-win: document in `frontend/README.md`; longer-term, have
`local.py` print a hint.

**F7 — Runner "online" is a wait with no feedback (quick-win).**
After enrollment the runner shows offline until its first heartbeat
lands (observed: seconds of `online: false` with `last_seen: null`).
Nothing tells the user enrollment worked and they should wait/refresh.
Quick-win: enrollment success message stating the expected heartbeat
window; Studio runner row showing "enrolled, awaiting first heartbeat".

**F8 — Docs are scattered across five entry points (quick-win).**
README, `docs/control.md`, `docs/execution.md`, `docs/sdk.md`, and
`frontend/README.md` each own part of first-run. The README's Studio
section is the only place listing all prerequisites; execution details
live elsewhere. A first-timer cannot tell one canonical path. Quick-win:
a single "first run" checklist in README linking outward, instead of
parallel instructions.

**F9 — Intelligence surfaces imply more than the offline provider is
(quick-win).** Model profiles default silently to a 100,000-token budget
(`internal/control/intelligence.go`), token accounting is a runes/4
estimate for a deterministic offline provider, and plugin workers cannot
call the gateway yet — all documented in `docs/intelligence.md`, none of
it visible at the point of creating a profile. Expectation-setting in
the create-profile UI (budget field help, "offline provider" consequence
text) prevents "I configured a model and nothing real ran" confusion.

**F10 — Artifacts expire after seven days, silently (quick-win/structural).**
`docs/execution.md`: bytes expire, metadata remains. For a QA team,
evidence that disappears a week later is a retention surprise — and it
is exactly the kind of thing a paid tier would extend
([monetization](monetization.md)). Quick-win: surface the expiry date in
the artifacts list (metadata already carries it). Structural: per-
workspace retention policy.

### P2

**F11 — Canvas dragging is mouse-only; alternatives are undiscoverable
(quick-win).** Dragging nodes works via the Step header; the keyboard/
text path (**Browse nodes**, numeric **Canvas position**) exists but the
canvas itself does not advertise it. This is already our documented
known limitation in `ACCESSIBILITY.md`; the fix is discoverability
(a one-line hint on the canvas), not new capability.

**F12 — Live e2e specs skip silently when env vars are unset (quick-win).**
`npm run test:e2e` without `TORVETH_TEST_*` variables passes with live
specs skipped; a contributor can believe the live journeys are covered
when they never ran. Quick-win: a startup banner in the Playwright
config (or README) naming which live journeys will skip and why.

## Recommended fix order (next milestone)

1. F2 + F4 quick-wins (token sign-in, `make doctor`) — first-run blockers.
2. F3 + F7 error/empty-state guidance (enrollment order, runner heartbeat).
3. F5 reset + status visibility; F6/F8 documentation paths.
4. F1 members UI — the first structural item, and the one the Team tier
   in [monetization](monetization.md) depends on.
5. F9/F10/F11/F12 expectation-setting passes.

## Resolutions in milestone/manual-quick-wins

- **F2** — Sign-in now names the `make up` token file, shows the macOS
  copy command under the field, and repeats the reload consequence at the
  point of entry (`frontend/src/main.tsx`).
- **F3** — Creating an environment for an unenrolled alias returns a 400
  naming the exact `make enroll` order instead of an opaque insert
  failure; empty states and the create dialog repeat the order
  (`internal/control/environments.go`, `frontend/src/gateway-registry.tsx`).
  Covered by the runner integration test.
- **F4** — `make doctor` checks every prerequisite with versions and
  install hints (`scripts/local.py`); `up()` failures point to it.
- **F5** — `make status` shows stored workspace/principal counts;
  `TORVETH_CONFIRM_RESET=1 make reset` wipes the local data directory
  after confirmation.
- **F6/F8** — README gained a numbered first-run checklist; the
  Playwright-vs-stack-Studio lock workaround is documented in
  `frontend/README.md`.
- **F7** — Enrollment prints what happens next and when the runner goes
  online; the Runners list distinguishes "Awaiting heartbeat" (enrolled,
  never seen) from "Offline" (seen, now stale).

## Resolutions in milestone/members-ui

- **F1** — Owners manage members in Studio (**Members** nav item,
  owner-only): provision a teammate (principal + one-time token shown
  once in the UI), add an already-provisioned principal by UUID, change
  roles (viewer/editor/removed), disable/re-enable a principal (token
  rejected at sign-in while disabled), and read the workspace audit
  trail. API: `POST /principals`, `PUT /principals/{id}` (new),
  `GET /members` now includes names and disabled state. Viewer/editor
  sessions never see the page. This is the seat surface the Team tier in
  [monetization](monetization.md) will meter — no entitlement logic yet.
- **Providers** (same milestone, maintainer-prioritized) — model provider
  creation is no longer locked to `offline`: owners can register
  Anthropic/OpenAI-compatible endpoints (e.g. base
  `https://ai.snapp.tech/anthropic`, model `aion/auto`), which the
  control plane calls server-side with the profile's credential. See
  [intelligence](intelligence.md).

Still open by design: **F9–F12** (expectation-setting passes).

## Honest scope note

This audit walked automated equivalents of the manual journeys (live
Playwright specs drive the real UI against the real stack) plus direct
API/CLI inspection, rather than a human clicking through with fresh
eyes. F1–F4 in particular deserve a true cold-start human pass (G5) —
a second QA engineer with only the README — before their fixes are
sized. That G5 session is the validation step named in
[monetization](monetization.md).
