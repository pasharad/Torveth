# Accessibility

Torveth aims to make its web interface, Workflow Studio, usable by as many
people as possible, including people who use assistive technology. This page
states our commitment, the environments we test in, what we know is still
limited, and how to report a barrier.

## Our commitment

We aim for Studio to conform to the
[Web Content Accessibility Guidelines (WCAG) 2.2 level AA](https://www.w3.org/TR/WCAG22/),
and we treat accessibility as part of every milestone's definition of done
rather than a separate polish phase:

- Interactive controls are real buttons, inputs, and selects with visible
  labels (the Playwright suite drives the app by accessible name and role).
- Keyboard operation is expected to work for the main journeys: creating
  workspaces, projects, and workflows; validating and publishing; starting a
  run; approving or rejecting; and reading the test report.
- Status is never conveyed by color, position, or icon alone, and design
  tokens are shared between the handoff design and the built app so contrast
  decisions stay consistent.
- Layouts are checked at desktop size and at a 390px phone width in the
  browser test suite, and the main surfaces must remain usable without
  horizontal scrolling at that width.
- Motion is decorative and always has a static equivalent: Studio honors
  `prefers-reduced-motion: reduce` by turning off card assembly, edge
  envelopes, pulsing halos, success/failure moments and dialog/drawer
  transitions. State remains readable as text and color without motion.

Torveth has **not yet had an independent accessibility audit**, and WCAG
conformance is a goal we measure against, not a certified claim. If any part
of the app does not work for you, that is a bug we want to hear about — see
[Reporting a barrier](#reporting-a-barrier).

## Supported environments

Automation and day-to-day development use the environments below. Studio is a
standard React/TypeScript web app, so other modern browsers will generally
work, but only these are exercised by the test suite we run before merging:

- **Browsers:** Chromium (Playwright's bundled Chromium) and locally
  installed Chrome (`TORVETH_TEST_CHROME=1`). Screenshots and traces are off
  by default because the tests enter a real development credential.
- **Operating system for the local stack:** macOS is the documented
  single-user setup (`make up` / `make sdk-up`). Node.js 22.12+ or 24 LTS,
  Go 1.25+, Python 3.12, PostgreSQL 14+, and the Temporal CLI are required.
- **Viewport:** desktop (for example 1440×900) and small-phone width
  (390×844, used by the visual and layout checks).

Assistive-technology testing so far has been keyboard-only plus automated
role/name driving through Playwright. We do not yet publish screen-reader
test results, and we welcome reports from screen-reader, voice-control, and
switch-device users.

## Known limitations

- **Graph canvas.** Workflows are drawn on a React Flow canvas that supports
  dragging nodes by their step header. Dragging has no direct keyboard
  equivalent on the canvas itself. The supported alternative is built in:
  nodes can be inspected and edited under **Browse nodes**, and positions can
  be entered numerically under **Canvas position** in node settings.
- **Canvas-only spatial information.** Edges and layout on the canvas are
  visual; the same information is available in text form in the node list,
  validation errors (which include `node_id` when one applies), the
  execution-path view, and the exported run JSON.
- **Session behavior.** Studio keeps the provisioned bearer token only in
  memory and forgets it on reload or sign-out, by design. Re-entering the
  token after a reload is expected behavior, not a defect.
- **Loopback development setup.** The documented stack is a trusted local
  development environment with unauthenticated loopback services. Setting it
  up requires command-line tools (Go, Node, Python, PostgreSQL, Temporal);
  there is no hosted demo to evaluate the UI without installing them.

## Reporting a barrier

Please report accessibility barriers as bugs — they are. Use the
[accessibility issue template](https://github.com/pasharad/Torveth/issues/new?template=accessibility_barrier.yml)
or open a regular issue, and include as much of this as you can:

- What you were trying to do, and where (page or dialog)
- The barrier: what happened, and what you expected
- Your environment: browser and version, operating system, viewport size,
  and assistive technology if you use one
- Whether a keyboard-only or text alternative worked around it

Reports with screenshots or short screen recordings are welcome but never
required. Accessibility reports are triaged like other defects; if a barrier
blocks a main journey, please say so — that helps us prioritize the fix.
