// ---------------------------------------------------------------------------
// 13.1 · Project workbench, 13.1D · Task detail, 13.1M · Start run dialog
// and 13.1S · Workbench state strip (v1.1 semantics).
// ---------------------------------------------------------------------------
function chipWidth(label, opt) {
  opt = opt || {};
  return measure(label, opt.fs || 11, '600') + 24;
}

function chip(parent, x, y, label, opt) {
  opt = opt || {};
  const h = opt.h || 24;
  const fs = opt.fs || 11;
  const w = chipWidth(label, opt);
  const f = makeFrame(parent, 'Chip · ' + label, x, y, w, h, {
    fill: opt.fill || C.surfaceMuted,
    stroke: opt.stroke || null,
    radius: 6,
  });
  makeText(f, 'Label', label, 8, 0, w - 16, h, {
    size: fs,
    line: 15,
    weight: '600',
    color: opt.color || C.textPrimary,
  }, { valign: 'CENTER' });
  return f;
}

function miniControl(parent, x, y, w, h, label, value, trailing) {
  makeText(parent, label + ' label', label, x, y, w, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textPrimary,
  });
  const box = makeFrame(parent, label + ' control', x, y + 19, w, h, {
    fill: C.surface,
    stroke: C.border,
    radius: 8,
  });
  const pad = 9;
  let tw = w - pad * 2;
  if (trailing) {
    // Extra slack so real Figma Inter rendering never wraps the affix.
    const trW = Math.max(measure(trailing, 11, '600') + 12, 34);
    tw = w - pad * 2 - trW - 6;
    makeText(box, 'Affix', trailing, w - pad - trW, 0, trW + 2, h, {
      size: 11,
      line: 15,
      weight: '600',
      color: C.textMuted,
    }, { align: 'RIGHT', valign: 'CENTER' });
  }
  makeText(box, 'Value', value, pad, 0, tw, h, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textPrimary,
  }, { valign: 'CENTER' });
  return box;
}

function textareaField(parent, x, y, w, h, label, value) {
  makeText(parent, label + ' label', label, x, y, w, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textPrimary,
  });
  const box = makeFrame(parent, label + ' textarea', x, y + 19, w, h, {
    fill: C.surface,
    stroke: C.border,
    radius: 8,
  });
  const lines = value.split('\n').length;
  const textH = Math.max(h - 8, lines * 16);
  makeText(box, 'Value', value, 9, 4, w - 18, textH, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textPrimary,
  });
  if (textH > h - 4) box.resize(w, textH + 8);
  return box;
}

