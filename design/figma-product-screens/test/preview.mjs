// Renders the generated Figma frames to HTML/PNG with real Inter metrics and
// reports any text that would clip in the fixed-size boxes.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { MockFigma } from './mock-figma.mjs';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(join(dir, '../../frontend/node_modules/playwright-core'));
const code = readFileSync(join(dir, 'code.js'), 'utf8');

const preferred = '/private/var/folders/17/rz45_12j00128pjb1nmr4wgw0000gn/T/opencode/torveth-figma-preview';
const outDir = existsSync('/private/var/folders/17/rz45_12j00128pjb1nmr4wgw0000gn/T/opencode') ? preferred : join(process.env.TMPDIR || '/tmp', 'torveth-figma-preview');
mkdirSync(outDir, { recursive: true });

const fontDir = join(dir, '../../frontend/node_modules/@fontsource/inter/files');
for (const weight of [400, 500, 600, 700]) {
  copyFileSync(join(fontDir, `inter-latin-${weight}-normal.woff2`), join(outDir, `inter-${weight}.woff2`));
}

function color(c, opacity = 1) {
  return `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${opacity})`;
}

function px(v) {
  return Math.round(v * 100) / 100;
}

function renderFlat(n, absX, absY, root, out) {
  const left = px(absX);
  const top = px(absY);
  const w = px(n.width);
  const h = px(n.height);
  let style = `position:absolute;left:${left}px;top:${top}px;width:${w}px;height:${h}px;box-sizing:border-box;`;
  if (n.type === 'TEXT') {
    const weight = { Regular: 400, Medium: 500, 'Semi Bold': 600, Bold: 700 }[n.fontName.style] || 400;
    const col = color(n.fills[0].color, n.fills[0].opacity ?? 1);
    const flex = n.textAlignVertical === 'CENTER';
    style += `font-family:Inter,sans-serif;font-weight:${weight};font-size:${n.fontSize}px;line-height:${n.lineHeight.value}px;color:${col};text-align:${n.textAlignHorizontal.toLowerCase()};white-space:pre-wrap;overflow:hidden;letter-spacing:${n.letterSpacing?.value || 0}px;`;
    if (flex) style += 'display:flex;align-items:center;';
    const align = n.textAlignHorizontal.toLowerCase();
    const innerStyle = `display:block;width:100%;text-align:${align};`;
    out.push(`<div class="node text" data-frame="${root.name}" data-name="${escapeHtml(n.name)}" data-text="${escapeHtml(n.characters.slice(0, 70))}" style="${style}"><span style="${innerStyle}">${escapeHtml(n.characters)}</span></div>`);
    return;
  }
  let fillCss = 'transparent';
  if (n.fills && n.fills.length) {
    const f = n.fills[0];
    fillCss = color(f.color, f.opacity ?? 1);
  }
  style += `background:${fillCss};`;
  if (n.strokes && n.strokes.length) {
    const s = n.strokes[0];
    style += `box-shadow:inset 0 0 0 ${n.strokeWeight || 1}px ${color(s.color, s.opacity ?? 1)};`;
  }
  if (n.type === 'ELLIPSE') style += 'border-radius:50%;';
  else if (n.cornerRadius) style += `border-radius:${n.cornerRadius}px;`;
  if (n.clipsContent) style += 'overflow:hidden;';
  out.push(`<div class="node" style="${style}"></div>`);
  for (const child of (n.children || [])) renderFlat(child, absX + child.x, absY + child.y, root, out);
}

function escapeHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function pageHtml(frame) {
  const parts = [];
  renderFlat(frame, 0, 0, frame, parts);
  const body = parts.join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Inter;font-weight:400;src:url("inter-400.woff2") format("woff2");}
@font-face{font-family:Inter;font-weight:500;src:url("inter-500.woff2") format("woff2");}
@font-face{font-family:Inter;font-weight:600;src:url("inter-600.woff2") format("woff2");}
@font-face{font-family:Inter;font-weight:700;src:url("inter-700.woff2") format("woff2");}
html,body{margin:0;padding:0;background:#ffffff;}
#root{position:relative;width:${frame.width}px;height:${frame.height}px;overflow:hidden;background:#ffffff;}
</style></head><body><div id="root">${body}</div></body></html>`;
}

const mock = new MockFigma();
await mock.run(code);
const page = mock.root.children[1];
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
const report = [];
let totalIssues = 0;
for (const frame of page.children) {
  const slug = frame.name.split(' · ')[0].replace(/[^a-z0-9.]/gi, '-').toLowerCase();
  const htmlPath = join(outDir, `${slug}.html`);
  writeFileSync(htmlPath, pageHtml(frame));
  const pageObj = await browser.newPage({ viewport: { width: frame.width, height: frame.height }, deviceScaleFactor: 1 });
  await pageObj.goto('file://' + htmlPath);
  await pageObj.evaluate(() => document.fonts.ready);
  const issues = await pageObj.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('.text')) {
      const span = el.querySelector('span');
      const outer = el.getBoundingClientRect();
      const inner = span.getBoundingClientRect();
      const horizontal = span.scrollWidth > el.clientWidth + 1;
      const vertical = inner.height > outer.height + 1.5;
      if (horizontal || vertical) {
        out.push({
          name: el.dataset.name,
          text: el.dataset.text,
          issue: [horizontal ? 'horizontal' : '', vertical ? `vertical ${Math.round(inner.height)}>${Math.round(outer.height)}` : ''].filter(Boolean).join(', '),
        });
      }
    }
    return out;
  });
  const pngPath = join(outDir, `${slug}.png`);
  await pageObj.screenshot({ path: pngPath });
  await pageObj.close();
  report.push({ frame: frame.name, png: pngPath, html: htmlPath, issues });
  totalIssues += issues.length;
}

await browser.close();
for (const r of report) {
  console.log(`${r.frame} → ${r.png} (${r.issues.length} text issues)`);
  for (const issue of r.issues) console.log(`  ! ${issue.name}: ${issue.issue} — “${issue.text}”`);
}
console.log(`Preview dir: ${outDir}`);
if (totalIssues > 0) process.exitCode = 1;
