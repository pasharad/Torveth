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
const GENERATOR_VERSION = '2';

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
    danger: { fill: C.errorSurface, fg: C.errorText, stroke: C.errorText },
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
  // 44px canonical input height (design-audit F-08).
  const h = opt.h || 44;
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

// ---------------------------------------------------------------------------
// v2 primitives: modal dialogs, selects, switches, tooltips, prototype wiring.
// All reuse the same tokens; no new visual language.
// ---------------------------------------------------------------------------

// Overlay + modal dialog. Height is computed from rows of body text.
function modal(parent, name, x, y, w, title, body, actions, opt) {
  opt = opt || {};
  const bodyH = (opt.bodyLines || body.split('\n').length) * (opt.bodyLineH || 18) + (opt.bodyPad || 16);
  const h = opt.h || (46 + 28 + bodyH + 18 + 52 + 20);
  const overlay = makeFrame(parent, 'Overlay · ' + name, x, y, w, h, {
    fill: C.navigation,
    opacity: 0.32,
    clip: true,
  });
  const dw = opt.dw || 460;
  const dx = (w - dw) / 2;
  const dy = Math.max(56, (h - (opt.dh || h - 112)) / 2 - 8);
  const dh = opt.dh || (h - 112);
  const dialog = makeFrame(overlay, 'Dialog · ' + name, dx, dy, dw, dh, {
    fill: C.surface,
    stroke: C.border,
    radius: 14,
  });
  makeText(dialog, 'Dialog title', title, 20, 18, dw - 40, 26, {
    size: 19,
    line: 26,
    weight: '700',
    color: C.textHeading,
  });
  if (opt.tag) {
    const tw = badgeWidth(opt.tag, { fs: 11, padX: 8 });
    badge(dialog, dw - 20 - tw, 21, opt.tag, opt.tagTone || 'neutral', { h: 22, fs: 11, lh: 15 });
  }
  let by = 52;
  const lines = body.split('\n');
  lines.forEach(function (line, i) {
    if (line === '') { by += (opt.bodyLineH || 18) / 2; return; }
    makeText(dialog, 'Dialog body ' + (i + 1), line, 20, by, dw - 40, opt.bodyLineH || 18, {
      size: opt.bodySize || 13,
      line: opt.bodyLineH || 18,
      weight: '400',
      color: opt.bodyColor || C.textPrimary,
    });
    by += opt.bodyLineH || 18;
  });
  let ax = 20;
  const ay = dh - 60;
  (actions || []).forEach(function (a) {
    button(dialog, ax, ay, a.w || 120, 42, a.label, a.kind || 'secondary');
    ax += (a.w || 120) + 10;
  });
  return dialog;
}

// Select/dropdown control (canonical pattern, no raw glyph): value + chevron
// drawn from frames, and a "▾" replaced by a small triangle mark rendered as a
// rotated frame border — keep it simple: a small solid square rotated is not
// available, so use a 8x5 trapezoid approximation with two rects.
function selectControl(parent, x, y, w, label, value, opt) {
  opt = opt || {};
  const h = opt.h || 44;
  if (label) {
    makeText(parent, label + ' label', label, x, y, w, 16, {
      size: 12,
      line: 16,
      weight: '600',
      color: opt.labelColor || C.textPrimary,
    });
  }
  const boxY = y + (label ? 19 : 0);
  const box = makeFrame(parent, (label || 'Select') + ' select', x, boxY, w, h, {
    fill: opt.fill || C.surface,
    stroke: opt.stroke || C.border,
    radius: 8,
  });
  makeText(box, 'Value', value, 12, 0, w - 44, h, {
    size: opt.size || 13,
    line: 18,
    weight: opt.weight || '400',
    color: opt.placeholder ? C.textMuted : (opt.color || C.textPrimary),
  }, { valign: 'CENTER' });
  // Dropdown mark: two rects forming a chevron.
  const mk = makeFrame(box, 'Dropdown mark', w - 22, (h - 8) / 2, 10, 8, { fill: null });
  makeRect(mk, 'Mark left', 0, 0, 5, 2, C.textMuted);
  makeRect(mk, 'Mark right', 5, 0, 5, 2, C.textMuted);
  makeRect(mk, 'Mark left 2', 1, 2, 3, 2, C.textMuted);
  makeRect(mk, 'Mark right 2', 6, 2, 3, 2, C.textMuted);
  makeRect(mk, 'Mark stem', 3, 4, 4, 2, C.textMuted);
  if (opt.helper) {
    makeText(parent, (label || 'Select') + ' helper', opt.helper, x, boxY + h + 4, w, opt.helperH || 16, {
      size: 12,
      line: 16,
      weight: '400',
      color: opt.helperColor || C.textMuted,
    });
  }
  return box;
}

