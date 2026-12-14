// Owner-approved exception 4be7b166-9cbe-4870-ad45-78e69f0affe9. This is one
// source-locked artifact, not permission for other packages or CDN addresses.
export const QUALIFIED_XLSX_ARCHIVE = Object.freeze({
  name: 'xlsx',
  version: '0.20.3',
  resolved: 'https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz',
  integrity:
    'sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==',
});

const xlsxLocation = /^(?:node_modules\/(?:@[^/]+\/)?[^/]+\/)*node_modules\/xlsx$/;

export function verifyCliArchiveResolution(location, entry) {
  const installName = /(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(location)?.[1];
  if (installName === 'xlsx' || entry.name === 'xlsx' || entry.installName === 'xlsx') {
    if (
      !xlsxLocation.test(location) ||
      location.split('/').includes('..') ||
      entry.link ||
      (entry.name !== undefined && entry.name !== QUALIFIED_XLSX_ARCHIVE.name) ||
      (entry.installName !== undefined && entry.installName !== QUALIFIED_XLSX_ARCHIVE.name) ||
      entry.version !== QUALIFIED_XLSX_ARCHIVE.version ||
      entry.resolved !== QUALIFIED_XLSX_ARCHIVE.resolved ||
      entry.integrity !== QUALIFIED_XLSX_ARCHIVE.integrity
    )
      throw new Error('CLI xlsx archive differs from the approved source-locked artifact');
    return;
  }
  if (entry.resolved) {
    const url = new URL(entry.resolved);
    if (
      url.origin !== 'https://registry.npmjs.org' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error('CLI lockfile resolved URL is not an ordinary public npm archive');
  }
}

export function verifyCliSourceArchivePolicy(lock, readers) {
  const entry = lock.packages?.['node_modules/xlsx'];
  if (
    lock.lockfileVersion !== 3 ||
    !entry ||
    entry.license !== 'Apache-2.0' ||
    readers.dependencies?.xlsx !== QUALIFIED_XLSX_ARCHIVE.resolved ||
    lock.packages?.['packages/document-readers']?.dependencies?.xlsx !==
      QUALIFIED_XLSX_ARCHIVE.resolved
  )
    throw new Error('CLI source lock or document-reader declaration lost the approved xlsx pin');
  verifyCliArchiveResolution('node_modules/xlsx', entry);
  return { ...QUALIFIED_XLSX_ARCHIVE };
}
