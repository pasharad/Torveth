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
