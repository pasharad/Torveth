// ---------------------------------------------------------------------------
// 13.2 · Workflow builder, inspector variants and publish/conflict dialogs.
// v1.1 corrections: three equal activity types, Approval as decision gate,
// integration steps not shown as implemented, canonical validation rules.
// ---------------------------------------------------------------------------
const PALETTE_GROUPS = [
  {
    label: 'HUMAN ACTIVITY',
    items: [
      { name: 'Manual test activity', desc: 'A person performs QA work' },
      { name: 'Approval', desc: 'Decision gate on evidence' },
    ],
    note: {
      eyebrow: 'APPROVAL ≠ HUMAN ACTIVITY',
      body: 'Approval is a decision gate, not human execution. A Manual activity can complete without any approval.',
    },
  },
  {
    label: 'AGENT ACTIVITY',
    items: [
      { name: 'AI agent', desc: 'Model-backed analysis' },
      { name: 'Agent team', desc: 'Coordinated roles and handoffs', selected: true },
    ],
    note: {
      body: 'Teams may contain human and AI members with explicit authority. No mandatory manager agent.',
    },
  },
  {
    label: 'AUTOMATED ACTIVITY',
    items: [
      { name: 'Automated test', desc: 'Run a test case or suite' },
      { name: 'Condition / branch', desc: 'Route by outcome or data' },
      { name: 'Data / context', desc: 'Load or transform context' },
      { name: 'Reporting', desc: 'Summarize or publish results' },
    ],
  },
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

// Small note card used in the palette (wraps body text at ~32 chars/line).
function paletteNote(parent, x, y, w, body, eyebrow) {
  const bodyLines = Math.ceil(body.length / 32);
  const h = eyebrow ? 8 + 13 + 5 + bodyLines * 13 + 8 : 8 + bodyLines * 13 + 8;
  const box = makeFrame(parent, 'Palette note', x, y, w, h, {
    fill: C.surfaceMuted,
    radius: 8,
  });
  let ny = 8;
  if (eyebrow) {
    makeText(box, 'Note eyebrow', eyebrow, 9, ny, w - 18, 13, {
      size: 10,
      line: 13,
      weight: '700',
      color: C.textHeading,
      letterSpacing: 0.2,
    });
    ny += 18;
  }
  makeText(box, 'Note body', body, 9, ny, w - 18, bodyLines * 13, {
    size: 10,
    line: 13,
    weight: '400',
    color: C.textPrimary,
  });
  return { frame: box, h: h };
}

async function buildBuilder(root) {
  root.fills = [paint(C.canvas)];
  sidebar(root, 'Workflows');
  await tick();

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
  makeText(top, 'Save meta', 'Autosaved 2 min ago · revision 7', 176 + draftW + 8 + pinnedW + 14, 36, 230, 15, {
    size: 11,
    line: 15,
    weight: '500',
    color: C.textMuted,
  });
  button(top, 718, 18, 126, 40, 'Version history', 'secondary');
  button(top, 856, 18, 134, 40, 'Save checkpoint', 'secondary');
  button(top, 1002, 18, 84, 40, 'Validate', 'secondary');
  const publishBtn = button(top, 1098, 18, 94, 40, 'Publish…', 'primary');
  wire(publishBtn, '13.2M · Publish & conflict dialogs');

  // Node palette — three equal activity groups -------------------------------
  await tick();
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

  let py = 132;
  PALETTE_GROUPS.forEach(function (group) {
    makeText(palette, 'Group · ' + group.label, group.label, 16, py, 192, 13, {
      size: 10,
      line: 13,
      weight: '700',
      color: C.textMuted,
      letterSpacing: 0.2,
    });
    py += 18;
    group.items.forEach(function (step) {
      const item = makeFrame(palette, 'Palette · ' + step.name, 16, py, 192, 42, {
        fill: step.selected ? C.surfaceSubtle : C.surfaceMuted,
        stroke: step.selected ? C.selected : null,
        strokeWeight: step.selected ? 2 : 1,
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
      py += 46;
    });
    if (group.note) {
      const note = paletteNote(palette, 16, py + 2, 192, group.note.body, group.note.eyebrow);
      py += note.h + 4;
    }
    py += 10;
  });
  makeText(palette, 'Planned capability', 'Integration steps are a planned capability, not in this release.', 16, py + 4, 192, 28, {
    size: 10,
    line: 13,
    weight: '400',
    color: C.textMuted,
  });
  makeText(palette, 'Palette footer', '3 activity types · 8 steps', 16, 782, 192, 15, {
    size: 11,
    line: 15,
    weight: '500',
    color: C.textMuted,
  });

  // Canvas -------------------------------------------------------------------
  await tick();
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
  connector(canvas, 470, 250, 2, 20);                    // human -> AI agent
  connector(canvas, 164, 314, 2, 14);                     // lane A merge
  connector(canvas, 165, 327, 154, 2);
  connector(canvas, 470, 314, 2, 14);                     // lane B merge
  connector(canvas, 317, 327, 154, 2);
  connector(canvas, 317, 327, 2, 11);
  connector(canvas, 317, 382, 2, 16);                     // approval -> reporting

  flowNode(canvas, 208, 64, 'DATA / CONTEXT', 'Load test context');
  flowNode(canvas, 208, 124, 'CONDITION / BRANCH', 'Route by failure type', { branch: true });
  flowNode(canvas, 55, 206, 'AGENT TEAM', 'Checkout specialists', { selected: true });
  flowNode(canvas, 361, 206, 'HUMAN ACTIVITY', 'QA owner review');
  flowNode(canvas, 55, 270, 'AUTOMATED TEST', 'Re-run checkout checks');
  flowNode(canvas, 361, 270, 'AI AGENT', 'Triage root cause');
  flowNode(canvas, 208, 338, 'APPROVAL · DECISION GATE', 'Release sign-off');
  flowNode(canvas, 208, 398, 'REPORTING', 'Publish QA summary');

  // Validation feedback ------------------------------------------------------
  await tick();
  const validation = card(root, 'Validation feedback', 464, 582, 636, 140);
  makeText(validation, 'Validation title', 'Validation', 14, 12, 140, 19, {
    size: 14,
    line: 19,
    weight: '700',
    color: C.textHeading,
  });
  const vCount = '1 error · 1 warning';
  const vcw = badgeWidth(vCount, { fs: 11, padX: 8 });
  badge(validation, 636 - 14 - vcw, 10, vCount, 'error', { h: 22, fs: 11, lh: 15 });
  const validationRows = [
    { tag: 'Error', tone: 'error', msg: 'Unconnected Approval node blocks publishing.' },
    { tag: 'Warning', tone: 'warning', msg: 'Approval has no fallback path. Publish requires acknowledging this warning.' },
    { tag: 'Info', tone: 'neutral', msg: 'Consider documenting retry behavior on the automated test.' },
  ];
  validationRows.forEach(function (r, i) {
    const ry = 38 + i * 26;
    badge(validation, 14, ry, r.tag, r.tone, { h: 20, fs: 10, lh: 13, padX: 7 });
    makeText(validation, 'Validation row ' + (i + 1), r.msg, 86, ry + 2, 536, 16, {
      size: 12,
      line: 16,
      weight: '400',
      color: C.textPrimary,
    });
  });
  makeText(validation, 'Validation helper', 'Errors block publish · warnings need explicit acknowledgment · info is advisory.', 14, 118, 608, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });

  // Version history ----------------------------------------------------------
  await tick();
  const history = card(root, 'Version history', 464, 732, 636, 158);
  makeText(history, 'History title', 'Version history', 14, 12, 180, 19, {
    size: 14,
    line: 19,
    weight: '700',
    color: C.textHeading,
  });
  makeText(history, 'History meta', '2 published versions · published versions are immutable', 340, 14, 282, 30, {
    size: 11,
    line: 15,
    weight: '500',
    color: C.textMuted,
  }, { align: 'RIGHT' });
  const versions = [
    { id: 'v3', badge: 'Draft · current', tone: 'neutral', sub: 'Edited 2 min ago · 8 nodes', right: 'Autosaved', current: true },
    { id: 'v2', badge: 'Published', tone: 'success', sub: 'Pinned for existing runs', right: '26 Dec' },
    { id: 'v1', badge: 'Superseded', tone: 'neutral', sub: 'Immutable · kept for run history', right: '18 Dec' },
  ];
  versions.forEach(function (v, i) {
    const vy = 30 + i * 42;
    const row = makeFrame(history, 'Version ' + v.id, 14, vy, 608, 38, {
      fill: v.current ? C.surfaceMuted : null,
      radius: 8,
    });
    makeText(row, 'Version id', v.id, 10, 2, 30, 18, {
      size: 13,
      line: 18,
      weight: '700',
      color: C.textHeading,
    });
    badge(row, 46, 2, v.badge, v.tone, { h: 20, fs: 10, lh: 13, padX: 7 });
    makeText(row, 'Version detail', v.sub, 10, 22, 360, 14, {
      size: 11,
      line: 14,
      weight: '400',
      color: C.textMuted,
    });
    makeText(row, 'Version date', v.right, 450, 22, 148, 14, {
      size: 11,
      line: 14,
      weight: '400',
      color: C.textMuted,
    }, { align: 'RIGHT' });
    if (i < versions.length - 1) makeRect(history, 'Version divider', 24, vy + 40, 588, 1, C.border);
  });

  // Inspector ----------------------------------------------------------------
  await tick();
  const inspector = makeFrame(root, 'Node inspector', 1120, 76, 320, 824, { fill: C.surface, clip: true });
  makeRect(inspector, 'Inspector border', 0, 0, 1, 824, C.border);
  const IX = 24;
  const IW = 272;
  makeText(inspector, 'Inspector eyebrow', 'SELECTED NODE · AGENT TEAM', IX, 14, IW, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(inspector, 'Inspector title', 'Checkout specialists', IX, 32, IW, 27, {
    size: 20,
    line: 27,
    weight: '700',
    color: C.textHeading,
  });
  makeText(inspector, 'Inspector meta', 'Mixed human & AI members · 3 members', IX, 60, IW, 15, {
    size: 12,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });

  let iy = 84;
  function sectionTitle(title) {
    makeText(inspector, title + ' heading', title, IX, iy, IW, 15, {
      size: 11,
      line: 15,
      weight: '700',
      color: C.textMuted,
      letterSpacing: 0.2,
    });
    iy += 16;
  }
  // noteBox: each segment is { text, lines } — text wraps naturally at box width.
  function noteBox(segments) {
    let lines = 0;
    segments.forEach(function (s) { lines += s.lines; });
    const h = 6 + lines * 15 + 6;
    const box = makeFrame(inspector, 'Detail box', IX, iy, IW, h, {
      fill: C.surfaceMuted,
      radius: 8,
    });
    let ly = 6;
    segments.forEach(function (s) {
      makeText(box, 'Note text', s.text, 9, ly, IW - 18, s.lines * 15, {
        size: 11,
        line: 15,
        weight: '400',
        color: C.textPrimary,
      });
      ly += s.lines * 15;
    });
    iy += h + 6;
  }

  sectionTitle('Members');
  const members = [
    { name: 'Mina Ahmadi', chip: 'Human member', tone: 'neutral' },
    { name: 'Test author agent', chip: 'AI member', tone: 'subtle' },
    { name: 'Defect reporter agent', chip: 'AI member', tone: 'subtle' },
  ];
  members.forEach(function (m) {
    const chipW = badgeWidth(m.chip, { fs: 10, padX: 7 });
    makeText(inspector, 'Member · ' + m.name, m.name, IX, iy, IW - chipW - 8, 16, {
      size: 12,
      line: 16,
      weight: '600',
      color: C.textHeading,
    }, { valign: 'CENTER' });
    badge(inspector, IX + IW - chipW, iy, m.chip, m.tone, { h: 20, fs: 10, lh: 13, padX: 7 });
    iy += 28;
  });
  iy += 6;

  sectionTitle('Delegation rules');
  noteBox([
    { text: '• Test author: test-definition failures', lines: 1 },
    { text: '• Human escalation: unresolved after 2 rounds', lines: 2 },
    { text: '• Max 2 delegation rounds', lines: 1 },
  ]);

  sectionTitle('Collaboration');
  noteBox([
    { text: 'Shared context: test cycle + evidence', lines: 1 },
    { text: 'Sequential turns · summary handoff', lines: 1 },
  ]);

  sectionTitle('Output contracts');
  noteBox([
    { text: 'Returns failure type, evidence, defect refs', lines: 2 },
  ]);

  sectionTitle('Authority');
  noteBox([
    { text: 'Team membership alone grants no approval authority. Approval rights come from the workflow configuration.', lines: 3 },
  ]);

  sectionTitle('Pinned at publish');
  noteBox([
    { text: 'The team composition and authority shown here are pinned into the published workflow version. Later team edits never change existing published versions or runs.', lines: 4 },
  ]);

  sectionTitle('Execution constraints');
  const constraints = [
    'Timeout · 5 min', 'Max attempts · 3',
    'Max rounds · 2', 'Context budget · 12k',
  ];
  const cxs = [IX, IX + 139];
  constraints.forEach(function (txt, idx) {
    const cx = cxs[Math.floor(idx / 2)];
    const cy = iy + (idx % 2) * 28;
    const cf = makeFrame(inspector, 'Constraint · ' + txt, cx, cy, 133, 24, {
      fill: C.surfaceMuted,
      radius: 6,
    });
    makeText(cf, 'Constraint text', txt, 8, 0, 117, 24, {
      size: 11,
      line: 15,
      weight: '600',
      color: C.textPrimary,
    }, { valign: 'CENTER' });
  });
  iy += 56;

  divider(inspector, IX, iy, IW);
  iy += 10;
  makeText(inspector, 'Validation heading', 'Validation', IX, iy, 170, 19, {
    size: 14,
    line: 19,
    weight: '700',
    color: C.textHeading,
  });
  const readyW = badgeWidth('Ready', { fs: 11, padX: 8 });
  badge(inspector, IX + IW - readyW, iy + 1, 'Ready', 'success', { h: 22, fs: 11, lh: 15 });
  iy += 24;
  makeText(inspector, 'Validation helper', 'Node configuration is complete. Publishing is blocked by the workflow-level error above.', IX, iy, IW, 30, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });
  iy += 36;
  button(inspector, IX, iy, 96, 40, 'Discard', 'secondary');
  button(inspector, IX + 104, iy, 168, 40, 'Apply changes', 'primary');
  iy += 46;
  makeText(inspector, 'Inspector footnote', 'Changes apply to draft v3 only. Published v2 stays unchanged.', IX, iy, IW, 30, {
    size: 11,
    line: 15,
    weight: '500',
    color: C.textMuted,
  });
  return root;
}

// ---------------------------------------------------------------------------
// 13.2V · Inspector variants — one inspector shell, type-specific fields.
// ---------------------------------------------------------------------------
const INSPECTOR_PANELS = [
  {
    eyebrow: 'HUMAN ACTIVITY — MANUAL TEST ACTIVITY',
    title: 'QA owner review',
    meta: 'Assigned to a person or role',
    fields: [
      { type: 'select', label: 'Assignee', value: 'Mina Ahmadi · qa_reviewer' },
      { type: 'select', label: 'Test execution', value: 'Link to checkout smoke suite' },
      { type: 'switch', label: 'Wait for completion', helper: 'Run pauses (waiting_kind: manual_activity) until submitted' },
      { type: 'note', lines: ['Captures steps, expected/actual, result, notes,', 'timestamps and evidence. Completing the', 'activity is not an approval.'] },
      { type: 'note', lines: ['A Manual activity can complete without any', 'approval decision.'] },
    ],
  },
  {
    eyebrow: 'AGENT ACTIVITY — AI AGENT / TEAM',
    title: 'Triage root cause',
    meta: 'Single AI agent node',
    fields: [
      { type: 'select', label: 'Agent', value: 'Failure triage agent · v3' },
      { type: 'select', label: 'Model profile', value: 'Workspace · gpt-large' },
      { type: 'note', lines: ['Delegation: propose failure classification with', 'rationale and evidence refs. Humans confirm.'] },
      { type: 'note', lines: ['No mandatory manager agent. Authority comes', 'from workflow configuration.'] },
      { type: 'chips', items: ['Timeout · 5 min', 'Max attempts · 3'] },
    ],
  },
  {
    eyebrow: 'AUTOMATED ACTIVITY — AUTOMATED TEST',
    title: 'Re-run checkout checks',
    meta: 'Runs a test case or suite version',
    fields: [
      { type: 'select', label: 'Test suite', value: 'Checkout smoke · v4' },
      { type: 'select', label: 'Version policy', value: 'latest_approved · resolves at run start' },
      { type: 'select', label: 'Environment', value: 'staging' },
      { type: 'note', lines: ['Suite membership resolves to concrete test case', 'versions at run start. The resolved snapshot', 'is stored with the run plan.'] },
      { type: 'note', lines: ['Retries create new attempts under the same', 'execution. They never overwrite history.'] },
    ],
  },
];

function buildBuilderInspectorVariants(root) {
  root.fills = [paint(C.surface)];
  makeText(root, 'Spec eyebrow', 'WORKFLOW BUILDER · INSPECTOR VARIANTS · specification', 36, 20, 800, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(root, 'Spec helper', 'Three equal activity types — type-specific configuration. Same inspector shell, type-specific fields.', 36, 40, 1000, 18, {
    size: 13,
    line: 18,
    weight: '400',
    color: C.textMuted,
  });

  const PW = 420;
  const positions = [36, 510, 984];
  INSPECTOR_PANELS.forEach(function (def, i) {
    const x = positions[i];
    const p = card(root, 'Inspector panel · ' + def.title, x, 80, PW, 800, { radius: 12 });
    makeText(p, 'Panel eyebrow', def.eyebrow, 20, 18, PW - 40, 13, {
      size: 10,
      line: 13,
      weight: '700',
      color: C.textMuted,
      letterSpacing: 0.2,
    });
    makeText(p, 'Panel title', def.title, 20, 36, PW - 40, 22, {
      size: 16,
      line: 22,
      weight: '700',
      color: C.textHeading,
    });
    makeText(p, 'Panel meta', def.meta, 20, 60, PW - 40, 16, {
      size: 12,
      line: 16,
      weight: '400',
      color: C.textMuted,
    });
    divider(p, 20, 82, PW - 40);

    let fy = 96;
    const fw = PW - 40;
    def.fields.forEach(function (f) {
      if (f.type === 'select') {
        selectControl(p, 20, fy, fw, f.label, f.value);
        fy += 63 + 14;
      } else if (f.type === 'switch') {
        switchControl(p, 20, fy, f.label, true);
        makeText(p, 'Switch helper', f.helper, 20, fy + 30, fw, 16, {
          size: 12,
          line: 16,
          weight: '400',
          color: C.textMuted,
        });
        fy += 50 + 14;
      } else if (f.type === 'note') {
        const h = 8 + f.lines.length * 15 + 8;
        const box = makeFrame(p, 'Panel note', 20, fy, fw, h, {
          fill: C.surfaceMuted,
          radius: 8,
        });
        f.lines.forEach(function (line, li) {
          makeText(box, 'Note line ' + (li + 1), line, 10, 8 + li * 15, fw - 20, 15, {
            size: 11,
            line: 15,
            weight: '400',
            color: C.textPrimary,
          });
        });
        fy += h + 12;
      } else if (f.type === 'chips') {
        let cx = 20;
        f.items.forEach(function (txt) {
          const cw = measure(txt, 11, '600') + 20;
          const cf = makeFrame(p, 'Constraint · ' + txt, cx, fy, cw, 28, {
            fill: C.surfaceMuted,
            radius: 6,
          });
          makeText(cf, 'Constraint text', txt, 10, 0, cw - 20, 28, {
            size: 11,
            line: 15,
            weight: '600',
            color: C.textPrimary,
          }, { valign: 'CENTER' });
          cx += cw + 10;
        });
        fy += 28 + 14;
      }
    });

    // Footer: pinned readiness badge.
    divider(p, 20, 742, PW - 40);
    badge(p, 20, 758, 'Ready', 'success', { h: 24, fs: 12, lh: 16 });
    makeText(p, 'Footer helper', 'Node configuration is complete.', 90, 762, PW - 110, 16, {
      size: 12,
      line: 16,
      weight: '400',
      color: C.textMuted,
    }, { valign: 'CENTER' });
  });
  return root;
}

// ---------------------------------------------------------------------------
// 13.2M · Publish & conflict dialogs.
// ---------------------------------------------------------------------------
function buildBuilderDialogs(root) {
  root.fills = [paint(C.canvas)];

  // Left half — publish confirmation -----------------------------------------
  const publishBody = [
    'Publishing creates an immutable version v3 from draft revision 7.',
    'Existing runs stay bound to the version they started with (v2).',
    'Agent team composition and authority are pinned into this version.',
    '',
    'Unacknowledged warning: Approval has no fallback path.',
  ].join('\n');
  const publish = modal(root, 'Publish workflow version', 0, 0, 720, 'Publish workflow version', publishBody, [
    { label: 'Cancel', kind: 'secondary', w: 100 },
    { label: 'Publish v3', kind: 'primary', w: 120 },
  ], {
    h: 900,
    dw: 500,
    dh: 330,
    tag: 'Irreversible',
    tagTone: 'warning',
  });
  // Acknowledge-warning checkbox row (outlined 14x14 box + label, no glyph).
  makeFrame(publish, 'Checkbox', 20, 150, 14, 14, {
    fill: C.surface,
    stroke: C.border,
    radius: 3,
  });
  makeText(publish, 'Checkbox label', 'Acknowledge warning before publishing', 40, 149, 440, 16, {
    size: 13,
    line: 16,
    weight: '500',
    color: C.textPrimary,
  });
  makeText(publish, 'Dialog helper', 'Requires workflow.publish capability.', 20, 176, 460, 16, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  });

  // Right half — revision conflict -------------------------------------------
  const conflictBody = [
    'pasha edited this draft from another session (revision 8).',
    'Your changes were not overwritten.',
    '',
    'Choose how to continue:',
    '• Compare changes side by side',
    '• Keep my version (creates a new revision)',
    '• Reload their version (your edits stay in revision history)',
  ].join('\n');
  const conflict = modal(root, 'Revision conflict', 720, 0, 720, 'Revision conflict', conflictBody, [
    { label: 'Compare', kind: 'secondary', w: 110 },
    { label: 'Keep mine', kind: 'primary', w: 120 },
  ], {
    h: 900,
    dw: 500,
    dh: 330,
    tag: 'Conflict',
    tagTone: 'warning',
  });
  makeText(conflict, 'Dialog helper', 'Conflicts are detected on save. Nothing is silently overwritten.', 20, 188, 460, 16, {
    size: 12,
    line: 16,
    weight: '400',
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
      body: 'The palette stays visible. Add a Data / context or Agent activity, or duplicate a published version as a new draft.',
    },
    {
      tag: 'validation error',
      tone: 'error',
      headline: 'Errors block publishing',
      body: 'Select each issue to focus its node. Save checkpoint stays available; publish is disabled with the reason shown.',
    },
    {
      tag: 'saving',
      tone: 'loading',
      headline: 'Saving…',
      body: 'Save checkpoint and Publish are disabled while the draft revision is written. Canvas stays readable.',
    },
    {
      tag: 'conflict',
      tone: 'warning',
      headline: 'Revision conflict',
      body: 'Another session edited this draft. Compare, keep mine, or reload theirs — never a silent overwrite.',
    },
    {
      tag: 'published read-only',
      tone: 'disabled',
      headline: 'Published v2 · read-only',
      body: 'Published versions cannot be edited. Duplicate as new draft keeps canvas pan, zoom and history available.',
    },
  ]);
  return root;
}
