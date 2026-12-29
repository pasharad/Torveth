import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { MockFigma } from './mock-figma.mjs';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const code = readFileSync(join(dir, 'code.js'), 'utf8');
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

const ALLOWED_COLORS = new Set([
  'f7f1e3', '254337', 'fffcf5', 'f4f5ec', 'e7efdf', 'd7ddcf', '23392f',
  '4c6457', 'a8c9a3', 'f8e4e0', '822e32', 'f4e8ca', '694d13',
]);
const ALLOWED_SIZES = new Set([9, 10, 11, 12, 13, 14, 15, 16, 19, 20, 22, 32]);
const ALLOWED_WEIGHTS = new Set(['Regular', 'Medium', 'Semi Bold', 'Bold']);

function hex(color) {
  const c = (v) => Math.round(v * 255).toString(16).padStart(2, '0');
  return c(color.r) + c(color.g) + c(color.b);
}

function walk(node, fn, ox = 0, oy = 0) {
  fn(node, ox, oy);
  for (const child of node.children) {
    walk(child, fn, ox + child.x, oy + child.y);
  }
}

function signature(rootFrames) {
  const lines = [];
  for (const root of rootFrames) {
    walk(root, (n, ax, ay) => {
      if (n.type === 'TEXT') {
        lines.push(`${root.name}|${ax},${ay},${n.width},${n.height}|${n.characters}|${n.fontSize}/${n.lineHeight.value}|${n.fontName.style}`);
      } else {
        lines.push(`${root.name}|${ax},${ay},${n.width},${n.height}|${n.type}|${n.name}|${n.fills.map((f) => hex(f.color)).join(',')}`);
      }
    });
  }
  return lines.join('\n');
}

