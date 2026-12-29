// ---------------------------------------------------------------------------
// 13.2 · Workflow builder
// ---------------------------------------------------------------------------
const PALETTE_STEPS = [
  { name: 'AI Agent', desc: 'Model-backed analysis' },
  { name: 'Agent Team', desc: 'Coordinated roles and handoffs', selected: true },
  { name: 'Human', desc: 'Person performs the work' },
  { name: 'Automated Test', desc: 'Run a test case or suite' },
  { name: 'Approval', desc: 'Decision gate on evidence' },
  { name: 'Condition / Branch', desc: 'Route by outcome or data' },
  { name: 'Integration', desc: 'Call an external system' },
  { name: 'Data / Context', desc: 'Load or transform context' },
  { name: 'Reporting', desc: 'Summarize or publish results' },
];

function flowNode(parent, x, y, category, title, opt) {
  opt = opt || {};
  const n = makeFrame(parent, 'Node · ' + title, x, y, 220, 44, {
    fill: C.surface,
    stroke: opt.selected ? C.navigation : C.border,
    strokeWeight: opt.selected ? 2 : 1,
    radius: 10,
  });
  makeText(n, 'Category', category, 10, 3, 200, 13, {
    size: 10,
    line: 13,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(n, 'Title', title, 10, 18, 200, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textHeading,
  });
  const portFill = opt.selected ? C.navigation : C.surface;
  const portStroke = opt.selected ? C.navigation : C.textMuted;
  makeEllipse(n, 'Input port', 107, -3, 6, portFill, { stroke: portStroke });
  if (opt.branch) {
    makeEllipse(n, 'Output port left', 67, 41, 6, portFill, { stroke: portStroke });
    makeEllipse(n, 'Output port right', 147, 41, 6, portFill, { stroke: portStroke });
  } else {
    makeEllipse(n, 'Output port', 107, 41, 6, portFill, { stroke: portStroke });
  }
  return n;
}

function connector(parent, x, y, w, h) {
  return makeRect(parent, 'Connector', x, y, w, h, C.textMuted, { opacity: 0.65 });
}

function buildBuilder(root) {
  root.fills = [paint(C.canvas)];
  sidebar(root, 'Workflows');

  // Top bar ------------------------------------------------------------------
  const top = makeFrame(root, 'Workflow header', 220, 0, 1220, 76, { fill: C.surface });
  makeRect(top, 'Header border', 0, 75, 1220, 1, C.border);
  makeText(top, 'Breadcrumb', 'CHECKOUT REGRESSION / WORKFLOW', 24, 11, 500, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(top, 'Workflow title', 'Release gate', 24, 29, 160, 27, {
    size: 20,
    line: 27,
    weight: '700',
    color: C.textHeading,
  });
  const draftW = badgeWidth('Draft v3', { fs: 11, padX: 8 });
  const pinnedW = badgeWidth('Published v2 pinned', { fs: 11, padX: 8 });
  badge(top, 176, 32, 'Draft v3', 'neutral', { h: 22, fs: 11, lh: 15 });
  badge(top, 176 + draftW + 8, 32, 'Published v2 pinned', 'subtle', { h: 22, fs: 11, lh: 15 });
  makeText(top, 'Save meta', 'Saved 4 min ago · owner pasha', 176 + draftW + 8 + pinnedW + 14, 36, 250, 15, {
    size: 11,
    line: 15,
    weight: '500',
    color: C.textMuted,
  });
  button(top, 774, 18, 126, 40, 'Version history', 'secondary');
  button(top, 908, 18, 100, 40, 'Save draft', 'secondary');
  button(top, 1016, 18, 84, 40, 'Validate', 'secondary');
  button(top, 1108, 18, 88, 40, 'Publish', 'primary');

  // Node palette -------------------------------------------------------------
  const palette = makeFrame(root, 'Node palette', 220, 76, 224, 824, { fill: C.surface });
  makeRect(palette, 'Palette border', 223, 0, 1, 824, C.border);
  makeText(palette, 'Palette eyebrow', 'NODE PALETTE', 16, 16, 190, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(palette, 'Palette title', 'Add a step', 16, 34, 190, 22, {
    size: 16,
    line: 22,
    weight: '700',
    color: C.textHeading,
  });
  makeText(palette, 'Palette helper', 'Drag a step to the canvas.', 16, 60, 190, 16, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  });
  const paletteSearch = makeFrame(palette, 'Search steps', 16, 86, 192, 32, {
    fill: C.surface,
    stroke: C.border,
    radius: 8,
  });
  makeText(paletteSearch, 'Placeholder', 'Search steps', 10, 0, 172, 32, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  }, { valign: 'CENTER' });

  PALETTE_STEPS.forEach(function (step, i) {
    const sy = 132 + i * 46;
    const item = makeFrame(palette, 'Palette · ' + step.name, 16, sy, 192, 42, {
      fill: step.selected ? C.surfaceSubtle : C.surfaceMuted,
      stroke: step.selected ? C.selected : null,
      radius: 8,
    });
    makeText(item, 'Step name', step.name, 10, 4, 172, 16, {
      size: 12,
      line: 16,
      weight: '600',
      color: step.selected ? C.textHeading : C.textPrimary,
    });
    makeText(item, 'Step description', step.desc, 10, 21, 172, 13, {
      size: 10,
      line: 13,
      weight: '400',
      color: C.textMuted,
    });
  });

  const note = makeFrame(palette, 'Approval vs Human note', 16, 570, 192, 112, {
    fill: C.surfaceMuted,
    radius: 10,
  });
  makeText(note, 'Note eyebrow', 'APPROVAL ≠ HUMAN STEP', 11, 11, 170, 15, {
    size: 10,
    line: 13,
    weight: '700',
    color: C.textHeading,
    letterSpacing: 0.2,
  });
  makeText(note, 'Note body', 'Approval is a decision gate. Add a Human step when a person must perform QA work.', 11, 32, 170, 64, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textPrimary,
  });
  makeText(palette, 'Palette footer', '9 activity categories', 16, 790, 192, 15, {
    size: 11,
    line: 15,
    weight: '500',
    color: C.textMuted,
  });

  // Canvas -------------------------------------------------------------------
  const canvas = card(root, 'Workflow canvas', 464, 96, 636, 474, { radius: 14 });
  makeText(canvas, 'Canvas eyebrow', 'DRAFT V3 · CANVAS', 18, 13, 260, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(canvas, 'Canvas title', 'Release gate workflow', 18, 30, 320, 22, {
    size: 16,
    line: 22,
    weight: '700',
    color: C.textHeading,
  });
  makeText(canvas, 'Canvas meta', '8 nodes · 2 parallel paths', 396, 32, 222, 16, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  }, { align: 'RIGHT' });

  const laneA = makeFrame(canvas, 'Parallel path A', 24, 182, 282, 140, {
    fill: C.surfaceMuted,
    radius: 10,
  });
  const laneB = makeFrame(canvas, 'Parallel path B', 330, 182, 282, 140, {
    fill: C.surfaceMuted,
    radius: 10,
  });
  makeText(laneA, 'Path label', 'PATH A · SPECIALIST', 12, 5, 200, 13, {
    size: 10,
    line: 13,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(laneB, 'Path label', 'PATH B · HUMAN', 12, 5, 200, 13, {
    size: 10,
    line: 13,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });

  // Connectors are drawn above lane backgrounds and below node cards.
  connector(canvas, 317, 108, 2, 16);                     // context -> condition
  connector(canvas, 279, 168, 2, 12);                     // condition -> left
  connector(canvas, 165, 179, 116, 2);
  connector(canvas, 164, 180, 2, 26);
  connector(canvas, 355, 168, 2, 12);                     // condition -> right
  connector(canvas, 356, 179, 116, 2);
  connector(canvas, 470, 180, 2, 26);
  connector(canvas, 164, 250, 2, 20);                     // agent team -> automated test
  connector(canvas, 470, 250, 2, 20);                     // human -> AI agent
  connector(canvas, 164, 314, 2, 14);                     // lane A merge
  connector(canvas, 165, 327, 154, 2);
  connector(canvas, 470, 314, 2, 14);                     // lane B merge
  connector(canvas, 317, 327, 154, 2);
  connector(canvas, 317, 327, 2, 11);
  connector(canvas, 317, 382, 2, 16);                     // approval -> reporting

  flowNode(canvas, 208, 64, 'DATA / CONTEXT', 'Load test context');
  flowNode(canvas, 208, 124, 'CONDITION / BRANCH', 'Route by failure type', { branch: true });
  flowNode(canvas, 55, 206, 'AGENT TEAM', 'Checkout specialists', { selected: true });
  flowNode(canvas, 361, 206, 'HUMAN', 'QA owner review');
  flowNode(canvas, 55, 270, 'AUTOMATED TEST', 'Re-run checkout checks');
  flowNode(canvas, 361, 270, 'AI AGENT', 'Triage root cause');
  flowNode(canvas, 208, 338, 'APPROVAL · DECISION GATE', 'Release sign-off');
  flowNode(canvas, 208, 398, 'REPORTING', 'Publish QA summary');

  // Validation feedback ------------------------------------------------------
  const validation = card(root, 'Validation feedback', 464, 582, 636, 86);
  makeText(validation, 'Validation title', 'Validation', 14, 12, 140, 19, {
    size: 14,
    line: 19,
    weight: '700',
    color: C.textHeading,
  });
  const vw = measure('1 warning', 11, '700') + 18;
  badge(validation, 636 - 14 - vw, 10, '1 warning', 'warning', { h: 22, fs: 11, lh: 15 });
  makeText(validation, 'Validation message', 'Approval “Release sign-off” has no fallback path. Add an alternate reviewer or an approval timeout rule.', 14, 38, 604, 32, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textPrimary,
  });

  // Version history ----------------------------------------------------------
  const history = card(root, 'Version history', 464, 680, 636, 196);
  makeText(history, 'History title', 'Version history', 14, 12, 180, 19, {
    size: 14,
    line: 19,
    weight: '700',
    color: C.textHeading,
  });
  makeText(history, 'History meta', '3 versions · published versions are immutable', 380, 14, 242, 15, {
    size: 11,
    line: 15,
    weight: '500',
    color: C.textMuted,
  }, { align: 'RIGHT' });
  const versions = [
    { id: 'v3', badge: 'Draft · current', tone: 'neutral', sub: 'Edited 4 min ago · 8 nodes', right: 'Autosaved', current: true },
    { id: 'v2', badge: 'Published', tone: 'success', sub: 'Pinned for runs started before v3 publish', right: '26 Dec' },
    { id: 'v1', badge: 'Superseded', tone: 'neutral', sub: 'Archived after v2 published', right: '18 Dec' },
  ];
  versions.forEach(function (v, i) {
    const vy = 38 + i * 50;
    const row = makeFrame(history, 'Version ' + v.id, 14, vy, 608, 44, {
      fill: v.current ? C.surfaceMuted : null,
      radius: 8,
    });
    makeText(row, 'Version id', v.id, 10, 3, 30, 18, {
      size: 13,
      line: 18,
      weight: '700',
      color: C.textHeading,
    });
    badge(row, 46, 2, v.badge, v.tone, { h: 20, fs: 10, lh: 13, padX: 7 });
    makeText(row, 'Version detail', v.sub, 10, 24, 360, 15, {
      size: 11,
      line: 15,
      weight: '400',
      color: C.textMuted,
    });
    makeText(row, 'Version date', v.right, 450, 24, 148, 15, {
      size: 11,
      line: 15,
      weight: '400',
      color: C.textMuted,
    }, { align: 'RIGHT' });
    if (i < versions.length - 1) makeRect(history, 'Version divider', 24, vy + 46, 588, 1, C.border);
  });

  // Inspector ----------------------------------------------------------------
  const inspector = makeFrame(root, 'Node inspector', 1120, 76, 320, 824, { fill: C.surface });
  makeRect(inspector, 'Inspector border', 0, 0, 1, 824, C.border);
  const IX = 24;
  const IW = 272;
  makeText(inspector, 'Inspector eyebrow', 'SELECTED NODE · AGENT TEAM', IX, 18, IW, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(inspector, 'Inspector title', 'Checkout specialists', IX, 35, IW, 27, {
    size: 20,
    line: 27,
    weight: '700',
    color: C.textHeading,
  });
  makeText(inspector, 'Inspector meta', 'Parallel path A · 3 members', IX, 65, IW, 15, {
    size: 12,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });

  let iy = 92;
  function sectionTitle(title) {
    makeText(inspector, title + ' heading', title, IX, iy, IW, 19, {
      size: 14,
      line: 19,
      weight: '700',
      color: C.textHeading,
    });
    iy += 25;
  }
  function noteBox(lines, h) {
    const box = makeFrame(inspector, 'Detail box', IX, iy, IW, h, {
      fill: C.surfaceMuted,
      radius: 8,
    });
    lines.forEach(function (line, idx) {
      makeText(box, 'Line ' + (idx + 1), line, 9, 7 + idx * 16, IW - 18, 16, {
        size: 12,
        line: 16,
        weight: '400',
        color: C.textPrimary,
      });
    });
    iy += h + 10;
  }

  sectionTitle('Members & responsibilities');
  const members = [
    { name: 'Mina Ahmadi', role: 'Lead · triage and delegation' },
    { name: 'Test author agent', role: 'Writes missing test definitions' },
    { name: 'Defect reporter agent', role: 'Drafts defects with evidence' },
  ];
  members.forEach(function (m) {
    const mf = makeFrame(inspector, 'Member · ' + m.name, IX, iy, IW, 40, {
      fill: C.surfaceMuted,
      radius: 8,
    });
    makeText(mf, 'Member name', m.name, 9, 4, IW - 18, 16, {
      size: 12,
      line: 16,
      weight: '600',
      color: C.textHeading,
    });
    makeText(mf, 'Member role', m.role, 9, 21, IW - 18, 14, {
      size: 11,
      line: 14,
      weight: '400',
      color: C.textMuted,
    });
    iy += 44;
  });
  iy += 3;

  sectionTitle('Delegation rules');
  noteBox([
    '• Test author: test-definition failures',
    '• Human escalation: confidence < 0.70',
    '• Max 2 delegation rounds',
  ], 64);

  sectionTitle('Collaboration');
  noteBox([
    'Shared context: test cycle + evidence',
    'Sequential turns · summary handoff',
  ], 50);

  sectionTitle('Output contracts');
  noteBox([
    'Returns failure type, evidence, defect',
    'Required fields: type, confidence, refs',
  ], 50);

  sectionTitle('Execution constraints');
  const constraints = [
    'Timeout · 5 min', 'Max attempts · 3',
    'Max rounds · 2', 'Context budget · 12k',
  ];
  constraints.forEach(function (txt, idx) {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cf = makeFrame(inspector, 'Constraint · ' + txt, IX + col * 139, iy + row * 34, 133, 28, {
      fill: C.surfaceMuted,
      radius: 6,
    });
    makeText(cf, 'Constraint text', txt, 8, 0, 117, 28, {
      size: 11,
      line: 15,
      weight: '600',
      color: C.textPrimary,
    }, { valign: 'CENTER' });
  });
  iy += 34 * 2 + 8;

  divider(inspector, IX, iy, IW);
  iy += 14;
  makeText(inspector, 'Validation heading', 'Validation', IX, iy, 170, 22, {
    size: 16,
    line: 22,
    weight: '700',
    color: C.textHeading,
  });
  const readyW = measure('Ready', 11, '700') + 18;
  badge(inspector, IX + IW - readyW, iy + 1, 'Ready', 'success', { h: 22, fs: 11, lh: 15 });
  iy += 30;
  makeText(inspector, 'Validation helper', 'Node configuration is complete. Publishing still needs the workflow warning resolved.', IX, iy, IW, 48, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  });
  iy += 54;
  button(inspector, IX, iy, 96, 40, 'Discard', 'secondary');
  button(inspector, IX + 104, iy, 168, 40, 'Apply changes', 'primary');
  iy += 52;
  makeText(inspector, 'Inspector footnote', 'Changes apply to draft v3 only. Published v2 stays unchanged.', IX, iy, IW, 32, {
    size: 11,
    line: 15,
    weight: '500',
    color: C.textMuted,
  });
  return root;
}

function buildBuilderStates(root) {
  stateStrip(root, 'WORKFLOW BUILDER', [
    {
      tag: 'empty',
      tone: 'empty',
      headline: 'Start the canvas',
      body: 'The palette stays visible. Add a Data / Context or Agent step, or open a published version to copy as a new draft.',
    },
    {
      tag: 'validation',
      tone: 'error',
      headline: '2 errors block publishing',
      body: 'Unconnected Approval node and a Human step without an assignee. Select each issue to focus the node; Save draft stays available.',
    },
    {
      tag: 'saving',
      tone: 'loading',
      headline: 'Saving draft…',
      body: 'Disable Save draft and Publish, announce saving, and keep canvas interaction read-only until the draft revision is confirmed.',
    },
    {
      tag: 'published',
      tone: 'success',
      headline: 'Published v3',
      body: 'Show the new immutable version and confirm that v2 remains pinned to existing runs. The draft becomes v4 on the next edit.',
    },
    {
      tag: 'published read-only',
      tone: 'disabled',
      headline: 'Published v2 · read-only',
      body: 'Published versions cannot be edited. Offer “Duplicate as new draft” while keeping canvas pan, zoom, and version history available.',
    },
  ]);
  return root;
}
