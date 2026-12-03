// Local package artwork derived from the existing Lucide icon system.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(path.join(root, 'app/package.json'));
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const lucide = require('lucide-react');
const sharp = require('sharp');
const products = JSON.parse(
  readFileSync(new URL('./inventory.json', import.meta.url), 'utf8'),
).products;
const icons = {
  'amble-teams': 'UsersRound',
  'terminal-appearance': 'SquareTerminal',
  'github-panel': 'GitPullRequest',
  'research-marimo': 'NotebookPen',
  'video-editor': 'Clapperboard',
};
assert.deepEqual(Object.keys(icons).sort(), products.map((p) => p.id).sort());
const assets = path.join(root, 'app/packages/app/src/features/plugin-inventory/extensions/assets');
const license = readFileSync(
  path.join(path.dirname(require.resolve('lucide-react/package.json')), 'LICENSE'),
);
writeFileSync(path.join(assets, 'ICONS-LICENSE.txt'), license);
for (const product of products) {
  const svg = renderToStaticMarkup(
    React.createElement(lucide[icons[product.id]], {
      xmlns: 'http://www.w3.org/2000/svg',
      width: 128,
      height: 128,
      color: '#e7f1ec',
      strokeWidth: 1.75,
    }),
  );
  // Fixed padding and a quiet opaque backing keep the mark legible in both themes.
  const glyph = await sharp(Buffer.from(svg)).resize(80, 80).png().toBuffer();
  const png = await sharp({
    create: { width: 128, height: 128, channels: 4, background: '#203a31' },
  })
    .composite([{ input: glyph, left: 24, top: 24 }])
    .png()
    .toBuffer();
  writeFileSync(path.join(assets, `${product.id}.png`), png);
  const packageAssets = path.join(root, product.directory, 'assets');
  mkdirSync(packageAssets, { recursive: true });
  writeFileSync(path.join(packageAssets, 'icon.png'), png);
  writeFileSync(path.join(packageAssets, 'ICONS-LICENSE.txt'), license);
}
console.log(`Prepared ${products.length} local catalog and package icons.`);
