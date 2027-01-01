import { spawnSync } from 'node:child_process';
import { cp, access, mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import publicConfigBuilder from '../app/packages/desktop/scripts/build-account-public-config.cjs';

export const workspaceRoot = fileURLToPath(new URL('../', import.meta.url));

const markdownTargets = [
  'markdown-it/lib/rules_inline/newline',
  'markdown-it/lib/rules_core/linkify',
  'linkify-it/index',
  'linkify-it/lib/re',
];

/** Select only reviewed installed versions; descriptor contents never select arbitrary files. */
export async function browserMarkdownPreparation({ directory, markdownRoot, linkifyRoot }) {
  const roots = { 'markdown-it': markdownRoot, 'linkify-it': linkifyRoot };
  const manifests = await Promise.all(
    Object.entries(roots).map(async ([name, root]) => {
      const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
      if (manifest.name !== name) throw new Error('Unexpected installed Markdown package.');
      return manifest;
    }),
  );
  const versions = manifests.map((manifest) => manifest.version).join('/');
  const modern = versions === '14.3.3/5.0.2';
  if (!modern && versions !== '10.0.0/2.2.0') {
    throw new Error('Unreviewed installed Markdown versions.');
  }
  const descriptorFile = path.join(
    directory,
    'docs/security/evidence',
    modern ? 'markdown-preparation-20261021.json' : 'repository-audit-20261002.json',
  );
  const descriptor = JSON.parse(await readFile(descriptorFile, 'utf8'));
  const preparation = descriptor.installedMarkdownPreparation;
  const extension = modern ? '.mjs' : '.js';
  const expectedPaths = markdownTargets.map((target) => target + extension);
  if (
    !Array.isArray(preparation?.files) ||
    preparation.files.length !== 4 ||
    new Set(preparation.files.map((entry) => entry.resolvedRelativePath)).size !== 4 ||
    preparation.files.some((entry) => !expectedPaths.includes(entry.resolvedRelativePath))
  ) {
    throw new Error('Four exact reviewed Markdown targets are required.');
  }
  const reviewFiles = [descriptorFile];
  if (modern) {
    if (descriptor.schemaVersion !== 1) throw new Error('Unreviewed Markdown descriptor schema.');
    const lockFile = path.join(directory, 'app/package-lock.json');
    const lock = JSON.parse(await readFile(lockFile, 'utf8'));
    for (const manifest of manifests) {
      const expected = preparation.packages?.[manifest.name];
      const locked = lock.packages?.[`node_modules/${manifest.name}`];
      if (
        expected?.version !== manifest.version ||
        !expected.integrity ||
        locked?.version !== expected.version ||
        locked.integrity !== expected.integrity
      ) {
        throw new Error('Markdown preparation does not match reviewed locked versions/integrity.');
      }
    }
    reviewFiles.push(lockFile);
  }
  const requiredFiles = await Promise.all(
    preparation.files.map(async (entry) => {
      const [packageName, ...parts] = entry.resolvedRelativePath.split('/');
      const file = path.join(roots[packageName], ...parts);
      const bytes = await readFile(file, 'utf8');
      const expectedLfSha256 = entry.expectedLfNormalizedSha256;
      if (
        !/^[a-f0-9]{64}$/.test(expectedLfSha256 ?? '') ||
        createHash('sha256').update(bytes.replaceAll('\r\n', '\n')).digest('hex') !==
          expectedLfSha256
      ) {
        throw new Error('Required installed Markdown target differs from reviewed hash.');
      }
      return { file, expectedLfSha256 };
    }),
  );
  return {
    requiredFiles,
    reviewFiles,
    presetFile: path.join(markdownRoot, `lib/presets/default${extension}`),
  };
}

export async function browserBuildEnvironment({
  directory = workspaceRoot,
  environment = process.env,
} = {}) {
  const inputs = await publicConfigBuilder.publicDevelopmentEnvironment(
    path.join(directory, '.env'),
    environment,
  );
  const config = publicConfigBuilder.publicAccountConfig(inputs);
  // The Paseo app web graph exceeds Node's default old-space limit; its own
  // build:web raises the heap. Keep an explicit value unless one is supplied.
  const nodeOptions = environment.NODE_OPTIONS ?? '--max-old-space-size=8192';
  return {
    ...environment,
    ...(config
      ? {
          EXPO_PUBLIC_SUPABASE_URL: config.url,
          EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: config.publishableKey,
        }
      : {}),
    NODE_OPTIONS: nodeOptions,
    PASEO_WEB_PLATFORM: 'web',
    EXPO_NO_TELEMETRY: '1',
  };
}

/**
 * Exports the foundation Expo app for the browser and returns the directory to
 * publish. The export always lands in a fresh timestamped directory so a deploy
 * can never pick up a desktop build or yesterday's assets.
 */
export async function buildAmbleBrowser({
  directory = workspaceRoot,
  environment = process.env,
  spawn = spawnSync,
  timestamp = () => new Date().toISOString().replace(/[:.]/g, '-'),
} = {}) {
  const foundation = path.join(directory, 'app');
  const output = path.join(directory, 'output/amble-browser', timestamp());
  const childEnvironment = await browserBuildEnvironment({ directory, environment });
  // A shared Windows host may have other Metro owners. Clearing an export's
  // cache must not reuse their file map or invalidate their transform store.
  // Keep this outside the publish directory so cache contents never ship.
  childEnvironment.AMBLE_BROWSER_METRO_CACHE_DIR = path.join(
    directory,
    'output/amble-browser-cache',
    path.basename(output),
  );
  if (childEnvironment.AMBLE_BROWSER_INVENTORY_REQUEST) {
    throw new Error('An inventory request must be created by this export, not inherited.');
  }
  let inventory;
  let exportInventory;
  if (childEnvironment.AMBLE_BROWSER_INVENTORY_DIR) {
    // Opt-in inventory only: the deploy export does not need this generator, and
    // the current Paseo app tree may not carry the foundation's copy.
    exportInventory = (await import('../app/scripts/metro-export-inventory.cjs')).default;
    if (childEnvironment.EXPO_PUBLIC_FOLDER && childEnvironment.EXPO_PUBLIC_FOLDER !== 'public') {
      throw new Error('Inventory requires the reviewed public folder.');
    }
    const browserRequire = createRequire(path.join(foundation, 'packages/app/package.json'));
    const markdownManifest = browserRequire.resolve('markdown-it/package.json');
    const markdownRoot = path.dirname(markdownManifest);
    const linkifyRoot = path.dirname(
      createRequire(markdownManifest).resolve('linkify-it/package.json'),
    );
    const preparation = await browserMarkdownPreparation({
      directory,
      markdownRoot,
      linkifyRoot,
    });
    inventory = exportInventory.createInventoryRequest({
      directory: childEnvironment.AMBLE_BROWSER_INVENTORY_DIR,
      outputDirectory: output,
      foundationDirectory: foundation,
      requiredFiles: preparation.requiredFiles,
      requiredPackages: [
        { name: 'markdown-it', root: markdownRoot },
        { name: 'linkify-it', root: linkifyRoot },
      ],
      copiedFiles: [
        ...[
          'robots.txt',
          'pwa-icon-512.png',
          'pwa-icon-192.png',
          'pwa-icon-maskable-512.png',
          'pwa-icon-maskable-192.png',
          'manifest.json',
          'fonts/source-sans-3.woff2',
          'fonts/source-sans-3-italic.woff2',
          'apple-touch-icon.png',
          'amble-logo.png',
          'amble-push-worker.js',
        ].map((output) => ({ file: path.join(foundation, 'packages/app/public', output), output })),
        {
          file: path.join(foundation, 'packages/app/public/amble-media-worker.js'),
          output: 'amble-media-worker.js',
          kind: 'client-media-script',
        },
        ...['decoder.js', 'libarchive.wasm', 'native-decoder.html', 'manifest.json'].map((name) => {
          const output = `archive-preview/${name}`;
          return {
            file: path.join(foundation, 'packages/app/public', output),
            output,
            ...(name === 'decoder.js' ? { kind: 'archive-preview-script' } : {}),
          };
        }),
        ...['vercel.json', '_headers'].map((output) => ({
          file: path.join(directory, 'deploy/browser', output),
          output,
        })),
      ],
      generatedFiles: [
        {
          output: 'index.html',
          kind: 'expo-single-html',
          sources: [
            path.join(foundation, 'packages/app/public/index.html'),
            path.join(foundation, 'packages/app/app.config.js'),
          ],
        },
        {
          output: 'metadata.json',
          kind: 'expo-web-metadata',
          sources: [path.join(foundation, 'packages/app/app.config.js')],
        },
        {
          output: 'favicon.ico',
          kind: 'expo-favicon',
          sources: [
            path.join(foundation, 'packages/app/assets/images/favicon.png'),
            path.join(foundation, 'packages/app/app.config.js'),
          ],
        },
      ],
      reviewFiles: [
        path.join(foundation, 'packages/app/src/utils/markdown-parser.ts'),
        path.join(foundation, 'packages/app/src/utils/assistant-markdown-parser.ts'),
        path.join(foundation, 'packages/app/src/components/markdown/renderer.tsx'),
        preparation.presetFile,
        ...preparation.reviewFiles,
      ],
    });
    childEnvironment.AMBLE_BROWSER_INVENTORY_REQUEST = inventory.requestFile;
  }
  await mkdir(path.join(childEnvironment.AMBLE_BROWSER_METRO_CACHE_DIR, 'file-map'), {
    recursive: true,
  });
  // Build in a fresh directory: never publish a desktop export or stale assets.
  const result = spawn(
    process.execPath,
    [
      path.join(foundation, 'node_modules/expo/bin/cli'),
      'export',
      // Expo inlines public configuration during transformation; a fresh output
      // directory alone can reuse transforms from an unconfigured prior build.
      '--clear',
      '--platform',
      'web',
      '--max-workers',
      '1',
      '--output-dir',
      output,
    ],
    { cwd: path.join(foundation, 'packages/app'), env: childEnvironment, stdio: 'inherit' },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const error = new Error('Amble browser export failed.');
    error.exitCode = result.status ?? 1;
    throw error;
  }
  await access(path.join(output, 'index.html'));
  await cp(path.join(directory, 'deploy/browser/vercel.json'), path.join(output, 'vercel.json'));
  await cp(path.join(directory, 'deploy/browser/_headers'), path.join(output, '_headers'));
  if (inventory) exportInventory.finishInventory(inventory);
  return output;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const output = await buildAmbleBrowser();
    console.log(`Amble browser deployment directory: ${output}`);
  } catch (error) {
    console.error(error);
    process.exitCode = error.exitCode ?? 1;
  }
}
