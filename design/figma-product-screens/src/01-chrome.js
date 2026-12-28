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
