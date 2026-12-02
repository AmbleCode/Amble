import { createRequire } from 'node:module';
import { join, posix } from 'node:path';

const require = createRequire(import.meta.url);
const rules = require('./lib/packaged-personal-data.cjs');

// Rule definitions live in the shared CommonJS module so the foundation desktop
// afterPack hook can apply the identical denylist without importing ESM.
export const forbiddenPackagePath = rules.forbiddenPackagePath;
export const sensitiveTextKinds = rules.sensitiveTextKinds;

export function inspectDesktopArchive(archive) {
  // Android imports only the shared rules, without desktop dependencies.
  const asar = require('@electron/asar');
  const issues = [];
  let files = 0;
  for (const entry of asar.listPackage(archive)) {
    const name = entry.replaceAll('\\', '/').replace(/^\/+/, '');
    const stat = asar.statFile(archive, name, false);
    if (forbiddenPackagePath(name)) issues.push(`${name}: excluded artifact type`);
    if ('files' in stat) continue;
    if ('link' in stat) {
      if (
        !name.startsWith('node_modules/') ||
        posix.isAbsolute(stat.link) ||
        stat.link.split('/').includes('..')
      ) {
        issues.push(`${name}: unexpected archive link`);
      }
      continue;
    }
    files++;
    if (!/^(?:dist\/|ui\/|node_modules\/|build\/icon\.png$|package\.json$)/.test(name)) {
      issues.push(`${name}: unexpected application file`);
    }
    if (/\.(?:[cm]?js|json|html|css|txt|ya?ml|xml|ts)$/i.test(name)) {
      if (stat.size > 32 * 1024 ** 2) {
        issues.push(`${name}: text file exceeds audit size limit`);
        continue;
      }
      const text = asar.extractFile(archive, name, false).toString('utf8');
      for (const kind of sensitiveTextKinds(text)) issues.push(`${name}: possible ${kind}`);
    }
  }
  if (issues.length) {
    // Report names/categories only, never the potentially sensitive matched values.
    throw new Error(`Desktop package audit failed:\n${issues.join('\n')}`);
  }
  return { files };
}

export default async function afterPack(context) {
  const resources =
    context.electronPlatformName === 'darwin'
      ? join(
          context.appOutDir,
          `${context.packager.appInfo.productFilename}.app`,
          'Contents',
          'Resources',
        )
      : join(context.appOutDir, 'resources');
  inspectDesktopArchive(join(resources, 'app.asar'));
}
