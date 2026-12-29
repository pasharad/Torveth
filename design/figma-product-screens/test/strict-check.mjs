// Strict-mode harness: wraps every node the plugin creates in a Proxy whose
// setters enforce real Figma Plugin API rules (the ones the permissive mock
// ignores). Violations are collected with a stack trace so the exact source
// line is identifiable. Run: node test/strict-check.mjs
import { readFileSync } from 'node:fs';
import { MockFigma } from './mock-figma.mjs';

const violations = [];
function record(kind, detail, extra) {
  const stack = String(new Error('x').stack || '').split('\n').slice(3, 7).join(' | ');
  violations.push({ kind, detail, extra, stack });
}

const VALID_H_ALIGN = new Set(['LEFT', 'CENTER', 'RIGHT', 'JUSTIFIED']);
const VALID_V_ALIGN = new Set(['TOP', 'CENTER', 'BOTTOM']);
const VALID_AUTO_RESIZE = new Set(['NONE', 'WIDTH_AND_HEIGHT', 'HEIGHT']);
const VALID_STROKE_ALIGN = new Set(['INSIDE', 'OUTSIDE', 'CENTER']);
const LOADED = new Set(['Inter:Regular', 'Inter:Medium', 'Inter:Semi Bold', 'Inter:Bold']);

function validatePaintList(v, where) {
  if (!Array.isArray(v)) return record('paints-not-array', where, typeof v);
  for (const p of v) {
    if (!p || p.type !== 'SOLID') continue;
    const c = p.color;
    if (!c || !Number.isFinite(c.r) || !Number.isFinite(c.g) || !Number.isFinite(c.b)) {
      record('paint-bad-color', where, JSON.stringify(c));
    }
    if (p.opacity !== undefined && (!Number.isFinite(p.opacity) || p.opacity < 0 || p.opacity > 1)) {
      record('paint-bad-opacity', where, String(p.opacity));
    }
  }
}

// Validate a Reaction[] payload the way real Figma's setReactionsAsync runtime
// validator does. The modern Reaction shape requires the `actions: Action[]`
// array; the singular `action` field and `preserveScrollPosition` are deprecated.
const NAVIGATION_KINDS = new Set(['NAVIGATE', 'SWAP', 'OVERLAY', 'SCROLL_TO', 'CHANGE_TO']);
function validateReactions(reactions, node) {
  const where = node && node.name ? node.name : 'node';
  if (!Array.isArray(reactions)) return record('reactions-not-array', where, typeof reactions);
  for (const r of reactions) {
    if (!r || typeof r !== 'object') { record('reaction-not-object', where, JSON.stringify(r)); continue; }
    if (!r.trigger) record('reaction-missing-trigger', where, JSON.stringify(r).slice(0, 80));
    const hasActions = Array.isArray(r.actions);
    const hasLegacy = r.action !== undefined;
    if (!hasActions && hasLegacy) {
      record('reaction-deprecated-action-field', where, 'use actions: [] instead of action:');
    }
    if (hasActions) {
      if (r.actions.length === 0) record('reaction-actions-empty', where, 'actions[] must not be empty');
      for (const a of r.actions) validateAction(a, where);
    }
    if (hasLegacy && r.action) validateAction(r.action, where);
  }
}

function validateAction(a, where) {
  if (!a || typeof a !== 'object') { record('action-not-object', where, JSON.stringify(a)); return; }
  if (a.type === 'NODE') {
    if (typeof a.destinationId !== 'string' || !a.destinationId) {
      record('action-node-missing-destination', where, String(a.destinationId));
    }
    if (!NAVIGATION_KINDS.has(a.navigation)) {
      record('action-node-bad-navigation', where, String(a.navigation));
    }
    if (a.transition !== null && (typeof a.transition !== 'object')) {
      record('action-node-bad-transition', where, String(a.transition));
    }
    if ('preserveScrollPosition' in a) {
      record('action-deprecated-preserveScrollPosition', where, 'use resetScrollPosition');
    }
  }
}

