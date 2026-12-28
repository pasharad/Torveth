// ---------------------------------------------------------------------------
// 13.3 · Run workspace
// ---------------------------------------------------------------------------
function ctxRow(parent, y, label, value, sub) {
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
}

function buildRun(root) {
  root.fills = [paint(C.canvas)];
  sidebar(root, 'Runs');

  // Header -------------------------------------------------------------------
  makeText(root, 'Page eyebrow', 'RUNS / CHECKOUT REGRESSION / R-2041', 260, 40, 700, 16, {
    size: 12,
    line: 16,
    weight: '700',
    color: C.textMuted,
  });
  makeText(root, 'Page title', 'Run r-2041', 260, 66, 200, 43, {
    size: 32,
    line: 43,
    weight: '700',
    color: C.textHeading,
  });
  badge(root, 438, 77, 'Completed', 'success', { h: 26, fs: 12, lh: 16, padX: 9 });
  makeText(root, 'Run meta line', 'Release gate v2 (published) for TASK-1042 Pre-release regression in test cycle TC-118.', 260, 114, 760, 19, {
    size: 14,
    line: 19,
    weight: '400',
    color: C.textMuted,
  });
  button(root, 1006, 68, 88, 42, 'Open task', 'secondary');
  button(root, 1102, 68, 114, 42, 'Export report', 'secondary');
  button(root, 1224, 68, 176, 42, 'Record QA decision', 'primary');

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
    badge(root, ox, 142, o.label, o.tone, { h: 28, fs: 12, lh: 16, padX: 10 });
    ox += badgeWidth(o.label, { fs: 12, padX: 10 }) + 6;
  });
  makeText(root, 'Progress label', 'Progress', 760, 147, 60, 18, {
    size: 12,
    line: 18,
    weight: '500',
    color: C.textMuted,
  });
  makeRect(root, 'Progress track', 824, 154, 86, 4, C.border, { radius: 2 });
  makeRect(root, 'Progress fill', 824, 154, 86, 4, C.navigation, { radius: 2 });
  makeText(root, 'Progress value', '12 of 12 cases', 920, 147, 116, 18, {
    size: 12,
    line: 18,
    weight: '400',
    color: C.textMuted,
  });
  makeText(root, 'Summary meta', '14 attempts · Finished 12:14 UTC', 1060, 147, 340, 18, {
    size: 12,
    line: 18,
    weight: '400',
    color: C.textMuted,
  }, { align: 'RIGHT' });

  // Column 1 · assessment, context, timeline ---------------------------------
  const assess = card(root, 'Final QA assessment', 260, 180, 292, 146);
  makeText(assess, 'Assessment eyebrow', 'FINAL QA ASSESSMENT', 16, 14, 140, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  const blockW = measure('Release blocked', 11, '700') + 16;
  badge(assess, 292 - 16 - blockW, 11, 'Release blocked', 'error', { h: 22, fs: 11, lh: 15, padX: 8 });
  makeText(assess, 'Assessment title', 'Not ready for release', 16, 38, 260, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  makeText(assess, 'Assessment body', '2 product failures and 1 environment block. Resolve or waive before release.', 16, 70, 260, 36, {
    size: 13,
    line: 18,
    weight: '400',
    color: C.textPrimary,
  });
  makeText(assess, 'Assessment meta', 'Assessed by policy · Release gate v2', 16, 114, 260, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });

  const context = card(root, 'Run context', 260, 338, 292, 228);
  makeText(context, 'Context title', 'Run context', 16, 14, 160, 22, {
    size: 16,
    line: 22,
    weight: '700',
    color: C.textHeading,
  });
  makeText(context, 'Context meta', 'Pinned at start', 180, 18, 96, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  }, { align: 'RIGHT' });
  ctxRow(context, 44, 'TASK', 'TASK-1042', 'Pre-release regression');
  ctxRow(context, 86, 'WORKFLOW', 'Release gate · v2', 'Published · immutable version');
  ctxRow(context, 128, 'TEST CYCLE', 'TC-118', '4 suites · 12 cases');
  ctxRow(context, 170, 'EXECUTION', 'staging · Build #841', 'android-pixel-7 · 12m 04s');

  const timeline = card(root, 'Activity timeline', 260, 578, 292, 282);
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
    { time: '12:14', text: 'Run completed · final assessment recorded', tone: 'nav' },
    { time: '12:13', text: 'Reporting agent published QA summary', tone: 'muted' },
    { time: '12:12', text: 'Mina Ahmadi confirmed defect TOR-419', tone: 'muted' },
    { time: '12:10', text: 'AI Agent classified 2 failures as Product failure', tone: 'error' },
    { time: '12:06', text: 'Automated Test re-ran failed checkout checks', tone: 'muted' },
    { time: '12:02', text: 'Run started from Release gate v2 by pasha', tone: 'nav' },
  ];
  makeRect(timeline, 'Timeline line', 78, 51, 1, 182, C.border);
  events.forEach(function (ev, i) {
    const ey = 46 + i * 36;
    makeText(timeline, 'Event time', ev.time, 16, ey + 1, 52, 15, {
      size: 11,
      line: 15,
      weight: '500',
      color: C.textMuted,
    });
    makeEllipse(timeline, 'Timeline dot', 75, ey + 5, 7, ev.tone === 'error' ? C.errorText : ev.tone === 'nav' ? C.navigation : C.textMuted);
    makeText(timeline, 'Event text', ev.text, 92, ey, 184, 32, {
      size: 12,
      line: 16,
      weight: '400',
      color: C.textPrimary,
    });
  });

  // Column 2 · test cycles grouped by suite ----------------------------------
  const cases = card(root, 'Test cases by suite', 566, 180, 368, 680);
  makeText(cases, 'Cases title', 'Test cases', 16, 14, 160, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  makeText(cases, 'Cases meta', '12 cases · 4 suites', 220, 19, 132, 16, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  }, { align: 'RIGHT' });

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
        { title: 'Card 3DS challenge', status: 'Inconclusive', tone: 'neutral', meta: '2 attempts · Test data / setup' },
        { title: 'Refund confirmation', status: 'Passed', tone: 'success', meta: '1 attempt' },
      ],
    },
    {
      name: 'Account & address',
      cases: [
        { title: 'Saved address validation', status: 'Passed', tone: 'success', meta: '1 attempt' },
        { title: 'Login session persistence', status: 'Passed', tone: 'success', meta: '1 attempt' },
        { title: 'Address autocomplete', status: 'Skipped', tone: 'neutral', meta: '0 attempts · Test data / setup' },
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

  let gy = 46;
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
    gy += 22;
    suite.cases.forEach(function (tc) {
      const rf = makeFrame(cases, 'Test · ' + tc.title, 16, gy, 336, 39, {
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
      makeText(rf, 'Case meta', tc.meta, 10, 21, 300, 15, {
        size: 11,
        line: 15,
        weight: '400',
        color: C.textMuted,
      });
      const bw = measure(tc.status, 11, '700') + 16;
      badge(rf, 336 - 10 - bw, 3, tc.status, tc.tone, { h: 21, fs: 10, lh: 14, padX: 7 });
      if (!tc.selected) makeRect(cases, 'Case divider', 26, gy + 39, 316, 1, C.border);
      gy += 41;
    });
    gy += 6;
  });

  // Column 3 · evidence viewer in test-case + attempt context ----------------
  const ev = card(root, 'Evidence viewer', 948, 180, 452, 680);
  const EX = 16;
  const EW = 420;
  makeText(ev, 'Evidence eyebrow', 'SELECTED TEST CASE · ATTEMPT 2 OF 2', EX, 14, 300, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(ev, 'Evidence title', 'Apply promo code', EX, 32, 240, 27, {
    size: 20,
    line: 27,
    weight: '700',
    color: C.textHeading,
  });
  const pfW = measure('Product failure', 11, '700') + 16;
  const failW = measure('Failed', 11, '700') + 16;
  const pfX = 452 - 16 - pfW;
  badge(ev, pfX - 6 - failW, 35, 'Failed', 'error', { h: 22, fs: 11, lh: 15, padX: 8 });
  badge(ev, pfX, 35, 'Product failure', 'outline', { h: 22, fs: 11, lh: 15, padX: 8 });
  makeText(ev, 'Evidence meta', 'Checkout smoke / Cart pricing · Test attempt 2 · 12:10 UTC', EX, 64, EW, 16, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  });
  divider(ev, EX, 90, EW);

  // Attempts & retry history
  makeText(ev, 'Attempts heading', 'Attempts & retry history', EX, 100, 220, 19, {
    size: 14,
    line: 19,
    weight: '700',
    color: C.textHeading,
  });
  makeText(ev, 'Attempts meta', 'Preserved for audit', EX + 230, 102, 190, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  }, { align: 'RIGHT' });
  const attempts = [
    { n: 'Attempt 1', time: '12:07 UTC', badge: 'Failed', tone: 'error', right: 'Test data / setup · retried', reason: 'Retry reason: cart fixture was not reset' },
    { n: 'Attempt 2', time: '12:10 UTC', badge: 'Failed', tone: 'error', right: 'Product failure · final', reason: 'Retried after fixture reset · Defect TOR-418 linked' },
  ];
  attempts.forEach(function (a, i) {
    const ay = 126 + i * 40;
    makeText(ev, a.n + ' label', a.n, EX, ay, 68, 18, {
      size: 13,
      line: 18,
      weight: '600',
      color: C.textHeading,
    });
    makeText(ev, a.n + ' time', a.time, EX + 70, ay + 1, 60, 15, {
      size: 11,
      line: 15,
      weight: '400',
      color: C.textMuted,
    });
    const aw = measure(a.badge, 10, '700') + 14;
    badge(ev, EX + 138, ay - 1, a.badge, a.tone, { h: 20, fs: 10, lh: 13, padX: 7 });
    makeText(ev, a.n + ' classification', a.right, EX + 138 + aw + 10, ay + 1, 420 - 138 - aw - 10, 15, {
      size: 11,
      line: 15,
      weight: '500',
      color: C.textPrimary,
    }, { align: 'RIGHT' });
    makeText(ev, a.n + ' reason', a.reason, EX, ay + 19, EW, 15, {
      size: 11,
      line: 15,
      weight: '400',
      color: C.textMuted,
    });
  });
  divider(ev, EX, 212, EW);

  // Evidence
  makeText(ev, 'Evidence heading', 'Evidence', EX, 222, 140, 19, {
    size: 14,
    line: 19,
    weight: '700',
    color: C.textHeading,
  });
  makeText(ev, 'Open evidence link', 'Open full evidence', EX + 260, 224, 160, 15, {
    size: 11,
    line: 15,
    weight: '600',
    color: C.textHeading,
  }, { align: 'RIGHT' });
  makeText(ev, 'Evidence source', 'Captured from attempt 2 · cart-promo-2.png · trace 4f2c', EX, 243, EW, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });
  function compareCard(x, label, value, sub, error) {
    const cc = makeFrame(ev, label + ' value', x, 263, 206, 64, {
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
    makeText(cc, 'Comparison value', value, 10, 21, 186, 22, {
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
  const callout = makeFrame(ev, 'Evidence metadata', EX, 335, EW, 44, {
    fill: C.surfaceSubtle,
    radius: 8,
  });
  makeText(callout, 'Evidence summary', 'Assertion mismatch · expected $84.00, received $96.00', 9, 5, EW - 18, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textPrimary,
  });
  makeText(callout, 'Evidence detail', '12:10 UTC · POST /cart/promo · response 200 OK', 9, 22, EW - 18, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });
  divider(ev, EX, 389, EW);

  // Failure classification
  makeText(ev, 'Classification heading', 'Failure classification', EX, 399, 220, 19, {
    size: 14,
    line: 19,
    weight: '700',
    color: C.textHeading,
  });
  makeText(ev, 'Classification meta', 'Applies to attempt 2', EX + 240, 401, 180, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  }, { align: 'RIGHT' });
  const classes = ['Product failure', 'Test definition', 'Test data / setup', 'Environment / dependency', 'Runner / tool', 'Inconclusive'];
  classes.forEach(function (label, i) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const selected = i === 0;
    const cf = makeFrame(ev, 'Classification · ' + label, EX + col * 214, 424 + row * 30, 206, 24, {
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
  divider(ev, EX, 518, EW);

  // Defect reference and agent / human outputs
  const defect = makeFrame(ev, 'Defect reference', EX, 527, EW, 42, {
    fill: C.surfaceMuted,
    radius: 8,
  });
  makeText(defect, 'Defect line', 'TOR-418 · Cart total ignores stacked promo code', 9, 4, 330, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textHeading,
  });
  makeText(defect, 'Defect meta', 'Defect · Open · High · linked from attempt 2', 9, 22, 340, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });
  badge(defect, EW - 9 - measure('Open', 10, '700') - 14, 11, 'Open', 'error', { h: 20, fs: 10, lh: 13, padX: 7 });

  function outputBox(x, eyebrow, body, meta) {
    const ob = makeFrame(ev, eyebrow, x, 575, 206, 78, {
      fill: C.surfaceMuted,
      radius: 8,
    });
    makeText(ob, 'Output eyebrow', eyebrow, 8, 6, 190, 13, {
      size: 10,
      line: 13,
      weight: '700',
      color: C.textMuted,
      letterSpacing: 0.2,
    });
    makeText(ob, 'Output body', body, 8, 21, 190, 30, {
      size: 11,
      line: 15,
      weight: '400',
      color: C.textPrimary,
    });
    makeText(ob, 'Output meta', meta, 8, 55, 190, 14, {
      size: 10,
      line: 14,
      weight: '500',
      color: C.textMuted,
    });
  }
  outputBox(EX, 'AI AGENT · FAILURE TRIAGE', 'Pricing applies only one promotion; trace 4f2c.', 'Confidence 0.86 · suggested Product');
  outputBox(EX + 214, 'HUMAN STEP · QA REVIEW', 'Confirmed on staging build #841. Release sign-off blocked.', 'Mina Ahmadi · 12:12 UTC');
  return root;
}

function buildRunStates(root) {
  stateStrip(root, 'RUN WORKSPACE', [
    {
      tag: 'running',
      tone: 'loading',
      headline: 'Run in progress · 8 of 12',
      body: 'Show elapsed time, live progress, and the current step. Completed case results and evidence stay readable while the run continues.',
    },
    {
      tag: 'evidence error',
      tone: 'error',
      headline: 'Evidence unavailable',
      body: 'Keep the test case, attempt history, and classification visible. Explain the capture failure and offer Retry; don’t collapse the workspace.',
    },
    {
      tag: 'awaiting approval',
      tone: 'warning',
      headline: 'Waiting for approval',
      body: 'Approval is a decision gate, not human execution. Show what is being approved, the pinned artifact version, and who may decide.',
    },
    {
      tag: 'empty test cycle',
      tone: 'disabled',
      headline: 'No test cycle selected',
      body: 'When a run has no cycle, show Run-level history only and a disabled “Assess” action with the reason. Do not invent case results.',
    },
    {
      tag: 'completed',
      tone: 'success',
      headline: 'Run completed · QA assessment',
      body: 'Keep all attempts, evidence, defect links, and agent / human outputs. Passing cases never hide failure classifications or waivers.',
    },
  ]);
  return root;
}