async function buildWorkbench(root) {
  root.fills = [paint(C.canvas)];
  sidebar(root, 'Projects');
  await tick();

  makeText(root, 'Page eyebrow', 'PROJECTS / CHECKOUT REGRESSION', 260, 40, 760, 16, {
    size: 12,
    line: 16,
    weight: '700',
    color: C.textMuted,
  });
  makeText(root, 'Page title', 'Project workbench', 260, 70, 700, 43, {
    size: 32,
    line: 43,
    weight: '700',
    color: C.textHeading,
  });
  makeText(root, 'Page helper', 'Create QA tasks, attach context, and choose the published workflow version that will run them.', 260, 118, 780, 20, {
    size: 14,
    line: 19,
    weight: '400',
    color: C.textMuted,
  });
  button(root, 1146, 68, 148, 42, 'Manage workflows', 'secondary');
  button(root, 1302, 68, 98, 42, 'New task', 'primary');

  // Journey strip ------------------------------------------------------------
  await tick();
  const journey = card(root, 'Task journey', 260, 152, 740, 62);
  makeText(journey, 'Journey eyebrow', 'TASK JOURNEY', 14, 11, 200, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(journey, 'Autosave status', 'Draft · autosaved', 540, 11, 186, 15, {
    size: 11,
    line: 15,
    weight: '500',
    color: C.textMuted,
  }, { align: 'RIGHT' });
  const steps = ['Create task', 'Add context', 'Select workflow', 'Configure execution', 'Start run'];
  let sx = 14;
  steps.forEach(function (step, i) {
    const active = i === 0;
    // Frames (not ellipses) can contain the step number text layer.
    const circle = makeFrame(journey, 'Step ' + (i + 1), sx, 34, 18, 18, {
      fill: active ? C.navigation : C.surfaceMuted,
      stroke: active ? null : C.border,
      radius: 9,
    });
    makeText(circle, 'Number', String(i + 1), 0, 0, 18, 18, {
      size: 11,
      line: 15,
      weight: '700',
      color: active ? C.onAction : C.textMuted,
    }, { align: 'CENTER', valign: 'CENTER' });
    const lw = measure(step, 12, active ? '600' : '500') + 4;
    makeText(journey, 'Step label', step, sx + 23, 34, lw, 16, {
      size: 12,
      line: 16,
      weight: active ? '700' : '500',
      color: active ? C.textHeading : C.textMuted,
    }, { valign: 'CENTER' });
    sx += 23 + lw;
    if (i < steps.length - 1) {
      makeRect(journey, 'Step connector', sx + 3, 42, 10, 1, C.border);
      sx += 16;
    }
  });

  // Task list ----------------------------------------------------------------
  await tick();
  const tasks = card(root, 'Task list', 260, 226, 740, 396);
  makeText(tasks, 'Task list title', 'Tasks', 18, 15, 60, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  badge(tasks, 72, 18, '5', 'neutral');
  const search = makeFrame(tasks, 'Search tasks', 548, 13, 174, 30, {
    fill: C.surface,
    stroke: C.border,
    radius: 8,
  });
  makeText(search, 'Placeholder', 'Search tasks', 10, 0, 154, 30, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  }, { valign: 'CENTER' });

  const filters = [
    { label: 'All 5', active: true },
    { label: 'Open 3', active: false },
    { label: 'Running 1', active: false },
    { label: 'Done 2', active: false },
  ];
  let fx = 18;
  filters.forEach(function (f) {
    const fw = measure(f.label, 12, '600') + 20;
    const chipFrame = makeFrame(tasks, 'Filter · ' + f.label, fx, 54, fw, 28, {
      fill: f.active ? C.selected : C.surface,
      stroke: f.active ? null : C.border,
      radius: 6,
    });
    makeText(chipFrame, 'Label', f.label, 0, 0, fw, 28, {
      size: 12,
      line: 16,
      weight: '600',
      color: f.active ? C.onSelected : C.textMuted,
    }, { align: 'CENTER', valign: 'CENTER' });
    fx += fw + 6;
  });
  makeText(tasks, 'Task count meta', 'Showing 5 of 24 · matching filters', 490, 60, 232, 16, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  }, { align: 'RIGHT' });

  // Column headers
  const cols = [
    { key: 'TASK', x: 26, w: 170 },
    { key: 'TYPE', x: 204, w: 76 },
    { key: 'TASK STATUS', x: 288, w: 90 },
    { key: 'QA DECISION', x: 402, w: 80 },
    { key: 'WORKFLOW', x: 526, w: 110 },
    { key: 'UPDATED', x: 648, w: 74 },
  ];
  cols.forEach(function (col) {
    makeText(tasks, 'Column ' + col.key, col.key, col.x, 95, col.w, 15, {
      size: 11,
      line: 15,
      weight: '700',
      color: C.textMuted,
      letterSpacing: 0.2,
    });
  });

  const rows = [
    { title: 'Pre-release regression', meta: 'TOR-1042 · 12 cases', type: 'Regression', status: 'Running', tone: 'subtle', decision: 'Not assessed', decisionTone: 'neutral', workflow: 'Release gate · v2', updated: '12 min ago', selected: true },
    { title: 'Promo code stacking', meta: 'TOR-1039 · 4 cases', type: 'Feature', status: 'Needs input', tone: 'warning', decision: 'Not assessed', decisionTone: 'neutral', workflow: 'Release gate · v2', updated: '1 h ago' },
    { title: 'Guest checkout on Android 14', meta: 'TOR-1036 · 6 cases', type: 'Regression', status: 'Draft', tone: 'neutral', decision: 'Not assessed', decisionTone: 'neutral', workflow: 'Not selected', updated: '3 h ago', mutedWorkflow: true },
    { title: 'Wallet payment retry', meta: 'TOR-1031 · 3 cases', type: 'Regression', status: 'Completed', tone: 'success', decision: 'Pass', decisionTone: 'success', workflow: 'Release gate · v2', updated: 'Yesterday' },
    { title: 'Saved address validation', meta: 'TOR-1027 · 5 cases', type: 'Feature', status: 'Completed', tone: 'success', decision: 'Conditional pass', decisionTone: 'warning', workflow: 'Checkout smoke · v1', updated: 'Mon' },
  ];
  rows.forEach(function (row, i) {
    const ry = 116 + i * 46;
    const rf = makeFrame(tasks, 'Task · ' + row.title, 18, ry, 704, 44, {
      fill: row.selected ? C.surfaceSubtle : null,
      stroke: row.selected ? C.selected : null,
      radius: 8,
    });
    if (row.selected) wire(rf, '13.1D · Task detail');
    const ox = 8;
    makeText(rf, 'Task title', row.title, ox, 3, 178, 18, {
      size: 12,
      line: 18,
      weight: '600',
      color: C.textHeading,
    });
    makeText(rf, 'Task meta', row.meta, ox, 23, 170, 15, {
      size: 12,
      line: 15,
      weight: '400',
      color: C.textMuted,
    });
    makeText(rf, 'Task type', row.type, 186, 0, 76, 44, {
      size: 12,
      line: 16,
      weight: '400',
      color: C.textPrimary,
    }, { valign: 'CENTER' });
    badge(rf, 270, 11, row.status, row.tone, { h: 22, fs: 11, lh: 15 });
    badge(rf, 384, 11, row.decision, row.decisionTone, { h: 22, fs: 11, lh: 15 });
    makeText(rf, 'Task workflow', row.workflow, 508, 0, 120, 44, {
      size: 12,
      line: 16,
      weight: '400',
      color: row.mutedWorkflow ? C.textMuted : C.textPrimary,
    }, { valign: 'CENTER' });
    makeText(rf, 'Task updated', row.updated, 630, 0, 66, 44, {
      size: 12,
      line: 16,
      weight: '400',
      color: C.textMuted,
    }, { align: 'RIGHT', valign: 'CENTER' });
    if (!row.selected && i < rows.length - 1) {
      makeRect(tasks, 'Row divider', 26, ry + 44, 696, 1, C.border);
    }
  });
  makeText(tasks, 'All tasks link', 'View all 24 tasks', 26, 358, 160, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textHeading,
  });

  // Recent activity ----------------------------------------------------------
  await tick();
  const activity = card(root, 'Recent activity', 260, 634, 740, 226);
  makeText(activity, 'Activity title', 'Recent activity', 18, 15, 200, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  const runLink = makeText(activity, 'Activity link', 'Open run r-2041', 560, 21, 162, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textHeading,
  }, { align: 'RIGHT' });
  wire(runLink, '13.3 · Run workspace');
  const events = [
    { time: '12 min ago', text: 'Run r-2041 started from Release gate v2 for TOR-1042', badge: 'Running', tone: 'subtle' },
    { time: '18 min ago', text: 'Context attached: cart-checkout.har added to TOR-1042' },
    { time: '1 h ago', text: 'Test cycle CY-118 created with 12 cases across 4 suites' },
    { time: '3 h ago', text: 'Workflow Release gate v2 published; v1 kept in version history' },
  ];
  events.forEach(function (ev, i) {
    const ey = 54 + i * 38;
    makeText(activity, 'Event time', ev.time, 18, ey + 1, 76, 16, {
      size: 12,
      line: 16,
      weight: '400',
      color: C.textMuted,
    });
    makeEllipse(activity, 'Timeline dot', 100, ey + 6, 6, i === 0 ? C.navigation : C.border);
    let textW = 520;
    if (ev.badge) {
      const bw = measure(ev.badge, 11, '700') + 18;
      badge(activity, 18 + 704 - bw, ey - 1, ev.badge, ev.tone, { h: 22, fs: 11, lh: 15 });
      textW = 520 - bw;
    }
    makeText(activity, 'Event text', ev.text, 114, ey, textW, 16, {
      size: 12,
      line: 16,
      weight: '400',
      color: C.textPrimary,
    });
    if (i < events.length - 1) makeRect(activity, 'Event divider', 114, ey + 30, 608, 1, C.border);
  });

  // Task intake panel --------------------------------------------------------
  await tick();
  const panel = card(root, 'Task intake', 1020, 152, 380, 732);
  makeText(panel, 'Intake title', 'Task intake', 18, 14, 240, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  badge(panel, 300, 16, 'Draft', 'neutral');

  const X = 18;
  const W = 344;
  makeText(panel, 'Section task', '1 · TASK', X, 48, W, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  selectControl(panel, X, 65, W, 'Task type', 'Regression', { h: 40, size: 13 });
  miniControl(panel, X, 128, W, 40, 'Title', 'Pre-release checkout regression', null);
  textareaField(panel, X, 191, W, 36, 'Description', 'Verify checkout, promotions, payments and\naddress flows before the 2.7 release.');
  textareaField(panel, X, 250, W, 36, 'Acceptance criteria', 'Cart totals match pricing rules for stacked promos\nCheckout completes on staging build #841');

  makeText(panel, 'Section context', '2 · CONTEXT', X, 309, W, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  makeText(panel, 'Attachments label', 'Attachments', X, 326, 160, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textPrimary,
  });
  makeText(panel, 'Add file link', 'Add file', 302, 326, 60, 16, {
    size: 11,
    line: 15,
    weight: '600',
    color: C.textHeading,
  }, { align: 'RIGHT' });
  let chx = X;
  ['cart-checkout.har', 'spec-v2.md', 'cart.png'].forEach(function (name) {
    chip(panel, chx, 344, name, { h: 24 });
    chx += chipWidth(name) + 6;
  });
  makeText(panel, 'Related tests label', 'Related test cases & suites', X, 372, 240, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textPrimary,
  });
  chx = X;
  ['Suite · Checkout smoke', 'Case · Apply promo code'].forEach(function (name) {
    chip(panel, chx, 390, name, { h: 24 });
    chx += chipWidth(name) + 6;
  });

  makeText(panel, 'Section workflow', '3 · WORKFLOW & EXECUTION', X, 418, W, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  selectControl(panel, X, 435, 186, 'Workflow', 'Release gate', { h: 40, size: 13 });
  selectControl(panel, X + 194, 435, 150, 'Version', 'v2 · Published', { h: 40, size: 12 });
  selectControl(panel, X, 498, W, 'Test cycle', 'None — run outside cycle', {
    h: 40,
    size: 13,
    helper: 'Optional. Runs can be assigned to a cycle later.',
  });
  selectControl(panel, X, 584, W, 'Environment', 'staging', { h: 40, size: 13 });
  makeText(panel, 'Execution defaults note', 'Execution defaults come from the workflow version policy.', X, 651, W, 15, {
    size: 11,
    line: 15,
    weight: '500',
    color: C.textMuted,
  });

  button(panel, X, 676, 118, 42, 'Save draft', 'secondary');
  const startRun = button(panel, X + 126, 676, 168, 42, 'Start run…', 'primary');
  wire(startRun, '13.1M · Start run dialog');
  return root;
}

// ---------------------------------------------------------------------------
// 13.1D · Task detail
// ---------------------------------------------------------------------------
function buildTaskDetail(root) {
  root.fills = [paint(C.canvas)];
  sidebar(root, 'Projects');

  makeText(root, 'Page eyebrow', 'PROJECTS / CHECKOUT REGRESSION / TOR-1042', 260, 40, 700, 16, {
    size: 12,
    line: 16,
    weight: '700',
    color: C.textMuted,
  });
  makeText(root, 'Page title', 'Pre-release checkout regression', 260, 70, 700, 43, {
    size: 32,
    line: 43,
    weight: '700',
    color: C.textHeading,
  });

  // Task status stepper: Draft → Open → In progress → Ready for QA →
  // In QA (active) → QA complete. Past steps filled, current highlighted.
  const statusSteps = ['Draft', 'Open', 'In progress', 'Ready for QA', 'In QA', 'QA complete'];
  const currentStep = 4;
  let tsx = 260;
  statusSteps.forEach(function (step, i) {
    const state = i < currentStep ? 'past' : i === currentStep ? 'current' : 'future';
    const circle = makeFrame(root, 'Status step · ' + step, tsx, 122, 18, 18, {
      fill: state === 'current' ? C.navigation : state === 'past' ? C.surfaceSubtle : C.surfaceMuted,
      stroke: state === 'future' ? C.border : null,
      radius: 9,
    });
    makeText(circle, 'Mark', state === 'past' ? '✓' : String(i + 1), 0, 0, 18, 18, {
      size: 11,
      line: 15,
      weight: '700',
      color: state === 'current' ? C.onAction : state === 'past' ? C.successText : C.textMuted,
    }, { align: 'CENTER', valign: 'CENTER' });
    const lw = measure(step, 12, state === 'current' ? '700' : state === 'past' ? '600' : '500') + 4;
    makeText(root, 'Status step label', step, tsx + 23, 123, lw, 16, {
      size: 12,
      line: 16,
      weight: state === 'current' ? '700' : state === 'past' ? '600' : '500',
      color: state === 'future' ? C.textMuted : C.textHeading,
    }, { valign: 'CENTER' });
    tsx += 23 + lw;
    if (i < statusSteps.length - 1) {
      makeRect(root, 'Status step connector', tsx + 3, 130, 10, 1, i < currentStep ? C.selected : C.border);
      tsx += 16;
    }
  });

  // Second, separate badge: QA decision (independent of task status).
  const decisionBadge = badge(root, 920, 120, 'QA decision · Conditional pass', 'warning', { h: 26, fs: 12, lh: 16 });
  makeText(root, 'Decision helper', 'Quality disposition is independent of task status.', 924, 150, 440, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });

  const editBtn = button(root, 1108, 68, 110, 42, 'Edit task', 'secondary');
  const startRunBtn = button(root, 1228, 68, 132, 42, 'Start run', 'primary');
  wire(startRunBtn, '13.1M · Start run dialog');

  // Column 1 — description & context, test cycles -----------------------------
  const desc = card(root, 'Description & context', 260, 180, 368, 328);
  makeText(desc, 'Card title', 'Description & context', 14, 15, 240, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  makeText(desc, 'Description body', 'Verify checkout, promotions, payments and address flows before the 2.7 release. Scope covers the promo stacking change and the wallet retry fix.', 14, 48, 340, 54, {
    size: 13,
    line: 18,
    weight: '400',
    color: C.textPrimary,
  });
  hairlineText(desc, 14, 110, 340, 'ACCEPTANCE CRITERIA');
  makeText(desc, 'Criteria 1', 'Cart totals match pricing rules for stacked promos', 14, 130, 340, 32, {
    size: 13,
    line: 18,
    weight: '400',
    color: C.textPrimary,
  });
  makeText(desc, 'Criteria 2', 'Checkout completes on staging build #841', 14, 164, 340, 32, {
    size: 13,
    line: 18,
    weight: '400',
    color: C.textPrimary,
  });
  hairlineText(desc, 14, 206, 340, 'SOURCE LINKS');
  makeText(desc, 'Source 1', 'Issue tracker · TOR-1042', 14, 226, 200, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textHeading,
  });
  makeText(desc, 'Source 2', 'Pull request #214', 14, 246, 200, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textHeading,
  });
  hairlineText(desc, 14, 272, 340, 'ATTACHMENTS');
  let dchx = 14;
  ['cart-checkout.har', 'spec-v2.md'].forEach(function (name) {
    chip(desc, dchx, 290, name, { h: 24 });
    dchx += chipWidth(name) + 6;
  });

  const cycles = card(root, 'Test cycles', 260, 524, 368, 156);
  makeText(cycles, 'Card title', 'Test cycles', 14, 15, 200, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  makeText(cycles, 'Cycle 1 name', 'CY-118 · Initial testing', 14, 52, 220, 18, {
    size: 13,
    line: 18,
    weight: '600',
    color: C.textHeading,
  });
  badge(cycles, 240, 50, 'Active', 'subtle', { h: 22, fs: 11, lh: 15 });
  makeText(cycles, 'Cycle 1 link', 'View cycle', 264, 72, 90, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textHeading,
  }, { align: 'RIGHT' });
  makeText(cycles, 'Cycle 1 meta', '3 runs · 12 cases', 14, 72, 160, 16, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  });
  makeRect(cycles, 'Cycle divider', 14, 96, 340, 1, C.border);
  makeText(cycles, 'Cycle 2 name', 'CY-104 · Retest', 14, 106, 220, 18, {
    size: 13,
    line: 18,
    weight: '600',
    color: C.textHeading,
  });
  badge(cycles, 240, 104, 'Completed', 'success', { h: 22, fs: 11, lh: 15 });
  makeText(cycles, 'Cycle 2 link', 'View cycle', 264, 126, 90, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textHeading,
  }, { align: 'RIGHT' });
  makeText(cycles, 'Cycle 2 meta', '2 runs', 14, 126, 160, 16, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  });

  // Column 2 — runs, QA decision ----------------------------------------------
  const runs = card(root, 'Runs', 644, 180, 368, 224);
  makeText(runs, 'Card title', 'Runs', 14, 15, 200, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  const runRows = [
    { id: 'r-2041', status: 'Completed', tone: 'subtle', meta: 'Release gate v2 · CY-118 · 12:14 UTC' },
    { id: 'r-2035', status: 'Failed', tone: 'error', meta: 'Release gate v2 · CY-118 · 09:41 UTC' },
    { id: 'r-2019', status: 'Running', tone: 'neutral', meta: 'Checkout smoke v1 · outside cycle' },
  ];
  runRows.forEach(function (r, i) {
    const ry = 48 + i * 50;
    const rid = makeText(runs, 'Run id', r.id, 14, ry, 70, 18, {
      size: 13,
      line: 18,
      weight: '600',
      color: C.textHeading,
    });
    if (r.id === 'r-2041') wire(rid, '13.3 · Run workspace');
    const bw = badgeWidth(r.status, { h: 22, fs: 11 });
    badge(runs, 364 - bw, ry - 1, r.status, r.tone, { h: 22, fs: 11, lh: 15 });
    makeText(runs, 'Run meta', r.meta, 14, ry + 20, 300, 15, {
      size: 12,
      line: 15,
      weight: '400',
      color: C.textMuted,
    });
    if (i < runRows.length - 1) makeRect(runs, 'Run divider', 14, ry + 40, 340, 1, C.border);
  });
  makeText(runs, 'Runs footer', 'View all 5 runs', 14, 198, 160, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textHeading,
  });

  const decision = card(root, 'QA decision', 644, 424, 368, 256);
  makeText(decision, 'Card title', 'QA decision', 14, 15, 200, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  hairlineText(decision, 14, 48, 340, 'SCOPE · THIS TASK (TOR-1042)');
  badge(decision, 14, 64, 'Conditional pass', 'warning', { h: 26, fs: 12, lh: 16 });
  makeText(decision, 'Rationale', '2 product failures resolved; wallet env block waived through 12 Jan.', 14, 98, 340, 36, {
    size: 13,
    line: 18,
    weight: '400',
    color: C.textPrimary,
  });
  makeText(decision, 'Decision maker', 'Confirmed by Mina Ahmadi · 12:20 UTC · supersedes Fail (11:58 UTC)', 14, 140, 340, 32, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  });
  makeRect(decision, 'Supersede divider', 14, 178, 340, 1, C.border);
  makeText(decision, 'Previous decision', 'Fail · superseded 12:20 UTC', 14, 188, 200, 16, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  });
  makeText(decision, 'Immutability note', 'Decisions are immutable. A new decision supersedes, never edits.', 14, 212, 340, 32, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  });

  // Column 3 — activity, agent recommendation ---------------------------------
  const activity = card(root, 'Activity', 1028, 180, 392, 244);
  makeText(activity, 'Card title', 'Activity', 14, 15, 200, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  const activityRows = [
    { text: '12:20 · QA decision confirmed', actor: 'Human' },
    { text: '12:14 · Run r-2041 completed', actor: 'System' },
    { text: '12:10 · Failure classification proposed', actor: 'Agent' },
    { text: '11:58 · QA decision recorded', actor: 'Human' },
  ];
  activityRows.forEach(function (r, i) {
    const ry = 52 + i * 38;
    makeText(activity, 'Event', r.text, 14, ry, 280, 16, {
      size: 12,
      line: 16,
      weight: '400',
      color: C.textPrimary,
    });
    chip(activity, 364 - chipWidth(r.actor), ry - 2, r.actor, {
      h: 20,
      fill: r.actor === 'Human' ? C.surfaceSubtle : C.surfaceMuted,
      color: r.actor === 'Human' ? C.successText : C.textMuted,
    });
    if (i < activityRows.length - 1) makeRect(activity, 'Event divider', 14, ry + 28, 340, 1, C.border);
  });
  makeRect(activity, 'Legend divider', 14, 202, 340, 1, C.border);
  makeText(activity, 'Legend', 'Human / Agent / System actions are always distinguishable', 14, 212, 340, 30, {
    size: 11,
    line: 15,
    weight: '500',
    color: C.textMuted,
  });

  const rec = card(root, 'Recent QA decision recommendation', 1028, 440, 392, 180);
  makeText(rec, 'Card eyebrow', 'AGENT RECOMMENDATION · NOT FINAL', 14, 14, 340, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.warningText,
    letterSpacing: 0.2,
  });
  makeText(rec, 'Recommendation body', 'Agent recommends Conditional pass: both product failures are confirmed with linked defects, and the wallet environment block is waived through 12 Jan.', 14, 38, 344, 72, {
    size: 13,
    line: 18,
    weight: '400',
    color: C.textPrimary,
  });
  button(rec, 14, 122, 150, 42, 'Review & decide', 'secondary');
  return root;
}

