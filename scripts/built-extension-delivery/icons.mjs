// Original Amble artwork, rasterized from hand-authored SVG sources.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(path.join(root, 'app/package.json'));
const sharp = require('sharp');
const products = JSON.parse(
  readFileSync(new URL('./inventory.json', import.meta.url), 'utf8'),
).products.filter((p) => p.id !== 'vscodium-ide');
const icons = [
  'amble-design',
  'video-editor',
  'amble-teams',
  'terminal-appearance',
  'github-panel',
  'amble-notebooks',
  'craft-anything',
  'amble-organization',
  'code-safety',
  'computer-health',

  'reply-costs',
  'git-history',
  'research-marimo',
];
assert.deepEqual(icons.slice().sort(), products.map((p) => p.id).sort());
const assets = path.join(root, 'app/packages/app/src/features/plugin-inventory/extensions/assets');
const sourceDir = path.join(root, 'scripts/built-extension-delivery/icons');
const license = Buffer.from(
  'Original Amble artwork. Copyright 2026 Amble Contributors. Licensed under Apache-2.0.\n',
);
writeFileSync(path.join(assets, 'ICONS-LICENSE.txt'), license);
for (const product of products) {
  assert(icons.includes(product.id), `Missing original SVG for ${product.id}`);
  const svg = readFileSync(path.join(sourceDir, `${product.id}.svg`));
  const png = await sharp(svg, { density: 96 })
    .resize(128, 128, { fit: 'fill' })
    .png({ compressionLevel: 9, adaptiveFiltering: false, palette: false, effort: 10 })
    .toBuffer();
  writeFileSync(path.join(assets, `${product.id}.png`), png);
  const packageAssets = path.join(root, product.directory, 'assets');
  mkdirSync(packageAssets, { recursive: true });
  writeFileSync(path.join(packageAssets, 'icon.png'), png);
  writeFileSync(path.join(packageAssets, 'ICONS-LICENSE.txt'), license);
}
console.log(`Prepared ${products.length} original catalog and package icons.`);
