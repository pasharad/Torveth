// ---------------------------------------------------------------------------
// 13.3 · Run workspace (plus 13.3F failure/decision flows and 13.3M dialogs)
// ---------------------------------------------------------------------------
function ctxRow(parent, y, label, value, sub, extra, sub2) {
  makeText(parent, label + ' label', label, 16, y + 2, 82, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(parent, label + ' value', value, 100, y, 176, 18, {
    size: 13,
    line: 18,
    weight: '600',
    color: C.textHeading,
  });
  makeText(parent, label + ' sub', sub, 100, y + 18, 176, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });
  if (sub2) {
    makeText(parent, label + ' sub 2', sub2, 100, y + 33, 176, 13, {
      size: 10,
      line: 13,
      weight: '400',
      color: C.textMuted,
    });
  }
  if (extra) {
    const isLink = extra === 'Change';
    makeText(parent, label + ' extra', extra, 276 - (isLink ? 44 : 32), y + 4, isLink ? 44 : 32, 13, {
      size: 10,
      line: 13,
      weight: isLink ? '600' : '400',
      color: isLink ? C.textHeading : C.textMuted,
    }, { align: 'RIGHT' });
  }
}

async function buildRun(root) {
  root.fills = [paint(C.canvas)];
  sidebar(root, 'Runs');
  await tick();

  // Header -------------------------------------------------------------------
  makeText(root, 'Page eyebrow', 'RUNS / CHECKOUT REGRESSION / R-2041', 260, 36, 700, 16, {
    size: 12,
    line: 16,
    weight: '700',
    color: C.textMuted,
  });
  makeText(root, 'Page title', 'Run r-2041', 260, 58, 180, 43, {
    size: 32,
    line: 43,
    weight: '700',
    color: C.textHeading,
  });
  const statePillX = 446;
  badge(root, statePillX, 70, 'Completed', 'success', { h: 26, fs: 12, lh: 16, padX: 9 });
  makeText(root, 'Run state caption', 'Run state — describes orchestration only, not quality', statePillX + badgeWidth('Completed', { fs: 12, padX: 9 }) + 10, 76, 300, 14, {
    size: 10,
    line: 14,
    weight: '400',
    color: C.textMuted,
  });
  makeText(root, 'Run meta line', 'Release gate v2 (published) for task TOR-1042 · Pre-release checkout regression', 260, 106, 720, 19, {
    size: 14,
    line: 19,
    weight: '400',
    color: C.textMuted,
  });
  wire(button(root, 1006, 62, 88, 42, 'Open task', 'secondary'), '13.1D · Task detail');
  button(root, 1102, 62, 114, 42, 'Export report', 'secondary');
  wire(button(root, 1224, 62, 176, 42, 'Record QA decision…', 'primary'), '13.3M · Run dialogs');

  // Outcome summary ----------------------------------------------------------
  const outcomes = [
    { label: 'Passed 7', tone: 'success' },
    { label: 'Failed 2', tone: 'error' },
    { label: 'Blocked 1', tone: 'warning' },
    { label: 'Skipped 1', tone: 'neutral' },
    { label: 'Inconclusive 1', tone: 'neutral' },
  ];
  let ox = 260;
  outcomes.forEach(function (o) {
    badge(root, ox, 132, o.label, o.tone, { h: 24, fs: 11, lh: 15, padX: 8 });
    ox += badgeWidth(o.label, { fs: 11, padX: 8 }) + 6;
  });
  // "Error 0" — tooling/infrastructure outcome: same neutral fill but a distinct
  // textMuted border stroke so it reads differently from Inconclusive.
  const errW = badgeWidth('Error 0', { fs: 11, padX: 8 });
  const errPill = makeFrame(root, 'Status · Error 0', ox, 132, errW, 24, {
    fill: C.neutralSurface,
    stroke: C.textMuted,
    radius: 6,
  });
  makeText(errPill, 'Label', 'Error 0', 0, 0, errW, 24, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.neutralText,
  }, { align: 'CENTER', valign: 'CENTER' });
  makeText(root, 'Outcomes caption', 'Execution outcomes — quality of tests', 260, 162, 300, 14, {
    size: 10,
    line: 14,
    weight: '400',
    color: C.textMuted,
  });
  makeText(root, 'Progress value', 'Processed 12 of 12 · Executed 11 (1 skipped)', 800, 132, 320, 17, {
    size: 12,
    line: 17,
    weight: '600',
    color: C.textPrimary,
  });
  makeText(root, 'Progress helper', 'Metric inspect: executed counts cases with at least one attempt', 800, 152, 340, 14, {
    size: 10,
    line: 14,
    weight: '400',
    color: C.textMuted,
  });
  makeText(root, 'Summary meta', '14 attempts · Finished 12:14 UTC', 1060, 134, 340, 17, {
    size: 12,
    line: 17,
    weight: '400',
    color: C.textMuted,
  }, { align: 'RIGHT' });

  // Column 1 · assessment, context, timeline ---------------------------------
  await tick();
  const assess = card(root, 'Final QA assessment', 260, 180, 292, 150);
  makeText(assess, 'Assessment eyebrow', 'FINAL QA ASSESSMENT', 16, 13, 140, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  const blockW = measure('Release blocked', 11, '700') + 16;
  badge(assess, 292 - 16 - blockW, 11, 'Release blocked', 'error', { h: 22, fs: 11, lh: 15, padX: 8 });
  makeText(assess, 'Assessment title', 'Not ready for release', 16, 36, 260, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  makeText(assess, 'Assessment body', '2 product failures with linked defects · 1 environment block (waived through 12 Jan)', 16, 64, 260, 48, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textPrimary,
  });
  makeText(assess, 'Assessment meta', 'Quality disposition: QA decision on task TOR-1042 · Conditional pass (human-confirmed)', 16, 114, 260, 28, {
    size: 10,
    line: 14,
    weight: '400',
    color: C.textMuted,
  });

  const context = card(root, 'Run context', 260, 338, 292, 286);
  makeText(context, 'Context title', 'Run context', 16, 14, 160, 22, {
    size: 16,
    line: 22,
    weight: '700',
    color: C.textHeading,
  });
  ctxRow(context, 40, 'TASK', 'TOR-1042', 'Pre-release regression', 'pinned');
  ctxRow(context, 84, 'WORKFLOW', 'Release gate · v2', 'Published · immutable', 'pinned');
  ctxRow(context, 128, 'TEST CYCLE', 'CY-118 · Initial testing', 'Assigned · 3 of 3 runs', 'Change');
  ctxRow(context, 172, 'EXECUTION', 'staging · Build #841', '12m 04s · timeout 20m', null, 'Workflow default');
  makeText(context, 'Context helper', 'Task and workflow version are pinned for the life of the run. Cycle membership can change and is audited.', 16, 226, 260, 45, {
    size: 10,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });

  const timeline = card(root, 'Activity timeline', 260, 632, 292, 258);
  makeText(timeline, 'Timeline title', 'Activity timeline', 16, 14, 180, 22, {
    size: 16,
    line: 22,
    weight: '700',
    color: C.textHeading,
  });
  makeText(timeline, 'Timeline meta', '6 events', 210, 18, 66, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  }, { align: 'RIGHT' });
  const events = [
    { time: '12:14', text: 'Run completed', actor: 'System', tone: 'neutral' },
    { time: '12:13', text: 'QA summary published by reporting agent', actor: 'Agent', tone: 'subtle' },
    { time: '12:12', text: 'Failure classification confirmed (Product failure)', actor: 'Human', tone: 'warning' },
    { time: '12:10', text: '2 failures classified as Product failure (proposal)', actor: 'Agent', tone: 'subtle' },
    { time: '12:06', text: 'Automated test retried checkout checks', actor: 'System', tone: 'neutral' },
    { time: '12:02', text: 'Run started by pasha', actor: 'Human', tone: 'warning' },
  ];
  makeRect(timeline, 'Timeline line', 51, 46, 1, 180, C.border);
  events.forEach(function (ev, i) {
    const ey = 40 + i * 32;
    makeText(timeline, 'Event time', ev.time, 16, ey, 38, 14, {
      size: 10,
      line: 14,
      weight: '500',
      color: C.textMuted,
    });
    makeEllipse(timeline, 'Timeline dot', 48, ey + 3, 7, ev.tone === 'warning' ? C.warningText : C.textMuted);
    badge(timeline, 56, ey - 2, ev.actor, ev.tone, { h: 18, fs: 9, lh: 12, padX: 6 });
    makeText(timeline, 'Event text', ev.text, 104, ey, 172, 24, {
      size: 10,
      line: 12,
      weight: '400',
      color: C.textPrimary,
    });
  });
  makeText(timeline, 'Timeline legend', 'Human · Agent · System actions are always distinguishable.', 16, 232, 260, 22, {
    size: 9,
    line: 11,
    weight: '500',
    color: C.textMuted,
  });

  // Column 2 · test cases grouped by suite ----------------------------------
  await tick();
  const cases = card(root, 'Test cases by suite', 566, 180, 368, 716);
  makeText(cases, 'Cases title', 'Test cases', 16, 14, 160, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  makeText(cases, 'Cases meta', '12 executions · 1 per case per run', 142, 20, 210, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  }, { align: 'RIGHT' });
  makeText(cases, 'Cases helper', 'A case in multiple suites executes once per run', 16, 42, 336, 14, {
    size: 10,
    line: 14,
    weight: '400',
    color: C.textMuted,
  });

  const suites = [
    {
      name: 'Checkout smoke',
      cases: [
        { title: 'Cart totals calculation', status: 'Passed', tone: 'success', meta: '1 attempt' },
        { title: 'Apply promo code', status: 'Failed', tone: 'error', meta: '2 attempts · Product failure · TOR-418', selected: true },
        { title: 'Order confirmation API', status: 'Failed', tone: 'error', meta: '2 attempts · Product failure · TOR-419' },
        { title: 'Guest checkout', status: 'Passed', tone: 'success', meta: '1 attempt' },
      ],
    },
    {
      name: 'Payments',
      cases: [
        { title: 'Wallet payment retry', status: 'Blocked', tone: 'warning', meta: '1 attempt · Environment / dependency' },
        { title: 'Card 3DS challenge', status: 'Inconclusive', tone: 'neutral', meta: '2 attempts · no failure recorded · needs rationale to record one' },
        { title: 'Refund confirmation', status: 'Passed', tone: 'success', meta: '1 attempt' },
      ],
    },
    {
      name: 'Account & address',
      cases: [
        { title: 'Saved address validation', status: 'Passed', tone: 'success', meta: '1 attempt' },
        { title: 'Login session persistence', status: 'Passed', tone: 'success', meta: '1 attempt' },
        { title: 'Address autocomplete', status: 'Skipped', tone: 'neutral', meta: '0 attempts · Skip reason: fixture data unavailable' },
      ],
    },
    {
      name: 'Order history',
      cases: [
        { title: 'Order list pagination', status: 'Passed', tone: 'success', meta: '1 attempt' },
        { title: 'Order detail summary', status: 'Passed', tone: 'success', meta: '1 attempt' },
      ],
    },
  ];

  let gy = 62;
  suites.forEach(function (suite) {
    makeText(cases, 'Suite · ' + suite.name, suite.name, 16, gy + 2, 220, 15, {
      size: 11,
      line: 15,
      weight: '700',
      color: C.textMuted,
      letterSpacing: 0.2,
    });
    makeText(cases, 'Suite count', suite.cases.length + ' cases', 260, gy + 2, 92, 15, {
      size: 11,
      line: 15,
      weight: '400',
      color: C.textMuted,
    }, { align: 'RIGHT' });
    gy += 20;
    suite.cases.forEach(function (tc) {
      const rf = makeFrame(cases, 'Test · ' + tc.title, 16, gy, 336, 38, {
        fill: tc.selected ? C.surfaceSubtle : null,
        stroke: tc.selected ? C.selected : null,
        radius: 8,
      });
      makeText(rf, 'Case title', tc.title, 10, 2, 220, 18, {
        size: 13,
        line: 18,
        weight: '600',
        color: C.textHeading,
      });
      makeText(rf, 'Case meta', tc.meta, 10, 22, 300, 13, {
        size: 10,
        line: 13,
        weight: '400',
        color: C.textMuted,
      });
      const bw = measure(tc.status, 10, '700') + 16;
      badge(rf, 336 - 10 - bw, 2, tc.status, tc.tone, { h: 20, fs: 10, lh: 13, padX: 7 });
      if (!tc.selected) makeRect(cases, 'Case divider', 26, gy + 38, 316, 1, C.border);
      gy += 39;
    });
    gy += 8;
  });

  // Column 3 · evidence viewer ------------------------------------------------
  await tick();
  const ev = card(root, 'Evidence viewer', 948, 180, 452, 716);
  const EX = 16;
  const EW = 420;
  makeText(ev, 'Evidence eyebrow', 'SELECTED TEST CASE · ATTEMPT 2 OF 2', EX, 12, 300, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(ev, 'Evidence title', 'Apply promo code', EX, 30, 240, 27, {
    size: 20,
    line: 27,
    weight: '700',
    color: C.textHeading,
  });
  const pfW = badgeWidth('Product failure', { fs: 11, padX: 8 });
  const failW = badgeWidth('Failed', { fs: 11, padX: 8 });
  const pfX = 452 - 16 - pfW;
  badge(ev, pfX - 6 - failW, 32, 'Failed', 'error', { h: 22, fs: 11, lh: 15, padX: 8 });
  badge(ev, pfX, 32, 'Product failure', 'outline', { h: 22, fs: 11, lh: 15, padX: 8 });
  makeText(ev, 'Failure caption', 'Failure record · classification', 452 - 16 - 170, 56, 170, 12, {
    size: 9,
    line: 12,
    weight: '500',
    color: C.textMuted,
  }, { align: 'RIGHT' });
  divider(ev, EX, 74, EW);

  // Attempts & retry history
  makeText(ev, 'Attempts heading', 'Attempts & retry history', EX, 82, 220, 19, {
    size: 14,
    line: 19,
    weight: '700',
    color: C.textHeading,
  });
  makeText(ev, 'Attempts meta', 'Preserved for audit · finality: latest completed attempt wins', EX, 104, EW, 14, {
    size: 10,
    line: 14,
    weight: '400',
    color: C.textMuted,
  });
  const attempts = [
    { n: 'Attempt 1 · 12:07 UTC', badge: 'Failed', reason: 'Retry reason: cart fixture was not reset' },
    { n: 'Attempt 2 · 12:10 UTC', badge: 'Failed', reason: 'Final attempt · defect TOR-418 linked' },
  ];
  attempts.forEach(function (a, i) {
    const ay = 122 + i * 36;
    makeText(ev, a.n + ' label', a.n, EX, ay, 180, 18, {
      size: 13,
      line: 18,
      weight: '600',
      color: C.textHeading,
    });
    const aw = badgeWidth(a.badge, { fs: 10, padX: 7 });
    badge(ev, 452 - 16 - aw, ay, a.badge, 'error', { h: 20, fs: 10, lh: 13, padX: 7 });
    makeText(ev, a.n + ' reason', a.reason, EX, ay + 19, EW, 14, {
      size: 10,
      line: 14,
      weight: '400',
      color: C.textMuted,
    });
  });
  makeText(ev, 'Attempts caption', 'Final outcome is derived by policy (latest completed attempt wins) and rendered from API fields.', EX, 196, EW, 26, {
    size: 10,
    line: 13,
    weight: '400',
    color: C.textMuted,
  });
  divider(ev, EX, 230, EW);

  // Evidence
  makeText(ev, 'Evidence heading', 'Evidence', EX, 238, 140, 19, {
    size: 14,
    line: 19,
    weight: '700',
    color: C.textHeading,
  });
  const policyW = badgeWidth('Policy · Required', { fs: 10, padX: 7 });
  badge(ev, 452 - 16 - policyW, 238, 'Policy · Required', 'warning', { h: 20, fs: 10, lh: 13, padX: 7 });
  function compareCard(x, label, value, sub, error) {
    const cc = makeFrame(ev, label + ' value', x, 266, 206, 62, {
      fill: C.surface,
      stroke: error ? C.errorText : C.border,
      radius: 10,
    });
    makeText(cc, 'Comparison label', label, 10, 7, 186, 13, {
      size: 10,
      line: 13,
      weight: '700',
      color: error ? C.errorText : C.textMuted,
      letterSpacing: 0.2,
    });
    makeText(cc, 'Comparison value', value, 10, 20, 186, 22, {
      size: 16,
      line: 22,
      weight: '700',
      color: error ? C.errorText : C.textHeading,
    });
    makeText(cc, 'Comparison context', sub, 10, 44, 186, 14, {
      size: 11,
      line: 14,
      weight: '400',
      color: C.textMuted,
    });
  }
  compareCard(EX, 'EXPECTED', 'Total $84.00', '2 items + SUMMER20', false);
  compareCard(EX + 214, 'ACTUAL', 'Total $96.00', 'Promo applied to 1 of 2 items', true);
  const callout = makeFrame(ev, 'Evidence metadata', EX, 336, EW, 44, {
    fill: C.surfaceSubtle,
    radius: 8,
  });
  makeText(callout, 'Evidence summary', 'Assertion mismatch · expected $84.00, received $96.00', 9, 5, EW - 18, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textPrimary,
  });
  makeText(callout, 'Evidence detail', 'POST /cart/promo · response 200', 9, 22, EW - 18, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });
  const availBadgeW = badgeWidth('Complete', { fs: 10, padX: 7 });
  badge(ev, EX, 388, 'Complete', 'success', { h: 20, fs: 10, lh: 13, padX: 7 });
  makeText(ev, 'Availability caption', 'Completeness is recorded when the result is finalized; availability reflects the binary now. Expired evidence keeps metadata and history.', EX + availBadgeW + 10, 386, EW - availBadgeW - 10, 40, {
    size: 10,
    line: 13,
    weight: '400',
    color: C.textMuted,
  });
  divider(ev, EX, 434, EW);

  // Failure classification
  makeText(ev, 'Classification heading', 'Failure classification', EX, 442, 220, 19, {
    size: 14,
    line: 19,
    weight: '700',
    color: C.textHeading,
  });
  makeText(ev, 'Classification meta', 'Applies to the failure record of attempt 2 · confirmed by human', EX, 463, EW, 14, {
    size: 10,
    line: 14,
    weight: '400',
    color: C.textMuted,
  });
  const classes = ['Product failure', 'Test definition', 'Test data / setup', 'Environment / dependency', 'Runner / tool', 'Inconclusive'];
  classes.forEach(function (label, i) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const selected = i === 0;
    const cf = makeFrame(ev, 'Classification · ' + label, EX + col * 214, 484 + row * 28, 206, 24, {
      fill: selected ? C.errorSurface : C.surface,
      stroke: selected ? C.errorText : C.border,
      radius: 6,
    });
    makeText(cf, 'Label', label, 0, 0, 206, 24, {
      size: 11,
      line: 15,
      weight: selected ? '700' : '500',
      color: selected ? C.errorText : C.textPrimary,
    }, { align: 'CENTER', valign: 'CENTER' });
  });
  const proposalChipW = badgeWidth('Agent proposal', { fs: 10, padX: 7 });
  badge(ev, EX, 576, 'Agent proposal', 'subtle', { h: 20, fs: 10, lh: 13, padX: 7 });
  makeText(ev, 'Proposal text', 'Product failure — pricing applies only one promotion; evidence trace 4f2c.', EX + proposalChipW + 10, 574, EW - proposalChipW - 10, 30, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textPrimary,
  });
  badge(ev, EX, 614, 'Human', 'warning', { h: 20, fs: 10, lh: 13, padX: 7 });
  makeText(ev, 'Confirmation text', 'Confirmed by Mina Ahmadi · 12:12 UTC · history retained', EX + badgeWidth('Human', { fs: 10, padX: 7 }) + 10, 612, EW - 70, 30, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textPrimary,
  });
  divider(ev, EX, 650, EW);

  // Defect reference
  const defect = makeFrame(ev, 'Defect reference', EX, 658, EW, 44, {
    fill: C.surfaceMuted,
    radius: 8,
  });
  makeText(defect, 'Defect line', 'TOR-418 · Cart total ignores stacked promo code', 9, 4, 330, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textHeading,
  });
  makeText(defect, 'Defect meta', 'Defect · Open · High · linked from failure of attempt 2', 9, 23, 270, 14, {
    size: 10,
    line: 14,
    weight: '400',
    color: C.textMuted,
  });
  badge(defect, EW - 9 - badgeWidth('Open', { fs: 10, padX: 7 }), 3, 'Open', 'error', { h: 20, fs: 10, lh: 13, padX: 7 });
  const defectLink = makeText(defect, 'Defect link', 'Create or link defect', EW - 9 - 115, 23, 115, 14, {
    size: 10,
    line: 14,
    weight: '600',
    color: C.textHeading,
  }, { align: 'RIGHT' });
  wire(defectLink, '13.3F · Failure & decision flows');
  return root;
}

