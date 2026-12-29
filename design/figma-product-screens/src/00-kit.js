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