// Switch (on/off) with visible state label — color never the only indicator.
function switchControl(parent, x, y, label, on, opt) {
  opt = opt || {};
  const w = opt.w || 40;
  const h = opt.h || 22;
  const track = makeFrame(parent, 'Switch · ' + label, x, y, w, h, {
    fill: on ? C.selected : C.surfaceMuted,
    stroke: on ? null : C.border,
    radius: h / 2,
  });
  makeEllipse(track, 'Knob', on ? w - h + 2 : 2, 2, h - 4, on ? C.navigation : C.textMuted);
  const lw = measure(label, 12, '600') + 4;
  makeText(parent, 'Switch label', label, x + w + 8, y + (h - 16) / 2, lw, 16, {
    size: 12,
    line: 16,
    weight: '600',
    color: C.textPrimary,
  }, { valign: 'CENTER' });
  return track;
}

// Tooltip / explanatory note attached to a region.
function tooltip(parent, x, y, w, text, opt) {
  opt = opt || {};
  const lines = text.split('\n');
  const h = 14 + lines.length * 15;
  const tip = makeFrame(parent, 'Tooltip', x, y, w, h, {
    fill: C.navigation,
    radius: 8,
  });
  lines.forEach(function (line, i) {
    makeText(tip, 'Tooltip line ' + (i + 1), line, 10, 7 + i * 15, w - 20, 15, {
      size: 11,
      line: 15,
      weight: '500',
      color: C.onNavigation,
    });
  });
  return tip;
}

// Yield to Figma's event loop so the plugin never blocks the UI long enough to
// be killed as "unresponsive". Long synchronous runs are the top cause of
// mid-build plugin aborts in Figma Desktop.
function tick() {
  return new Promise(function (resolve) {
    if (typeof setTimeout === 'function') setTimeout(resolve, 0);
    else resolve();
  });
}

// Apply a single ON_CLICK -> navigate reaction to a node. Uses the modern
// Reaction shape (actions[] array) that setReactionsAsync validates under
// documentAccess:"dynamic-page". Per-call try/catch: one bad wire never stops the
// rest of the pass.
async function applyWire(node, destinationId, nav) {
  var action = {
    type: 'NODE',
    destinationId: destinationId,
    navigation: nav || 'NAVIGATE',
    transition: null,
    resetScrollPosition: true,
  };

  var reactionsModern = [
    {
      trigger: { type: 'ON_CLICK' },
      actions: [action],
    },
  ];

  var reactionsLegacy = [
    {
      action: action,
      trigger: { type: 'ON_CLICK' },
    },
  ];

  if (typeof node.setReactionsAsync === 'function') {
    // Try the modern actions[] shape first (official API as of 2024/25).
    try {
      await node.setReactionsAsync(reactionsModern);
      return;
    } catch (e) {
      // Fall through to legacy attempt below.
    }
    // Legacy fallback (single action field) for older API surfaces.
    try {
      await node.setReactionsAsync(reactionsLegacy);
      return;
    } catch (e) {
      // Both async formats failed; give up on this node.
      return;
    }
  }

  // Non-async path (older API): guarded direct assignment.
  try {
    node.reactions = reactionsLegacy;
  } catch (e) {
    // Read-only reactions on this API version: skip wiring rather than fail.
  }
}

// Prototype reaction helper. Under documentAccess:"dynamic-page" the
// `reactions` property is read-only, so we cannot assign a reaction here.
// Instead we record the intended destination in plugin data; the second pass
// in 99-main.js resolves it to a real node id and applies it with
// setReactionsAsync (or a guarded direct assignment on older API versions).
function wire(node, targetName, opt) {
  opt = opt || {};
  try {
    node.setPluginData('wireTo', targetName);
    node.setPluginData('wireNav', opt.nav || 'NAVIGATE');
  } catch (e) {
    // Plugin data is best-effort; wiring is non-essential to the design.
  }
  return node;
}

