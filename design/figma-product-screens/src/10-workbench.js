// ---------------------------------------------------------------------------
// 13.1 · Project workbench
// ---------------------------------------------------------------------------
function chipWidth(label, opt) {
  opt = opt || {};
  return measure(label, opt.fs || 11, '600') + 18;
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
  makeText(box, 'Value', value, 9, 4, w - 18, h - 8, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textPrimary,
  });
  return box;
}

function buildWorkbench(root) {
  root.fills = [paint(C.canvas)];
  sidebar(root, 'Projects');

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
  makeText(root, 'Page helper', 'Create QA tasks, attach context, and choose the workflow version that will run them.', 260, 118, 780, 20, {
    size: 14,
    line: 19,
    weight: '400',
    color: C.textMuted,
  });
  button(root, 1146, 68, 148, 42, 'Manage workflows', 'secondary');
  button(root, 1302, 68, 98, 42, 'New task', 'primary');

  // Journey strip ------------------------------------------------------------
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
  const steps = ['Create task', 'Add context', 'Select workflow', 'Configure execution', 'Start workflow run'];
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
  makeText(tasks, 'Task count meta', 'Showing recent tasks', 560, 60, 162, 16, {
    size: 12,
    line: 16,
    weight: '400',
    color: C.textMuted,
  }, { align: 'RIGHT' });

  // Column headers
  const cols = [
    { key: 'TASK', x: 26, w: 230 },
    { key: 'TYPE', x: 262, w: 86 },
    { key: 'STATUS', x: 356, w: 96 },
    { key: 'WORKFLOW', x: 462, w: 158 },
    { key: 'UPDATED', x: 628, w: 94 },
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
    { title: 'Pre-release regression', meta: 'TASK-1042 · 12 cases', type: 'Regression', status: 'Running', tone: 'subtle', workflow: 'Release gate · v2', updated: '12 min ago', selected: true },
    { title: 'Promo code stacking', meta: 'TASK-1039 · 4 cases', type: 'Feature', status: 'Needs input', tone: 'warning', workflow: 'Release gate · v2', updated: '1 h ago' },
    { title: 'Guest checkout on Android 14', meta: 'TASK-1036 · 6 cases', type: 'Regression', status: 'Draft', tone: 'neutral', workflow: 'Not selected', updated: '3 h ago', mutedWorkflow: true },
    { title: 'Wallet payment retry', meta: 'TASK-1031 · 3 cases', type: 'Regression', status: 'Completed', tone: 'success', workflow: 'Release gate · v2', updated: 'Yesterday' },
    { title: 'Saved address validation', meta: 'TASK-1027 · 5 cases', type: 'Feature', status: 'Completed', tone: 'success', workflow: 'Checkout smoke · v1', updated: 'Mon' },
  ];
  rows.forEach(function (row, i) {
    const ry = 116 + i * 46;
    const rf = makeFrame(tasks, 'Task · ' + row.title, 18, ry, 704, 44, {
      fill: row.selected ? C.surfaceSubtle : null,
      stroke: row.selected ? C.selected : null,
      radius: 8,
    });
    const ox = 8;
    makeText(rf, 'Task title', row.title, ox, 3, 238, 18, {
      size: 13,
      line: 18,
      weight: '600',
      color: C.textHeading,
    });
    makeText(rf, 'Task meta', row.meta, ox, 23, 238, 15, {
      size: 12,
      line: 15,
      weight: '400',
      color: C.textMuted,
    });
    makeText(rf, 'Task type', row.type, 244, 0, 90, 44, {
      size: 12,
      line: 16,
      weight: '400',
      color: C.textPrimary,
    }, { valign: 'CENTER' });
    badge(rf, 338, 11, row.status, row.tone, { h: 22, fs: 11, lh: 15 });
    makeText(rf, 'Task workflow', row.workflow, 444, 0, 160, 44, {
      size: 12,
      line: 16,
      weight: '400',
      color: row.mutedWorkflow ? C.textMuted : C.textPrimary,
    }, { valign: 'CENTER' });
    makeText(rf, 'Task updated', row.updated, 610, 0, 78, 44, {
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
  const activity = card(root, 'Recent activity', 260, 634, 740, 226);
  makeText(activity, 'Activity title', 'Recent activity', 18, 15, 200, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  makeText(activity, 'Activity link', 'Open run r-2041', 560, 21, 162, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textHeading,
  }, { align: 'RIGHT' });
  const events = [
    { time: '12 min ago', text: 'Workflow run r-2041 started from Release gate v2', badge: 'Running', tone: 'subtle' },
    { time: '18 min ago', text: 'Context attached: cart-checkout.har added to TASK-1042' },
    { time: '1 h ago', text: 'Test cycle TC-118 created with 12 cases across 4 suites' },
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
  const panel = card(root, 'Task intake', 1020, 152, 380, 708);
  makeText(panel, 'Intake title', 'Task intake', 18, 14, 240, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  badge(panel, 300, 16, 'Draft', 'neutral');

  const X = 18;
  const W = 344;
  let cy = 52;
  makeText(panel, 'Section task', '1 · TASK', X, cy, W, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  cy += 22;
  miniControl(panel, X, cy, W, 34, 'Task type', 'Regression', 'Change');
  cy += 53 + 6;
  miniControl(panel, X, cy, W, 34, 'Title', 'Pre-release checkout regression', null);
  cy += 53 + 6;
  textareaField(panel, X, cy, W, 40, 'Description', 'Verify checkout, promotions, payments and\naddress flows before the 2.7 release.');
  cy += 19 + 40 + 6;
  textareaField(panel, X, cy, W, 40, 'Acceptance criteria', 'Cart totals match pricing rules for stacked promos\nCheckout completes on staging build #841');
  cy += 19 + 40 + 10;

  makeText(panel, 'Section context', '2 · CONTEXT', X, cy, W, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  cy += 21;
  makeText(panel, 'Attachments label', 'Attachments', X, cy, 160, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textPrimary,
  });
  makeText(panel, 'Add file link', 'Add file', 302, cy, 60, 16, {
    size: 11,
    line: 15,
    weight: '600',
    color: C.textHeading,
  }, { align: 'RIGHT' });
  cy += 18;
  let chx = X;
  ['cart-checkout.har', 'spec-v2.md', 'cart.png'].forEach(function (name) {
    chip(panel, chx, cy, name, { h: 24 });
    chx += chipWidth(name) + 6;
  });
  cy += 24 + 6;
  makeText(panel, 'Related tests label', 'Related test cases & suites', X, cy, 240, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textPrimary,
  });
  cy += 18;
  chx = X;
  ['Suite · Checkout smoke', 'Case · Apply promo code'].forEach(function (name) {
    chip(panel, chx, cy, name, { h: 24 });
    chx += chipWidth(name) + 6;
  });
  cy += 24 + 10;

  makeText(panel, 'Section workflow', '3 · WORKFLOW & EXECUTION', X, cy, W, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.textMuted,
    letterSpacing: 0.2,
  });
  cy += 21;
  miniControl(panel, X, cy, 186, 34, 'Workflow', 'Release gate', 'Change');
  miniControl(panel, X + 194, cy, 150, 34, 'Version', 'v2', 'Published');
  cy += 53 + 6;
  makeText(panel, 'Execution config label', 'Execution config', X, cy, W, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textPrimary,
  });
  cy += 20;
  miniControl(panel, X, cy, 166, 30, 'Environment', 'staging', 'Edit');
  miniControl(panel, X + 178, cy, 166, 30, 'Runner group', 'android-pixel-7', 'Edit');
  cy += 15 + 3 + 30 + 4;
  miniControl(panel, X, cy, 166, 30, 'Retry limit', '1 retry', 'Edit');
  miniControl(panel, X + 178, cy, 166, 30, 'Timeout', '20 min', 'Edit');
  cy += 15 + 3 + 30 + 12;

  button(panel, X, cy, 118, 38, 'Save draft', 'secondary');
  button(panel, X + 126, cy, 218, 38, 'Start workflow run', 'primary');
  return root;
}

function buildWorkbenchStates(root) {
  stateStrip(root, 'PROJECT WORKBENCH', [
    {
      tag: 'empty',
      tone: 'empty',
      headline: 'No tasks yet',
      body: 'Create a task to capture intent, attach context, and select a workflow version. “Create task” is the only primary action.',
    },
    {
      tag: 'loading',
      tone: 'loading',
      headline: 'Loading tasks…',
      body: 'Skeleton rows keep filters and project context in place. Actions remain disabled until the task list resolves.',
    },
    {
      tag: 'error',
      tone: 'error',
      headline: 'Couldn’t load tasks',
      body: 'Show the reason and a Retry action. Keep the last known project context visible; never blank the whole workbench.',
    },
    {
      tag: 'disabled',
      tone: 'disabled',
      headline: 'Start workflow run is disabled',
      body: 'No published workflow version is selected. Explain the requirement next to the button and link to workflow settings.',
    },
    {
      tag: 'success',
      tone: 'success',
      headline: 'Workflow run started · r-2042',
      body: 'Confirm the task, pinned workflow version, and run link in place. The task status becomes Running and activity records it.',
    },
  ]);
  return root;
}