// ---------------------------------------------------------------------------
// 13.1M · Start run dialog (full workbench canvas as backdrop)
// ---------------------------------------------------------------------------
function buildTaskIntakeDialog(root) {
  root.fills = [paint(C.canvas)];

  // Faint hint of the workbench behind the overlay: a few muted blocks.
  makeRect(root, 'Backdrop · journey', 260, 152, 740, 62, C.surfaceMuted, { opacity: 0.7 });
  makeRect(root, 'Backdrop · task list', 260, 226, 740, 396, C.surfaceMuted, { opacity: 0.55 });
  makeRect(root, 'Backdrop · activity', 260, 634, 740, 226, C.surfaceMuted, { opacity: 0.45 });
  makeRect(root, 'Backdrop · intake', 1020, 152, 380, 732, C.surfaceMuted, { opacity: 0.45 });

  const body =
    'Task: TOR-1042 · Pre-release checkout regression\n' +
    'Workflow version: Release gate · v2 (published, immutable)\n' +
    'Environment: staging\n' +
    'Test cycle: None — run outside a cycle (can be assigned later)\n' +
    '\n' +
    'Runs started from a published version cannot change it later.';

  const dialog = modal(root, 'Start run', 0, 0, 1440, 'Start workflow run', body, [
    { label: 'Cancel', kind: 'secondary', w: 110 },
    { label: 'Confirm & start run', kind: 'primary', w: 200 },
  ], {
    tag: 'Confirmation',
    dw: 500,
    dh: 348,
    bodyLineH: 18,
  });

  makeText(dialog, 'Capability helper', 'You need the run.start capability to start runs.', 20, 330, 460, 15, {
    size: 11,
    line: 15,
    weight: '400',
    color: C.textMuted,
  });

  const confirm = findByName(dialog, 'Button · Confirm & start run');
  if (confirm) wire(confirm, '13.3 · Run workspace');
  return root;
}