// Find a node by name inside a frame (for wiring destinations).
function findByName(root, name) {
  if (root.name === name) return root;
  const kids = root.children || [];
  for (var i = 0; i < kids.length; i++) {
    const found = findByName(kids[i], name);
    if (found) return found;
  }
  return null;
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


// ---- 20-builder.js ----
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


// ---- 30-run.js ----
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


// ---- 99-main.js ----
// ---------------------------------------------------------------------------
// Plugin entry point. Creates only tagged frames on the dedicated page and
// never edits or deletes other pages, frames, components or styles.
// v2: 10 frames (3 screens + 3 state strips + 4 supporting spec frames) with
// prototype wiring between primary navigation targets.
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
    // Row 1 — primary screens
    { name: '13.1 · Project workbench', x: 0, y: 0, w: 1440, h: 900, build: buildWorkbench },
    { name: '13.1D · Task detail', x: 1520, y: 0, w: 1440, h: 900, build: buildTaskDetail },
    { name: '13.1M · Start run dialog', x: 3040, y: 0, w: 1440, h: 900, build: buildTaskIntakeDialog },
    // Row 2 — builder
    { name: '13.2 · Workflow builder', x: 0, y: 1080, w: 1440, h: 900, build: buildBuilder },
    { name: '13.2V · Inspector variants', x: 1520, y: 1080, w: 1440, h: 900, build: buildBuilderInspectorVariants },
    { name: '13.2M · Publish & conflict dialogs', x: 3040, y: 1080, w: 1440, h: 900, build: buildBuilderDialogs },
    // Row 3 — run workspace
    { name: '13.3 · Run workspace', x: 0, y: 2160, w: 1440, h: 900, build: buildRun },
    { name: '13.3F · Failure & decision flows', x: 1520, y: 2160, w: 1440, h: 900, build: buildRunFailureFlow },
    { name: '13.3M · Run dialogs', x: 3040, y: 2160, w: 1440, h: 900, build: buildRunDialogs },
    // Row 4 — state strips (specification boards)
    { name: '13.1S · Workbench states', x: 0, y: 3140, w: 1440, h: 232, build: buildWorkbenchStates },
    { name: '13.2S · Builder states', x: 1520, y: 3140, w: 1440, h: 232, build: buildBuilderStates },
    { name: '13.3S · Run states', x: 3040, y: 3140, w: 1440, h: 232, build: buildRunStates },
  ];

  const created = [];
  const byName = {};
  const failures = [];
  // Build frames one at a time, yielding to Figma's event loop between each so
  // the plugin never blocks the UI long enough to be aborted as unresponsive.
  for (let i = 0; i < defs.length; i++) {
    const def = defs[i];
    await tick();
    let frame = null;
    try {
      frame = figma.createFrame();
      page.appendChild(frame);
      frame.name = def.name;
      frame.resize(def.w, def.h);
      frame.x = def.x;
      frame.y = def.y;
      frame.setPluginData('generator', GENERATOR);
      frame.setPluginData('generatorVersion', GENERATOR_VERSION);
      await def.build(frame);
      created.push(frame);
      byName[def.name] = frame;
    } catch (e) {
      failures.push(def.name + ': ' + String(e && e.message ? e.message : e));
      // Keep a visible marker so a partial run is self-explanatory on canvas.
      try {
        if (frame) {
          const msg = figma.createText();
          frame.appendChild(msg);
          msg.fontName = { family: 'Inter', style: 'Regular' };
          msg.fontSize = 20;
          msg.characters = 'BUILD ERROR in ' + def.name + '\n' + String(e);
          msg.x = 40;
          msg.y = 40;
          created.push(frame);
          byName[def.name] = frame;
        }
      } catch (e2) {
        // Marker is optional; the frame is dropped if it cannot be annotated.
      }
    }
    if (typeof figma.notify === 'function') {
      figma.notify('Building ' + (i + 1) + '/' + defs.length + ' · ' + def.name, { timeout: 1000 });
    }
  }

  // Second pass: resolve prototype wiring destinations by frame name. Each
  // wired node recorded its target in plugin data; now that all frames exist we
  // point reactions at real node ids via setReactionsAsync. Per-node fault
  // isolation: one rejected wire never aborts the other nine.
  let wired = 0;
  for (let f = 0; f < created.length; f++) {
    const frame = created[f];
    const stack = [frame];
    while (stack.length) {
      const n = stack.pop();
      try {
        const targetName = typeof n.getPluginData === 'function' ? n.getPluginData('wireTo') : '';
        if (targetName) {
          const target = byName[targetName];
          if (target) {
            await applyWire(n, target.id, (typeof n.getPluginData === 'function' ? n.getPluginData('wireNav') : '') || 'NAVIGATE');
            // Read back to confirm the reaction actually landed before counting.
            const applied = (typeof n.getReactionsAsync === 'function')
              ? (await n.getReactionsAsync() || []).length
              : ((n.reactions && n.reactions.length) || 0);
            if (applied > 0) wired++;
          }
        }
      } catch (e) {
        // A single node's wiring failure is non-essential; keep going.
      }
      for (let i = 0; i < (n.children || []).length; i++) stack.push(n.children[i]);
    }
    await tick();
  }

  try {
    if (typeof figma.viewport !== 'undefined' && figma.viewport.scrollAndZoomIntoView) {
      figma.viewport.scrollAndZoomIntoView(created);
    }
  } catch (e) {
    // Viewport framing is cosmetic.
  }
  return { frames: created.length, wired: wired, failures: failures };
}

main().then(function (result) {
  if (typeof figma.notify === 'function') {
    let msg = 'Torveth product screens ready on “' + PAGE_NAME + '” (' + result.frames + ' frames, ' + result.wired + ' prototype links). Existing pages were not changed.';
    if (result.failures && result.failures.length) {
      msg += ' ' + result.failures.length + ' frame(s) failed: ' + result.failures.join(' · ');
    }
    figma.notify(msg, { error: !!(result.failures && result.failures.length) });
  }
  figma.closePlugin();
}).catch(function (err) {
  if (typeof figma.notify === 'function') {
    figma.notify('Torveth product screens failed: ' + String(err), { error: true });
  }
  figma.closePlugin(String(err));
});

})();
