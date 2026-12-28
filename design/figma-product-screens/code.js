// GENERATED FILE — edit src/*.js and run "npm run build" in design/figma-product-screens.
// Torveth product screens local Figma plugin. No network access, no external assets.
(function () {
'use strict';

// ---- 00-kit.js ----
// ---------------------------------------------------------------------------
// Tokens and low-level Figma node helpers.
// Visual values come from DESIGN.md, docs/handoff/tokens.json and the
// canonical 76:* frames (canvas #f7f1e3, navigation #254337, surface #fffcf5).
// ---------------------------------------------------------------------------
const PAGE_NAME = '13 · Product screens';
const GENERATOR = 'torveth-product-screens';
const GENERATOR_VERSION = '1';

const C = {
  canvas: '#f7f1e3',
  navigation: '#254337',
  surface: '#fffcf5',
  surfaceMuted: '#f4f5ec',
  surfaceSubtle: '#e7efdf',
  border: '#d7ddcf',
  textPrimary: '#23392f',
  textHeading: '#254337',
  textMuted: '#4c6457',
  onAction: '#fffcf5',
  onNavigation: '#fffcf5',
  navAccent: '#a8c9a3',
  selected: '#a8c9a3',
  onSelected: '#254337',
  successSurface: '#a8c9a3',
  successText: '#254337',
  errorSurface: '#f8e4e0',
  errorText: '#822e32',
  warningSurface: '#f4e8ca',
  warningText: '#694d13',
  neutralSurface: '#f4f5ec',
  neutralText: '#4c6457',
};

const T = {
  pageTitle: { size: 32, line: 43, weight: '700' },
  panelTitle: { size: 25, line: 33, weight: '700' },
  sectionTitle: { size: 20, line: 27, weight: '700' },
  brand: { size: 22, line: 30, weight: '700' },
  cardTitle: { size: 19, line: 26, weight: '700' },
  subheading: { size: 16, line: 22, weight: '700' },
  body: { size: 15, line: 20, weight: '400' },
  bodyStrong: { size: 15, line: 20, weight: '600' },
  nav: { size: 15, line: 20, weight: '500' },
  navActive: { size: 15, line: 20, weight: '700' },
  bodySm: { size: 14, line: 19, weight: '400' },
  bodySmStrong: { size: 14, line: 19, weight: '600' },
  bodyXs: { size: 13, line: 18, weight: '400' },
  bodyXsStrong: { size: 13, line: 18, weight: '600' },
  bodyXsMedium: { size: 13, line: 18, weight: '500' },
  micro: { size: 11, line: 15, weight: '700' },
  caption: { size: 12, line: 16, weight: '400' },
  captionStrong: { size: 12, line: 16, weight: '700' },
};

const FONT_STYLES = {
  '400': 'Regular',
  '500': 'Medium',
  '600': 'Semi Bold',
  '700': 'Bold',
};

const TONE = {
  success: { bg: C.successSurface, fg: C.successText },
  error: { bg: C.errorSurface, fg: C.errorText },
  warning: { bg: C.warningSurface, fg: C.warningText },
  neutral: { bg: C.neutralSurface, fg: C.neutralText },
  subtle: { bg: C.surfaceSubtle, fg: C.successText },
  outline: { bg: C.surface, fg: C.textMuted, border: C.border },
};

function rgb(hex) {
  const h = hex.replace('#', '');
  return {
    r: parseInt(h.slice(0, 2), 16) / 255,
    g: parseInt(h.slice(2, 4), 16) / 255,
    b: parseInt(h.slice(4, 6), 16) / 255,
  };
}

function paint(hex, opacity) {
  const p = { type: 'SOLID', color: rgb(hex) };
  if (typeof opacity === 'number' && opacity < 1) p.opacity = opacity;
  return p;
}

function makeFrame(parent, name, x, y, w, h, opt) {
  opt = opt || {};
  const n = figma.createFrame();
  parent.appendChild(n);
  n.name = name;
  n.resize(w, h);
  n.x = x;
  n.y = y;
  n.fills = opt.fill ? [paint(opt.fill, opt.opacity)] : [];
  if (opt.stroke) {
    n.strokes = [paint(opt.stroke, opt.strokeOpacity)];
    n.strokeWeight = opt.strokeWeight || 1;
    n.strokeAlign = 'INSIDE';
  } else {
    n.strokes = [];
  }
  if (opt.radius) n.cornerRadius = opt.radius;
  n.clipsContent = !!opt.clip;
  return n;
}

function makeRect(parent, name, x, y, w, h, fill, opt) {
  opt = opt || {};
  const n = figma.createRectangle();
  parent.appendChild(n);
  n.name = name;
  n.resize(w, h);
  n.x = x;
  n.y = y;
  n.fills = fill ? [paint(fill, opt.opacity)] : [];
  if (opt.stroke) {
    n.strokes = [paint(opt.stroke)];
    n.strokeWeight = opt.strokeWeight || 1;
    n.strokeAlign = 'INSIDE';
  } else {
    n.strokes = [];
  }
  if (opt.radius) n.cornerRadius = opt.radius;
  return n;
}

function makeEllipse(parent, name, x, y, d, fill, opt) {
  opt = opt || {};
  const n = figma.createEllipse();
  parent.appendChild(n);
  n.name = name;
  n.resize(d, d);
  n.x = x;
  n.y = y;
  n.fills = fill ? [paint(fill)] : [];
  if (opt.stroke) {
    n.strokes = [paint(opt.stroke)];
    n.strokeWeight = opt.strokeWeight || 1;
    n.strokeAlign = 'INSIDE';
  } else {
    n.strokes = [];
  }
  return n;
}

function makeText(parent, name, str, x, y, w, h, style, opt) {
  opt = opt || {};
  const t = figma.createText();
  parent.appendChild(t);
  t.name = name;
  const weight = style.weight || '400';
  t.fontName = { family: 'Inter', style: FONT_STYLES[weight] };
  t.fontSize = style.size;
  t.lineHeight = { unit: 'PIXELS', value: style.line };
  if (style.letterSpacing) {
    t.letterSpacing = { unit: 'PIXELS', value: style.letterSpacing };
  }
  t.characters = str;
  t.fills = [paint(style.color || C.textPrimary)];
  t.textAutoResize = 'NONE';
  t.resize(w, h);
  t.textAlignHorizontal = opt.align || 'LEFT';
  t.textAlignVertical = opt.valign || 'TOP';
  t.x = x;
  t.y = y;
  return t;
}

// Conservative Inter width estimate so pills and buttons never clip. The real
// Figma layout can be slightly narrower; extra padding reads as normal.
function measure(str, size, weight) {
  const factor = weight === '700' ? 0.60 : weight === '600' ? 0.575 : weight === '500' ? 0.55 : 0.525;
  return Math.ceil(str.length * size * factor);
}

function badgeWidth(label, opt) {
  opt = opt || {};
  const fs = opt.fs || 12;
  const padX = opt.padX || 8;
  return opt.w || Math.min(opt.maxW || 999, measure(label, fs, '700') + padX * 2 + 2);
}

function badge(parent, x, y, label, tone, opt) {
  opt = opt || {};
  const tn = TONE[tone || 'neutral'] || TONE.neutral;
  const h = opt.h || 24;
  const fs = opt.fs || 12;
  const w = badgeWidth(label, opt);
  const f = makeFrame(parent, 'Status · ' + label, x, y, w, h, {
    fill: tn.bg,
    stroke: tn.border,
    radius: 6,
  });
  makeText(f, 'Label', label, 0, 0, w, h, {
    size: fs,
    line: opt.lh || 16,
    weight: '700',
    color: tn.fg,
  }, { align: 'CENTER', valign: 'CENTER' });
  return f;
}

function button(parent, x, y, w, h, label, kind, opt) {
  opt = opt || {};
  const map = {
    primary: { fill: C.navigation, fg: C.onAction, stroke: null },
    secondary: { fill: C.surface, fg: C.textHeading, stroke: C.border },
    sage: { fill: C.surfaceSubtle, fg: C.textHeading, stroke: C.border },
    disabled: { fill: C.surfaceMuted, fg: C.textMuted, stroke: C.border },
  };
  const st = map[kind || 'secondary'];
  const b = makeFrame(parent, 'Button · ' + label, x, y, w, h, {
    fill: st.fill,
    stroke: st.stroke,
    radius: 9,
  });
  makeText(b, 'Label', label, 0, 0, w, h, {
    size: opt.fs || 14,
    line: 19,
    weight: '600',
    color: st.fg,
  }, { align: 'CENTER', valign: 'CENTER' });
  return b;
}

function card(parent, name, x, y, w, h, opt) {
  opt = opt || {};
  return makeFrame(parent, name, x, y, w, h, {
    fill: opt.fill || C.surface,
    stroke: opt.stroke === null ? null : (opt.stroke || C.border),
    radius: opt.radius === undefined ? 12 : opt.radius,
    clip: opt.clip,
  });
}

function divider(parent, x, y, w) {
  return makeRect(parent, 'Divider', x, y, w, 1, C.border);
}

function labelValue(parent, x, y, w, label, value, opt) {
  opt = opt || {};
  makeText(parent, label + ' label', label, x, y, w, 16, {
    size: 12,
    line: 16,
    weight: '700',
    color: C.textMuted,
  });
  makeText(parent, label + ' value', value, x, y + 18, w, opt.valueH || 36, {
    size: opt.size || 13,
    line: opt.line || 18,
    weight: opt.weight || '600',
    color: opt.color || C.textPrimary,
  });
}

function inputField(parent, x, y, w, label, value, opt) {
  opt = opt || {};
  const h = opt.h || 36;
  makeText(parent, label + ' label', label, x, y, w, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: opt.labelColor || C.textPrimary,
  });
  const box = makeFrame(parent, label + ' input', x, y + 19, w, h, {
    fill: opt.fill || C.surface,
    stroke: opt.stroke || C.border,
    radius: 8,
  });
  const padX = 10;
  const trailing = opt.trailing;
  const textW = trailing ? w - padX * 2 - measure(trailing, 11, '600') - 16 : w - padX * 2;
  makeText(box, 'Value', value, padX, 0, textW, h, {
    size: opt.size || 13,
    line: 18,
    weight: opt.weight || '400',
    color: opt.placeholder ? C.textMuted : (opt.color || C.textPrimary),
  }, { valign: 'CENTER' });
  if (trailing) {
    makeText(box, 'Affix', trailing, w - padX - measure(trailing, 11, '600') - 2, 0, measure(trailing, 11, '600') + 2, h, {
      size: 11,
      line: 15,
      weight: '600',
      color: C.textMuted,
    }, { align: 'RIGHT', valign: 'CENTER' });
  }
  if (opt.helper) {
    makeText(parent, label + ' helper', opt.helper, x, y + 19 + h + 4, w, 16, {
      size: 12,
      line: 16,
      weight: '400',
      color: opt.helperColor || C.textMuted,
    });
  }
  return box;
}

function hairlineText(parent, x, y, w, str, opt) {
  opt = opt || {};
  return makeText(parent, str.slice(0, 40), str, x, y, w, opt.h || 18, {
    size: opt.size || 12,
    line: opt.line || 16,
    weight: opt.weight || '700',
    color: opt.color || C.textMuted,
    letterSpacing: opt.letterSpacing === undefined ? 0.2 : opt.letterSpacing,
  });
}


// ---- 01-chrome.js ----
// ---------------------------------------------------------------------------
// Shared application chrome: workspace navigation and state strips.
// ---------------------------------------------------------------------------
const NAV_PRIMARY = ['Projects', 'Workflows', 'Runs', 'Agents', 'Intelligence', 'Components'];
const NAV_CONFIGURE = ['Environments', 'Runners', 'Members'];

function sidebar(root, active) {
  const side = makeFrame(root, 'Workspace navigation', 0, 0, 220, 900, { fill: C.navigation });
  makeText(side, 'Wordmark', 'TORVETH', 24, 24, 172, 30, {
    size: 22,
    line: 30,
    weight: '700',
    color: C.onNavigation,
  });
  makeText(side, 'Workspace eyebrow', 'QUALITY WORKSPACE', 24, 68, 172, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.navAccent,
  });

  function navItem(label, y, isActive) {
    const item = makeFrame(side, 'Nav · ' + label, 24, y, 172, 42, {
      fill: isActive ? C.selected : C.navigation,
      radius: 8,
    });
    makeText(item, 'Label', label, 11, 11, 150, 20, {
      size: 15,
      line: 20,
      weight: isActive ? '700' : '500',
      color: isActive ? C.onSelected : C.onNavigation,
    });
  }

  makeText(side, 'Workspace section', 'WORKSPACE', 24, 102, 172, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.navAccent,
  });
  NAV_PRIMARY.forEach(function (label, i) {
    navItem(label, 124 + i * 52, label === active);
  });

  makeText(side, 'Configure section', 'CONFIGURE', 24, 446, 172, 15, {
    size: 11,
    line: 15,
    weight: '700',
    color: C.navAccent,
  });
  NAV_CONFIGURE.forEach(function (label, i) {
    navItem(label, 468 + i * 52, label === active);
  });

  const footer = makeFrame(side, 'Workspace label', 24, 806, 172, 45, {});
  makeText(footer, 'Workspace name', 'Release QA', 0, 0, 172, 19, {
    size: 14,
    line: 19,
    weight: '700',
    color: C.onNavigation,
  });
  makeText(footer, 'Team name', 'Checkout team', 0, 22, 172, 18, {
    size: 13,
    line: 18,
    weight: '400',
    color: C.navAccent,
  });
  return side;
}

