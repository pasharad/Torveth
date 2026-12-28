#!/usr/bin/env node
// Concatenates src/*.js into the single plain-JS plugin bundle code.js.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const src = join(dir, 'src');
const files = readdirSync(src).filter((f) => f.endsWith('.js')).sort();
const parts = files.map((f) => `// ---- ${f} ----\n` + readFileSync(join(src, f), 'utf8'));
const banner = `// GENERATED FILE — edit src/*.js and run "npm run build" in design/figma-product-screens.\n// Torveth product screens local Figma plugin. No network access, no external assets.\n`;
const bundle = banner + `(function () {\n'use strict';\n\n` + parts.join('\n\n') + `\n})();\n`;
writeFileSync(join(dir, 'code.js'), bundle);
console.log(`Built code.js from ${files.length} source files (${bundle.length} bytes).`);
