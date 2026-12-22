# Monetization and pricing — decision record

**Date:** 2026-12-22 · **Status:** decided direction, prices are hypotheses
to validate · **Scope:** how Torveth makes money without compromising the
MIT core

This record exists because pricing was undefined while the product was
being built. It fixes the model, the license boundary, the first customer,
and the metering direction. It deliberately ships **no billing code**:
entitlements land only after the tiers below are validated and the
manual-test backlog in [manual-audit.md](manual-audit.md) is burned down —
nobody pays for a stack they cannot start.

## Decisions taken

1. **Model: open-core, self-hosted first.** The MIT core is free forever,
   self-hosted. Paid tiers sell what self-hosted MIT code cannot copy by
   itself: hosted/operated services, enterprise identity and audit
   controls, retention guarantees, and support. This matches the current
   architecture — local-first, loopback, no hosted execution
   ([execution](execution.md), [intelligence](intelligence.md)).
2. **License: keep MIT for the core.** The `LICENSE` file is not changing.
   Already-released MIT code cannot be clawed back; any future commercial
   module would be new code under separate terms. Open-core therefore
   means the boundary is *which code is core*, not *which license the core
   carries*.
3. **First paying customer: QA teams inside companies.** The product
   already models this buyer: workspaces with owner/editor/viewer roles,
   approval bound to a plan hash, an audit log, private local runners, and
   evidence artifacts. A QA team lead is who feels pain when approvals,
   evidence, and runner access are ad hoc. Individual QA engineers are the
   adoption audience (and the G5 alpha), not the first invoice.
4. **No hosted SaaS charging until the prerequisites exist.** Hosted
   execution remains deferred until a dedicated server, isolation policy,
   and secret store are in place. Charging earlier would sell a service
   we cannot yet operate safely.

## License boundary

**Stays MIT (core):** the graph compiler and validator, the Go control
plane and API, Workflow Studio, the Temporal interpreter, the local
execution gateway and local runner, the Go and Python SDKs, the runtime
protocol (`contracts/`), and the bundled Eino/LangGraph adapters and
examples. Anyone may run, modify, and redistribute these under MIT —
including commercially. We accept that; adoption is the point.

**May be commercial later (separate terms, new code only):**

- Hosted cloud runner service and any managed execution environment
- Enterprise identity: SSO/OIDC, SCIM-style provisioning, advanced RBAC
  beyond the current owner/editor/viewer roles
- Audit export, long-term retention, and legal-deletion controls
- Secret-store-backed credential handling for hosted deployments
- Support, SLAs, onboarding, and custom integration work

**Explicitly not for sale initially:** local execution itself, per-run
fees, the marketplace (deferred in baseline ADR-005), or features carved
out of the existing MIT core. Carving shipped MIT features into a paywall
later would break the trust this boundary is meant to create.

**Open legal items (for review, not decided here):** a contributor
agreement (CLA or DCO sign-off) before accepting external code under a
future dual-license path; Torveth trademark use; whether commercial
modules should live in a separate repository or a clearly separated
path. Until external contributions arrive, the DCO question is deferred.

## Tiers (hypotheses to validate)

Prices below are **starting hypotheses for interviews**, not published
pricing. They are anchored to dev-tool norms for small QA teams and must
be tested before any entitlement code is written.

### Community — free (MIT)

The full local stack as it exists today: `make up`/`make sdk-up`, Studio,
fixture and authorized local runs, SDK examples, unlimited local
workspaces and runs, existing per-profile token budgets. This tier is the
G5 private-alpha surface. Its "price" is feedback and adoption.

### Team — hypothesis: $25 per billable editor/month, billed annually

Everything in Community, plus server-enforceable team value:

- Billable editors = owners + editors; viewers free (viewers already
  exist as a read-only role — free viewers match how QA leads share
  evidence with stakeholders)
- Audit-log export and longer artifact retention beyond the current
  seven-day local expiry
- Priority support channel and upgrade/backup tooling for self-hosted
  installs (packaging exists only as `scripts/local.py` today)
- Named support for runner enrollment and environment setup — the steps
  the manual audit shows are easiest to get wrong

Validation questions: per-editor vs. flat per-workspace (small teams may
prefer one flat price); whether audit export alone justifies the tier;
$15 vs. $25 vs. $40 per editor anchors.

### Enterprise — annual contract, custom

Everything in Team, plus: SSO/OIDC, advanced RBAC, secret-store-backed
credentials (today secrets sit in the `credential_secrets` PostgreSQL
table — see [architecture-conformance](architecture-conformance.md)),
retention and legal-deletion controls, SLA-backed support, and the
future isolated cloud execution service. Enterprise is **gated** on the
hosted-prerequisites list in the conformance doc: secret store,
OpenTelemetry, object storage, container packaging, isolated cloud
runner (gate G3). No Enterprise sale before those exist.

## Metering

Existing code already meters three things; the decision is which one
becomes *the* price meter and which stay safety limits:

| Candidate meter | Already tracked? | Role proposed |
| --- | --- | --- |
| Billable seats (owner/editor principals) | Yes — `members` table, migration 004 | **Primary price meter for Team** |
| Model tokens | Yes — `model_usage` ledger, never double-charged across retry/replay (`internal/control/intelligence.go`) | Runtime safety limit (token budgets), **not** the price meter during alpha |
| Runner jobs / artifacts | Yes — `jobs`, `artifact_objects` tables | Operational limits and retention tiers, not per-unit pricing initially |

Rationale: seats map to the buyer (a QA team), are predictable for the
customer, and align with roles the API already enforces. Token-based
pricing would punish exactly the exploratory usage G5 alpha needs, and
today's token accounting is a runes/4 estimate for the offline provider —
honest for budgeting, not for invoicing.

## Entitlement enforcement (design only — no code this milestone)

When tiers are validated, entitlement must be enforced server-side in the
control plane, never only hidden in the UI. The future design points are:

- A workspace entitlement record (e.g. tier + billable-seat count)
  checked in the same `wrap(role)` authorization path the API already
  uses (`internal/control`), so every endpoint inherits it.
- Seat admission at the existing member-management boundary
  (`PUT .../members/{principal}`): refuse a new billable editor above
  the tier limit, allow unlimited viewers.
- Runner enrollment and cloud-mode selection as entitlement checks in
  the execution gateway path, mirroring today's target-binding checks.
- Token budgets remain what they are today: per-profile safety limits in
  `intelligence.go`, independent of tier.

None of this is implemented by this milestone. The follow-on work is
sequenced in the manual audit and conformance docs.

## Validation plan

1. Burn down the manual-audit P0/P1 items first; re-run the G5 walkthrough
   (a second QA engineer setting up without developer help).
2. Five team interviews: current QA approval/evidence pain, who signs
   off, reaction to per-editor vs. flat workspace pricing, audit-export
   and retention value, self-hosted vs. hosted preference.
3. Only with positive signal: a pricing page/prototype and then the
   entitlement implementation milestone.

## What would change this decision

- A hosted/cloud runner lands (G3) with reviewed isolation — revisit SaaS
  tiers and per-minute/job metering then.
- Teams consistently ask for hosted convenience over self-hosting —
  revisit the hosted prerequisites order.
- Legal review recommends a different boundary for future modules —
  amend this record; the MIT core commitment does not change.