const STATE_TONE = {
  error: { bg: C.errorSurface, fg: C.errorText },
  warning: { bg: C.warningSurface, fg: C.warningText },
  success: { bg: C.surfaceSubtle, fg: C.successText },
  loading: { bg: C.surfaceSubtle, fg: C.successText },
  disabled: { bg: C.surfaceMuted, fg: C.textMuted },
  empty: { bg: C.surfaceMuted, fg: C.textMuted },
};

function stateStrip(root, title, items) {
  root.fills = [paint(C.surface)];
  makeText(root, 'Specification note', 'INTERACTION STATES  /  ' + title + '  ·  outside viewport', 20, 15, 1400, 18, {
    size: 13,
    line: 18,
    weight: '700',
    color: C.textMuted,
  });
  items.forEach(function (it, i) {
    const tone = STATE_TONE[it.tone] || STATE_TONE.empty;
    const x = 20 + i * 282;
    const c = makeFrame(root, 'State · ' + it.tag, x, 43, 270, 172, {
      fill: tone.bg,
      radius: 9,
    });
    makeText(c, 'State index', '0' + (i + 1) + ' · ' + it.tag.toUpperCase(), 12, 12, 246, 15, {
      size: 11,
      line: 15,
      weight: '700',
      color: tone.fg,
    });
    makeText(c, 'State headline', it.headline, 12, 35, 246, 40, {
      size: 15,
      line: 20,
      weight: '700',
      color: C.textPrimary,
    });
    makeText(c, 'State behavior', it.body, 12, 81, 246, 78, {
      size: 13,
      line: 18,
      weight: '400',
      color: C.textMuted,
    });
  });
}


