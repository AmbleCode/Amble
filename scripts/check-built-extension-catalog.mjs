// Read-only inventory: package discovery cannot silently omit a new product.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const catalogPath = 'app/packages/app/src/features/plugin-inventory/extensions/built-catalog.json';
const catalog = JSON.parse(readFileSync(path.join(root, catalogPath), 'utf8'));
const authorRecipes = new Set(
  [
    'agent-configuration',
    'agent-tools',
    'buttons',
    'catppuccin',
    'chords-quick-actions',
    'composer-controls',
    'deepseek-harness',
    'diff-watch',
    'hosts',
    'inline-thinking',
    'lifecycle-actions',
    'lifecycle-logger',
    'linear',
    'local-plugin',
    'markdown-panel',
    'media-stream',
    'modal-ui',
    'new-workspace-issues',
    'pdf-panel',
    'provider-acp-transformer',
    'provider-direct',
    'settings',
    'sidebar-views',
    'timeline-items',
    'translations',
    'workspace-row-badges',
    'worktree-placement',
    'worktrunk',
  ].map((name) => `plugin-examples/${name}`),
);
// Retired products: source stays in the repository but they are no longer catalogued or packaged.
// Keep in step with `withdrawn` in scripts/built-extension-delivery/inventory.json.
const withdrawn = new Set([
  'extensions/amble-context',
  'plugin-examples/git-insights',
  'plugin-examples/research-mlflow',
  'plugin-examples/research-perspective',
  'plugin-examples/whisper-dictation',
]);
const fail = (message) => {
  throw new Error(`EXTENSION_CATALOG_INVALID: ${message}`);
};
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const extensionsDir = 'app/packages/app/src/features/plugin-inventory/extensions';
const maxDemoImageBytes = 600 * 1024;
const sourceFiles = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((item) => {
    if (item.name === 'node_modules' || item.name.startsWith('.')) return [];
    const full = path.join(directory, item.name);
    if (item.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/u.test(item.name) && !/\.test\.tsx?$/u.test(item.name) ? [full] : [];
  });
// Operations a package advertises to agents: defineRpc(...) calls carrying an `agent` block.
function advertisedOperations(source) {
  const names = new Set();
  for (const file of sourceFiles(source)) {
    for (const chunk of readFileSync(file, 'utf8')
      .split(/defineRpc\s*\(/u)
      .slice(1)) {
      const call = chunk.split(/\n\}\)/u)[0];
      const name = /\bname:\s*["']([^"']+)["']/u.exec(call)?.[1];
      if (name && /\bagent:\s*\{/u.test(call)) names.add(name);
    }
  }
  return names;
}
function checkAgentOperations(entry, source) {
  if (!('agentOperations' in entry)) return;
  const declared = entry.agentOperations.map((operation) => operation.method);
  if (new Set(declared).size !== declared.length) fail(`Duplicate agent operation: ${entry.id}`);
  const advertised = advertisedOperations(source);
  const missing = declared.filter((method) => !advertised.has(method));
  const unlisted = [...advertised].filter((method) => !declared.includes(method));
  if (missing.length || unlisted.length)
    fail(
      `Agent operations differ from package source for ${entry.id} (not advertised: ${missing.join(',') || 'none'}; unlisted: ${unlisted.join(',') || 'none'}).`,
    );
}
// Demo media is bundled with the app: every named image must exist, be small and be registered.
function checkDemo(entry) {
  if (!('demo' in entry)) {
    if (entry.demoUnavailable !== 'No demo available yet')
      fail(`Missing demo or explicit placeholder: ${entry.id}`);
    return;
  }
  const registry = readFileSync(path.join(root, extensionsDir, 'demo-media.ts'), 'utf8');
  const images = entry.demo.images
    ? entry.demo.images.map((image) => image.src)
    : [
        ...entry.demo.steps.flatMap((step) => [step.image, ...(step.poster ? [step.poster] : [])]),
        ...(entry.demo.video ? [entry.demo.video.poster] : []),
      ];
  for (const image of images) {
    if (
      typeof image !== 'string' ||
      !/^[a-z0-9-]+\/[a-z0-9._-]+\.(png|jpg|webp)$/u.test(image) ||
      image.includes('..')
    )
      fail(`Unsafe demo image: ${entry.id}`);
    const file = path.join(root, extensionsDir, 'assets/demos', image);
    if (!image.startsWith(`${entry.id}/`) || !existsSync(file))
      fail(`Missing or foreign demo image: ${entry.id} ${image}`);
    if (statSync(file).size > maxDemoImageBytes) fail(`Demo image too large: ${entry.id} ${image}`);
    if (!registry.includes(`"${image}"`)) fail(`Unregistered demo image: ${entry.id} ${image}`);
  }
}
const products = new Map();
for (const entry of catalog) {
  if (!text(entry.id) || products.has(entry.directory))
    fail('Duplicate or invalid product identity.');
  if (!['plugin', 'addon'].includes(entry.category))
    fail(`Missing or invalid category: ${entry.id}`);
  if (catalog.filter((candidate) => candidate.id === entry.id).length !== 1)
    fail('Duplicate product ID.');
  if (!/^(extensions|plugin-examples)\/[a-z0-9-]+$/u.test(entry.directory))
    fail('Invalid product directory.');
  if (![entry.name, entry.version, entry.license, entry.summary, entry.reason].every(text))
    fail(`Missing metadata: ${entry.id}`);
  if (!['source', 'held'].includes(entry.status) || 'download' in entry)
    fail(`Unqualified download: ${entry.id}`);
  if ('releaseTag' in entry && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u.test(entry.releaseTag ?? ''))
    fail(`Invalid release tag: ${entry.id}`);
  if (entry.releaseTag && !entry.releaseTag.endsWith(`-v${entry.version}`))
    fail(`Release tag/version drift: ${entry.id}`);
  for (const field of ['setup', 'requirements']) {
    if (!Array.isArray(entry[field]) || !entry[field].length || !entry[field].every(text))
      fail(`Missing ${field}: ${entry.id}`);
  }
  products.set(entry.directory, entry);
}
let productCount = 0;
let recipeCount = 0;
for (const parent of ['extensions', 'plugin-examples']) {
  for (const directory of readdirSync(path.join(root, 'app', parent), { withFileTypes: true })) {
    if (!directory.isDirectory()) continue;
    const relative = `${parent}/${directory.name}`;
    const source = path.join(root, 'app', relative);
    if (!existsSync(path.join(source, 'paseo-plugin.json'))) continue;
    if (authorRecipes.has(relative)) {
      recipeCount++;
      continue;
    }
    if (withdrawn.has(relative)) {
      if (products.has(relative)) fail(`Withdrawn product is still catalogued: ${relative}`);
      continue;
    }
    const entry = products.get(relative);
    if (!entry) fail(`Unlisted product or unclassified author recipe: ${relative}`);
    checkAgentOperations(entry, source);
    checkDemo(entry);
    const manifest = JSON.parse(readFileSync(path.join(source, 'paseo-plugin.json'), 'utf8'));
    if (entry.demo?.images) {
      const fromManifest = manifest.demo && {
        ...manifest.demo,
        images: manifest.demo.images.map((image) => ({
          ...image,
          src: `${entry.id}/${path.basename(image.src)}`,
        })),
      };
      if (JSON.stringify(fromManifest) !== JSON.stringify(entry.demo))
        fail(`Manifest/catalog demo drift: ${entry.id}`);
      for (const image of manifest.demo.images) {
        const packaged = path.join(source, image.src);
        const bundled = path.join(
          root,
          extensionsDir,
          'assets/demos',
          entry.id,
          path.basename(image.src),
        );
        if (!existsSync(packaged) || !readFileSync(packaged).equals(readFileSync(bundled)))
          fail(`Package/catalog demo image drift: ${entry.id}`);
      }
    }
    const metadata = JSON.parse(readFileSync(path.join(source, 'package.json'), 'utf8'));
    if (manifest.icon !== 'assets/icon.png') fail(`Missing package icon: ${entry.id}`);
    const icon = readFileSync(path.join(source, manifest.icon));
    const catalogIcon = readFileSync(
      path.join(
        root,
        'app/packages/app/src/features/plugin-inventory/extensions/assets',
        `${entry.id}.png`,
      ),
    );
    if (
      !icon.equals(catalogIcon) ||
      icon.subarray(1, 4).toString() !== 'PNG' ||
      icon.readUInt32BE(16) !== 128 ||
      icon.readUInt32BE(20) !== 128
    )
      fail(`Invalid or mismatched icon: ${entry.id}`);
    if (!existsSync(path.join(source, 'assets/ICONS-LICENSE.txt')))
      fail(`Missing icon attribution: ${entry.id}`);
    if (metadata.files && !metadata.files.some((name) => ['assets', 'assets/**'].includes(name)))
      fail(`Icon excluded from package: ${entry.id}`);
    if (manifest.id !== entry.id || metadata.version !== entry.version)
      fail(`Package metadata drift: ${entry.id}`);
    if (!existsSync(path.join(source, 'README.md'))) fail(`Missing setup guide: ${entry.id}`);
    if (
      !existsSync(path.join(source, 'index.client.tsx')) &&
      !existsSync(path.join(source, 'index.client.ts'))
    )
      fail(`Missing client entry: ${entry.id}`);
    productCount++;
  }
}
if (productCount !== products.size || recipeCount !== authorRecipes.size)
  fail('Catalogue or author recipe source is missing.');
console.log(
  JSON.stringify({
    result: 'PASS',
    productPackages: productCount,
    authorRecipes: recipeCount,
    externalCurated: ['VSCodium IDE'],
    held: catalog.filter((entry) => entry.status === 'held').map((entry) => entry.id),
  }),
);