// Static hygiene checks ------------------------------------------------------
assert.equal(manifest.main, 'code.js');
assert.equal(manifest.networkAccess.allowedDomains[0], 'none');
assert.ok(!/X-Figma-Token|FIGMA_ACCESS_TOKEN|figma-token/i.test(code), 'No Figma token may appear in plugin code');
assert.ok(!/https?:\/\//i.test(code), 'Plugin must not reference external URLs');

// First run ------------------------------------------------------------------
const mock = new MockFigma({ existingFrames: ['08.1 · Create project', '08.4 · Test evidence'] });
await mock.run(code);
assert.ok(mock.notifications.length >= 1, 'completion is announced');
assert.ok(mock.notifications.every((n) => (n.opts.error || false) === false), 'no error notifications on a clean run');
assert.match(mock.notifications[mock.notifications.length - 1].msg, /ready on/, 'final toast reports success');
assert.equal(mock.root.children.length, 2, 'Only one new page is created');
const existingPage = mock.root.children[0];
assert.equal(existingPage.name, 'Page 1');
assert.equal(existingPage.children.length, 2, 'Existing page frames are untouched');
assert.deepEqual(existingPage.children.map((n) => n.name), ['08.1 · Create project', '08.4 · Test evidence']);

const page = mock.root.children[1];
assert.equal(page.name, '13 · Product screens');
assert.equal(page.children.length, 12);
const expected = [
  ['13.1 · Project workbench', 0, 0, 1440, 900],
  ['13.1D · Task detail', 1520, 0, 1440, 900],
  ['13.1M · Start run dialog', 3040, 0, 1440, 900],
  ['13.2 · Workflow builder', 0, 1080, 1440, 900],
  ['13.2V · Inspector variants', 1520, 1080, 1440, 900],
  ['13.2M · Publish & conflict dialogs', 3040, 1080, 1440, 900],
  ['13.3 · Run workspace', 0, 2160, 1440, 900],
  ['13.3F · Failure & decision flows', 1520, 2160, 1440, 900],
  ['13.3M · Run dialogs', 3040, 2160, 1440, 900],
  ['13.1S · Workbench states', 0, 3140, 1440, 232],
  ['13.2S · Builder states', 1520, 3140, 1440, 232],
  ['13.3S · Run states', 3040, 3140, 1440, 232],
];
page.children.forEach((frame, i) => {
  const [name, x, y, w, h] = expected[i];
  assert.equal(frame.name, name);
  assert.equal(frame.getPluginData('generator'), 'torveth-product-screens');
  assert.deepEqual([frame.x, frame.y, frame.width, frame.height], [x, y, w, h], name + ' geometry');
  assert.equal(frame.effects.length, 0);
});

// Token, typography, and bounds checks --------------------------------------
let texts = 0;
let nodes = 0;
for (const frame of page.children) {
  walk(frame, (n, ax, ay) => {
    nodes++;
    if (n.type === 'TEXT') {
      texts++;
      assert.equal(n.fontName.family, 'Inter');
      assert.ok(ALLOWED_WEIGHTS.has(n.fontName.style), 'weight ' + n.fontName.style);
      assert.ok(ALLOWED_SIZES.has(n.fontSize), 'font size ' + n.fontSize);
      assert.ok(n.characters.length > 0, 'empty text in ' + n.name);
      assert.ok(n.lineHeight.unit === 'PIXELS', 'line height unit');
      assert.ok(mock.fontsLoaded.has('Inter:' + n.fontName.style), 'font loaded ' + n.fontName.style);
    }
    for (const p of [...n.fills, ...n.strokes]) {
      assert.equal(p.type, 'SOLID', 'flat solid fills only');
      assert.ok(ALLOWED_COLORS.has(hex(p.color)), 'unexpected color #' + hex(p.color));
    }
    assert.equal((n.effects || []).length, 0, 'no shadows/gradients/blur');
    // stay inside the root frame (ports may extend 3px outside a node card)
    assert.ok(ax >= -0.5 && ay >= -0.5 && ax + n.width <= frame.width + 0.5 && ay + n.height <= frame.height + 0.5,
      `node out of frame: ${frame.name} / ${n.name} @ ${ax},${ay} ${n.width}x${n.height}`);
    if (n.type === 'TEXT') {
      const nl = (n.characters.match(/\n/g) || []).length + 1;
      assert.ok(n.height >= nl * n.lineHeight.value - 0.5, `text box shorter than its explicit lines: ${n.name}`);
    }
  });
}
assert.ok(texts > 300, 'screen content exists: ' + texts + ' text nodes');
assert.deepEqual([...mock.fontsLoaded].sort(), ['Inter:Bold', 'Inter:Medium', 'Inter:Regular', 'Inter:Semi Bold']);

// Second run: idempotent, preserves user frames on the plugin page ----------
const sig1 = signature(page.children);
const userFrame = mock.api.createFrame();
userFrame.name = 'User added frame · must survive';
userFrame.resize(300, 200);
page.appendChild(userFrame);
const sentinelIds = existingPage.children.map((n) => n.id);
await mock.run(code);
assert.equal(mock.root.children.length, 2);
assert.deepEqual(existingPage.children.map((n) => n.id), sentinelIds, 'Existing page still untouched');
assert.equal(page.children.length, 13, '12 regenerated + 1 user frame');
assert.ok(page.children.some((n) => n.name === 'User added frame · must survive'));
const tagged = page.children.filter((n) => n.getPluginData('generator') === 'torveth-product-screens');
assert.equal(tagged.length, 12);
assert.equal(signature(tagged), sig1, 'Re-runs produce the same frames');

// Prototype wiring: reactions resolve to real destination frame ids ---------
let wiredCount = 0;
const idByName = new Map(page.children.map((n) => [n.id, n.name]));
for (const frame of tagged) {
  walk(frame, (n) => {
    if (n.reactions && n.reactions.length) {
      wiredCount++;
      const r = n.reactions[0];
      assert.equal(r.trigger.type, 'ON_CLICK');
      assert.equal(r.action.type, 'NODE');
      assert.ok(idByName.has(r.action.destinationId), 'wired destination is a real frame');
      assert.ok(!r.action.destinationNodeName, 'placeholder name cleared after resolution');
    }
  });
}
assert.ok(wiredCount >= 3, 'prototype links exist: ' + wiredCount);

console.log(`Verified: 2 pages, 12 generated frames, ${nodes} nodes, ${texts} text layers, ${wiredCount} prototype links, idempotent re-run, tokens/typography/bounds clean.`);