// ---------------------------------------------------------------------------
// 13.1S · Workbench state strip
// ---------------------------------------------------------------------------
function buildWorkbenchStates(root) {
  stateStrip(root, 'PROJECT WORKBENCH', [
    {
      tag: 'empty',
      tone: 'empty',
      headline: 'No tasks yet',
      body: 'Create a task to capture intent, attach context, and select a workflow version. A task is complete and valid with zero runs.',
    },
    {
      tag: 'loading',
      tone: 'loading',
      headline: 'Loading tasks…',
      body: 'Skeleton rows keep filters and project context in place. Actions stay disabled until the task list resolves.',
    },
    {
      tag: 'error',
      tone: 'error',
      headline: 'Couldn’t load tasks',
      body: 'Show the reason and a Retry action. Keep the last known context visible; never blank the whole workbench.',
    },
    {
      tag: 'permission',
      tone: 'disabled',
      headline: 'Permission restricted',
      body: 'Viewer role sees task lists read-only. Actions are hidden and explain the required capability (task.manage, run.start).',
    },
    {
      tag: 'success',
      tone: 'success',
      headline: 'Run started · r-2042',
      body: 'Confirm the task, pinned workflow version and run link in place. The task status does not change; QA disposition is decided separately.',
    },
  ]);
  return root;
}