// ---------------------------------------------------------------------------
// 13.3F · Failure & decision flows (specification frame)
// ---------------------------------------------------------------------------
function buildRunFailureFlow(root) {
  root.fills = [paint(C.surface)];
  makeText(root, 'Spec eyebrow', 'RUN WORKSPACE · FAILURE → DEFECT → DECISION FLOW · specification', 24, 36, 1000, 16, {
    size: 12,
    line: 16,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(root, 'Spec helper', 'Failure, defect and decision are separate records. Recommendations are never final decisions.', 24, 58, 800, 17, {
    size: 12,
    line: 17,
    weight: '400',
    color: C.textPrimary,
  });

  // LEFT · failure recording & classification -------------------------------
  const left = card(root, 'Failure recording & classification', 24, 110, 690, 570);
  makeText(left, 'Left title', 'Failure recording & classification', 16, 16, 420, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  function flowBadge(x, y, label, tone) {
    badge(left, x, y, label, tone, { h: 22, fs: 11, lh: 15, padX: 8 });
    return badgeWidth(label, { fs: 11, padX: 8 });
  }
  makeText(left, 'Row 1 text', 'A failed attempt may auto-create a failure record.', 160, 63, 514, 17, {
    size: 13,
    line: 17,
    weight: '400',
    color: C.textPrimary,
  });
  flowBadge(16, 60, 'Failed', 'error');
  makeText(left, 'Row 2 text', 'Diagnosable infrastructure errors may create a failure record.', 160, 103, 514, 17, {
    size: 13,
    line: 17,
    weight: '400',
    color: C.textPrimary,
  });
  flowBadge(16, 100, 'Error (tooling)', 'neutral');
  flowBadge(16, 140, 'Inconclusive', 'outline');
  flowBadge(16 + badgeWidth('Inconclusive', { fs: 11, padX: 8 }) + 6, 140, 'Blocked', 'outline');
  makeText(left, 'Row 3 text', 'Never auto-create a failure. A failure can be recorded explicitly with a specific problem and rationale.', 200, 141, 474, 36, {
    size: 13,
    line: 18,
    weight: '400',
    color: C.textPrimary,
  });
  makeText(left, 'Row 4 text', 'Shows a skip reason only. Never a failure classification.', 160, 189, 514, 17, {
    size: 13,
    line: 17,
    weight: '400',
    color: C.textPrimary,
  });
  flowBadge(16, 186, 'Skipped', 'outline');
  divider(left, 16, 232, 658);

  makeText(left, 'Classification heading', 'Failure classification', 16, 246, 260, 22, {
    size: 16,
    line: 22,
    weight: '700',
    color: C.textHeading,
  });
  const flowClasses = ['Product failure', 'Test definition', 'Test data / setup', 'Environment / dependency', 'Runner / tool', 'Inconclusive'];
  flowClasses.forEach(function (label, i) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const selected = i === 0;
    const cf = makeFrame(left, 'Flow classification · ' + label, 16 + col * 222, 280 + row * 28, 214, 24, {
      fill: selected ? C.errorSurface : C.surface,
      stroke: selected ? C.errorText : C.border,
      radius: 6,
    });
    makeText(cf, 'Label', label, 0, 0, 214, 24, {
      size: 11,
      line: 15,
      weight: selected ? '700' : '500',
      color: selected ? C.errorText : C.textPrimary,
    }, { align: 'CENTER', valign: 'CENTER' });
  });
  makeText(left, 'History eyebrow', 'PROPOSAL & CONFIRMATION HISTORY', 16, 352, 300, 13, {
    size: 10,
    line: 13,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  function historyRow(y, chip, chipTone, text) {
    const cw = badgeWidth(chip, { fs: 10, padX: 7 });
    badge(left, 16, y, chip, chipTone, { h: 20, fs: 10, lh: 13, padX: 7 });
    makeText(left, 'History text · ' + chip, text, 16 + cw + 10, y + 2, 658 - cw - 10, 16, {
      size: 12,
      line: 16,
      weight: '400',
      color: C.textPrimary,
    });
  }
  historyRow(372, 'Agent proposal', 'subtle', 'Product failure — pricing applies only one promotion; evidence trace 4f2c.');
  makeText(left, 'Then 1', 'then', 60, 398, 40, 13, {
    size: 10,
    line: 13,
    weight: '500',
    color: C.textMuted,
  });
  historyRow(416, 'Human', 'warning', 'Human confirmed · reason retained');
  makeText(left, 'Then 2', 'then', 60, 442, 40, 13, {
    size: 10,
    line: 13,
    weight: '500',
    color: C.textMuted,
  });
  historyRow(460, 'Reclassify', 'outline', 'Reclassify later: reason required, history append-only');
  historyRow(500, 'Defect', 'error', 'TOR-418 · linked from the failure record of attempt 2 — a defect never hides its failure.');

  // RIGHT · QA decision flow -------------------------------------------------
  const right = card(root, 'QA decision flow', 730, 110, 690, 570);
  makeText(right, 'Right title', 'QA decision flow', 16, 16, 300, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  makeText(right, 'Agent eyebrow', 'AGENT RECOMMENDATION · NOT FINAL', 16, 56, 400, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.warningText,
    letterSpacing: 0.2,
  });
  makeText(right, 'Agent body', 'The agent drafts a recommendation with rationale and evidence references. It is never recorded as the decision.', 16, 78, 658, 36, {
    size: 13,
    line: 18,
    weight: '400',
    color: C.textPrimary,
  });

  const record = makeFrame(right, 'Decision record', 16, 126, 658, 268, {
    fill: C.surfaceMuted,
    radius: 10,
  });
  makeText(record, 'Record eyebrow', 'DECISION RECORD', 16, 12, 200, 13, {
    size: 10,
    line: 13,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(record, 'Record scope', 'Scope · exactly one — task TOR-1042 or cycle CY-118', 16, 34, 500, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textPrimary,
  });
  selectControl(record, 16, 58, 300, 'Decision value', 'Conditional pass', {
    h: 38,
    helper: 'Options: Pass / Conditional pass / Fail / Blocked / Not assessed',
    helperH: 32,
  });
  makeText(record, 'Rationale label', 'Rationale', 16, 156, 200, 15, {
    size: 12,
    line: 15,
    weight: '600',
    color: C.textPrimary,
  });
  makeText(record, 'Rationale text', '2 product failures resolved; wallet environment block waived through 12 Jan.', 16, 174, 626, 16, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textPrimary,
  });
  makeText(record, 'References label', 'References', 16, 198, 200, 15, {
    size: 12,
    line: 15,
    weight: '600',
    color: C.textPrimary,
  });
  let rx = 16;
  ['Failure F-88', 'Defect TOR-418', 'Waiver WV-12'].forEach(function (r) {
    badge(record, rx, 218, r, 'outline', { h: 20, fs: 10, lh: 13, padX: 7 });
    rx += badgeWidth(r, { fs: 10, padX: 7 }) + 8;
  });
  makeText(record, 'Confirmed meta', 'Confirmed by Mina Ahmadi · human · decision.confirm capability', 16, 248, 626, 14, {
    size: 10,
    line: 14,
    weight: '500',
    color: C.textMuted,
  });

  const supersede = makeFrame(right, 'Supersession note', 16, 406, 658, 48, {
    fill: C.surfaceSubtle,
    radius: 8,
  });
  makeText(supersede, 'Supersession text', 'Decisions are immutable. A new decision supersedes the previous one — with a mandatory reason — and never edits or deletes it.', 10, 8, 638, 32, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textPrimary,
  });

  const waiver = makeFrame(right, 'Waiver note', 16, 466, 658, 48, {
    fill: C.surfaceSubtle,
    radius: 8,
  });
  makeText(waiver, 'Waiver text', 'A waiver never hides or replaces the failure or defect it references. Expired waivers stop justifying exceptions but remain in history.', 10, 8, 638, 32, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textPrimary,
  });

  makeText(root, 'Spec footer', 'Outcomes describe test quality · the run state describes orchestration · decisions are human-authored records.', 24, 710, 900, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });
  return root;
}

// ---------------------------------------------------------------------------
// 13.3M · Run dialogs (cancel run / record QA decision)
// ---------------------------------------------------------------------------
function buildRunDialogs(root) {
  root.fills = [paint(C.canvas)];

  // Left half · cancel run ---------------------------------------------------
  const cancelBody =
    'Cancel run r-2041 while it is queued, running or waiting for human action?\n' +
    'Pending manual activities and approvals will be marked cancelled\n' +
    'and stay visible in the activity timeline.\n' +
    'Completed results and evidence are preserved.\n' +
    '\n' +
    'Cancel reason (optional):';
  const d1 = modal(root, 'Cancel run', 0, 0, 720, 'Cancel run', cancelBody, [
    { label: 'Keep running', kind: 'secondary', w: 132 },
    { label: 'Cancel run', kind: 'danger', w: 124 },
  ], { h: 900, dw: 600, dh: 380, tag: 'Destructive', tagTone: 'error', bodyLineH: 18, bodySize: 13 });
  const reason = makeFrame(d1, 'Cancel reason input', 20, 168, 560, 44, {
    fill: C.surface,
    stroke: C.border,
    radius: 8,
  });
  makeText(reason, 'Reason placeholder', 'e.g. fixture data conflict during release window', 12, 0, 520, 44, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  }, { valign: 'CENTER' });
  makeText(d1, 'Dialog helper', 'Requires run.cancel capability. Actor and timestamp are recorded.', 20, 364, 560, 15, {
    size: 10,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });

  // Right half · record QA decision -----------------------------------------
  const decisionBody =
    'Scope: this task (TOR-1042) — exactly one target.\n' +
    'Recommendation on file: Conditional pass (agent).\n' +
    'Review, then confirm or change.\n';
  const d2 = modal(root, 'Record QA decision', 720, 0, 720, 'Record QA decision', decisionBody, [
    { label: 'Cancel', kind: 'secondary', w: 96 },
    { label: 'Confirm decision', kind: 'primary', w: 152 },
  ], { h: 900, dw: 560, dh: 430, tag: 'qa.decide required', tagTone: 'warning', bodyLineH: 18, bodySize: 13 });
  selectControl(d2, 20, 124, 520, 'Decision value', 'Conditional pass', {
    h: 44,
    helper: 'Options: Pass / Conditional pass / Fail / Blocked / Not assessed',
  });
  makeText(d2, 'Rationale label', 'Rationale', 20, 215, 200, 15, {
    size: 12,
    line: 15,
    weight: '600',
    color: C.textPrimary,
  });
  const rationale = makeFrame(d2, 'Rationale input', 20, 234, 520, 44, {
    fill: C.surface,
    stroke: C.border,
    radius: 8,
  });
  makeText(rationale, 'Rationale sample', '2 product failures resolved; wallet environment block waived through 12 Jan.', 12, 0, 496, 44, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textPrimary,
  }, { valign: 'CENTER' });
  makeText(d2, 'References label', 'References', 20, 292, 200, 15, {
    size: 12,
    line: 15,
    weight: '600',
    color: C.textPrimary,
  });
  let rrx = 20;
  ['Failure F-88', 'Defect TOR-418', 'Waiver WV-12'].forEach(function (r) {
    badge(d2, rrx, 312, r, 'outline', { h: 20, fs: 10, lh: 13, padX: 7 });
    rrx += badgeWidth(r, { fs: 10, padX: 7 }) + 8;
  });
  makeText(d2, 'Dialog helper', 'Confirmed decisions are immutable. A later decision supersedes this one with a mandatory reason.', 20, 414, 520, 15, {
    size: 10,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });
  return root;
}