function wrap(node) {
  const target = node;
  return new Proxy(target, {
    get(t, prop) {
      const v = Reflect.get(t, prop);
      if (prop === 'children') return v ? v.map((c) => (c.__strict ? c : wrap(c))) : v;
      if (prop === 'setReactionsAsync' && typeof v === 'function') {
        // Validate the Reaction payload the way real Figma's strict runtime
        // validator does: modern `actions[]` required, deprecated fields flagged.
        return function (reactions) {
          validateReactions(reactions, t);
          return v.call(t, reactions);
        };
      }
      if (typeof v === 'function') return v.bind(t);
      return v;
    },
    set(t, prop, value) {
      switch (prop) {
        case 'fontName': {
          const key = value && `${value.family}:${value.style}`;
          if (!value || !value.family || !value.style) {
            record('fontName-invalid', String(key), JSON.stringify(value));
          } else if (!LOADED.has(key)) {
            record('fontName-not-loaded', String(key), 'font not loaded before use');
          }
          break;
        }
        case 'fontSize':
          if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
            record('fontSize-invalid', String(value), typeof value);
          }
          break;
        case 'lineHeight':
          if (value && value.unit === 'PIXELS' && !(value.value > 0)) {
            record('lineHeight-invalid', JSON.stringify(value), 'PIXELS value must be > 0');
          }
          break;
        case 'letterSpacing':
          if (value && value.unit === 'PIXELS' && !Number.isFinite(value.value)) {
            record('letterSpacing-invalid', JSON.stringify(value), 'value must be finite');
          }
          break;
        case 'characters':
          if (typeof value !== 'string') record('characters-not-string', typeof value, String(value));
          break;
        case 'textAutoResize':
          if (!VALID_AUTO_RESIZE.has(value)) record('textAutoResize-invalid', String(value), '');
          break;
        case 'textAlignHorizontal':
          if (!VALID_H_ALIGN.has(value)) record('textAlignHorizontal-invalid', String(value), '');
          break;
        case 'textAlignVertical':
          if (!VALID_V_ALIGN.has(value)) record('textAlignVertical-invalid', String(value), '');
          break;
        case 'strokeAlign':
          if (!VALID_STROKE_ALIGN.has(value)) record('strokeAlign-invalid', String(value), '');
          break;
        case 'strokeWeight':
          if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
            record('strokeWeight-invalid', String(value), typeof value);
          }
          break;
        case 'cornerRadius':
          if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
            record('cornerRadius-invalid', String(value), typeof value);
          }
          break;
        case 'fills':
          validatePaintList(value, 'fills');
          break;
        case 'strokes':
          validatePaintList(value, 'strokes');
          break;
        case 'reactions':
          // Real Figma: reactions is read-only under dynamic-page; assignment throws.
          record('reactions-direct-assign', JSON.stringify(value).slice(0, 120), 'use setReactionsAsync');
          break;
        case 'x':
        case 'y':
          if (typeof value !== 'number' || !Number.isFinite(value)) record(prop + '-invalid', String(value), typeof value);
          break;
      }
      Reflect.set(t, prop, value);
      return true;
    },
  });
}

function wrapApi(api) {
  const wrapped = {};
  for (const key of Object.keys(api)) wrapped[key] = api[key];
  for (const m of ['createFrame', 'createRectangle', 'createEllipse', 'createText', 'createPage']) {
    if (typeof api[m] === 'function') {
      wrapped[m] = function () {
        const n = api[m]();
        return wrap(n);
      };
    }
  }
  // resize is on the instance; intercept via prototype by patching the node's own.
  return wrapped;
}

const mock = new MockFigma();
const code = readFileSync(new URL('../code.js', import.meta.url), 'utf8');

// Patch: wrap resize on Node instances by wrapping create* returns (already done
// via wrap()). The Proxy's `get` returns `resize` bound to the raw node, so we
// override it here to validate dimensions.
const origWrap = wrap;
function wrapWithResize(node) {
  const p = origWrap(node);
  const raw = node;
  const origResize = raw.resize.bind(raw);
  raw.resize = function (w, h) {
    if (!(w > 0) || !(h > 0) || !Number.isFinite(w) || !Number.isFinite(h)) {
      record('resize-invalid', `${w}x${h}`, raw.name);
    }
    return origResize(w, h);
  };
  return p;
}

const api = wrapApi.call(null, mock.api);
for (const m of ['createFrame', 'createRectangle', 'createEllipse', 'createText']) {
  api[m] = function () {
    const n = mock.api[m]();
    return wrapWithResize(n);
  };
}

const sandbox = { figma: api, console };
const vm = await import('node:vm');
vm.createContext(sandbox);
try {
  vm.runInContext(code, sandbox, { filename: 'code.js' });
} catch (e) {
  record('RUNTIME-THROW', String(e && e.message), String(e && e.stack).split('\n').slice(0, 3).join(' | '));
}

// Give microtasks (loadFontAsync promises) a tick to settle.
await new Promise((r) => setTimeout(r, 50));

console.log('violations:', violations.length);
for (const v of violations.slice(0, 60)) {
  console.log(`\n[${v.kind}] ${v.detail}\n    extra: ${v.extra}\n    at: ${v.stack}`);
}
