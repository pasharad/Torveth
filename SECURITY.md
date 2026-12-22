# Security policy

## Supported versions

Torveth is in early development and is released from `main`. Security fixes
land on `main` first; there are no supported release branches yet. If you are
running anything other than the latest `main`, please upgrade before
reporting, unless the issue reproduces on `main` as well.

| Version | Supported |
| --- | --- |
| Latest `main` | Yes |
| Older commits | No |

## Reporting a vulnerability

Please do not open a public issue with exploit details, proof-of-concept code,
or instructions for reproducing a vulnerability.

Instead:

1. If private vulnerability reporting is available for this repository
   (the **Security → Report a vulnerability** tab on GitHub), use it.
2. Otherwise, open a GitHub issue with only a short subject line such as
   "security report" — no technical details — and the maintainer will arrange
   a private channel with you.

Include, privately, as much of the following as you can: the affected
component and commit, a description of the impact, and reproduction steps or
a proof of concept. Please give the maintainer a reasonable opportunity to
fix the issue before disclosing it publicly.

We aim to acknowledge reports within a few days and to keep reporters
informed as a fix is prepared. Torveth is maintained on a best-effort basis;
there is no guaranteed response time or bounty program.

## Scope and hardening notes

Torveth is a local, single-user development tool by design. Understanding
that boundary helps avoid false reports:

- The development stack listens on loopback only. HTTP and gRPC have no TLS,
  and the development Temporal server is unauthenticated. These ports must
  never be exposed beyond loopback or pointed at production data.
- API access uses locally provisioned bearer tokens (no public signup).
  Anyone with local access to a running stack and its token file
  (`bin/manual/owner.json`) effectively has owner access; treat those files
  as credentials.
- The local runner executes operator-approved checks (HTTP, pytest,
  Playwright) against pre-registered targets. Only enroll targets you
  trust, and only run reviewed local code.
- Runtime adapters enforce input contracts, deadlines, and output limits,
  but there is no OS-level memory or process isolation in the local
  adapters. Do not run untrusted code through them.

In-scope reports include authentication or authorization bypasses in the
control API, approval/hash-binding flaws that let an unapproved plan run,
runner credential or target-alias confusion, and path traversal or
information disclosure in artifact handling — even within the loopback
model, if they break the guarantees above.

Thank you for helping keep Torveth and its users safe.