// ---------------------------------------------------------------------------
// 13.3S · Run workspace interaction states
// ---------------------------------------------------------------------------
function buildRunStates(root) {
  stateStrip(root, 'RUN WORKSPACE', [
    {
      tag: 'running',
      tone: 'loading',
      headline: 'Run in progress · 8 of 12',
      body: 'Show elapsed time, live progress and the current activity. Completed case results and evidence stay readable while the run continues.',
    },
    {
      tag: 'waiting human',
      tone: 'warning',
      headline: 'Waiting for human · Manual activity',
      body: 'The run pauses (waiting_kind: manual_activity). Show the assigned person, the steps to perform, and that submitting results is not an approval.',
    },
    {
      tag: 'cancelled',
      tone: 'disabled',
      headline: 'Run cancelled',
      body: 'Pending manual activities and approvals are marked cancelled and visible in the timeline with actor and reason. Nothing silently disappears.',
    },
    {
      tag: 'failed',
      tone: 'error',
      headline: 'Run failed',
      body: 'Keep results, attempts and evidence readable. Show failure scope and where to inspect it. A failed run can still join a cycle.',
    },
    {
      tag: 'evidence expired',
      tone: 'disabled',
      headline: 'Evidence unavailable',
      body: 'Binary expired or unavailable: completeness stays as recorded at finalization. Metadata, history and metrics remain queryable.',
    },
  ]);
  return root;
}