// ---- 10-workbench.js ----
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


// ---- 20-builder.js ----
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


// ---- 30-run.js ----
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


// ---- 99-main.js ----
// ---------------------------------------------------------------------------
// Plugin entry point. Creates only tagged frames on the dedicated page and
// never edits or deletes other pages, frames, components or styles.
// ---------------------------------------------------------------------------
async function loadFonts() {
  const styles = ['Regular', 'Medium', 'Semi Bold', 'Bold'];
  for (let i = 0; i < styles.length; i++) {
    await figma.loadFontAsync({ family: 'Inter', style: styles[i] });
  }
}

async function main() {
  await loadFonts();
  if (typeof figma.loadAllPagesAsync === 'function') {
    await figma.loadAllPagesAsync();
  }

  let page = null;
  const pages = figma.root.children;
  for (let i = 0; i < pages.length; i++) {
    if (pages[i].type === 'PAGE' && pages[i].name === PAGE_NAME) page = pages[i];
  }
  if (!page) {
    page = figma.createPage();
    page.name = PAGE_NAME;
  }
  // With documentAccess: "dynamic-page", Figma requires the async setter.
  if (typeof figma.setCurrentPageAsync === 'function') {
    await figma.setCurrentPageAsync(page);
  } else {
    figma.currentPage = page;
  }

  // Idempotent re-runs: replace only frames created by this plugin.
  const previous = page.children.filter(function (n) {
    return n.getPluginData('generator') === GENERATOR;
  });
  previous.forEach(function (n) {
    n.remove();
  });

  const defs = [
    { name: '13.1 · Project workbench', x: 0, y: 0, w: 1440, h: 900, build: buildWorkbench },
    { name: '13.1S · Workbench states', x: 0, y: 980, w: 1440, h: 232, build: buildWorkbenchStates },
    { name: '13.2 · Workflow builder', x: 1520, y: 0, w: 1440, h: 900, build: buildBuilder },
    { name: '13.2S · Builder states', x: 1520, y: 980, w: 1440, h: 232, build: buildBuilderStates },
    { name: '13.3 · Run workspace', x: 3040, y: 0, w: 1440, h: 900, build: buildRun },
    { name: '13.3S · Run states', x: 3040, y: 980, w: 1440, h: 232, build: buildRunStates },
  ];

  const created = [];
  defs.forEach(function (def) {
    const frame = figma.createFrame();
    page.appendChild(frame);
    frame.name = def.name;
    frame.resize(def.w, def.h);
    frame.x = def.x;
    frame.y = def.y;
    frame.setPluginData('generator', GENERATOR);
    frame.setPluginData('generatorVersion', GENERATOR_VERSION);
    def.build(frame);
    created.push(frame);
  });

  if (typeof figma.viewport !== 'undefined' && figma.viewport.scrollAndZoomIntoView) {
    figma.viewport.scrollAndZoomIntoView(created);
  }
  return created.length;
}

main().then(function (count) {
  if (typeof figma.notify === 'function') {
    figma.notify('Torveth product screens ready on “' + PAGE_NAME + '” (' + count + ' frames). Existing pages were not changed.');
  }
  figma.closePlugin();
}).catch(function (err) {
  if (typeof figma.notify === 'function') {
    figma.notify('Torveth product screens failed: ' + String(err), { error: true });
  }
  figma.closePlugin(String(err));
});

})();
