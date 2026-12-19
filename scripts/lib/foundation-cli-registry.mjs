import http from 'node:http';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import { npmScope } from './foundation-cli-distribution.mjs';

export const npmTarballPath = (item) =>
  `${item.name}/-/${item.name.split('/').at(-1)}-${item.version}.tgz`;

const UPSTREAM_ORIGIN = 'https://registry.npmjs.org';

function hasDeniedTargetCharacter(value, minimumPrintable) {
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (codePoint < minimumPrintable || codePoint === 0x7f || character === '\\') return true;
  }
  return false;
}

function registryTarget(raw) {
  // npm sends origin-form targets. Never let a target select an authority or
  // pass malformed escapes/control bytes through the HTTP callback or Location.
  if (
    typeof raw !== 'string' ||
    !raw.startsWith('/') ||
    raw.startsWith('//') ||
    hasDeniedTargetCharacter(raw, 0x21) ||
    raw.includes('#')
  )
    throw new Error('Invalid registry target');
  const target = new URL(UPSTREAM_ORIGIN);
  const queryStart = raw.indexOf('?');
  target.pathname = queryStart < 0 ? raw : raw.slice(0, queryStart);
  target.search = queryStart < 0 ? '' : raw.slice(queryStart);
  if (target.origin !== UPSTREAM_ORIGIN || target.username || target.password)
    throw new Error('Invalid registry target');
  const pathname = decodeURIComponent(target.pathname);
  const query = decodeURIComponent(target.search);
  if (
    pathname.startsWith('//') ||
    hasDeniedTargetCharacter(pathname, 0x21) ||
    hasDeniedTargetCharacter(query, 0x20)
  )
    throw new Error('Invalid registry target');
  return { pathname: pathname.slice(1), location: target.href };
}

export async function previewCliRegistry(manifest, directory) {
  const names = new Map(manifest.packages.map((item) => [item.name, item]));
  const requests = [];
  const server = http.createServer((request, response) => {
    let target;
    try {
      target = registryTarget(request.url);
    } catch {
      response.writeHead(400, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: 'Invalid registry request target' }));
      return;
    }
    const { pathname } = target;
    requests.push(pathname);
    const item = names.get(pathname);
    if (item) {
      const version = {
        ...item.manifest,
        _hasShrinkwrap: item.files?.some((file) => file.path === 'npm-shrinkwrap.json') ?? false,
        dist: {
          tarball: `http://127.0.0.1:${server.address().port}/tarballs/${item.filename}`,
          integrity: item.integrity,
          shasum: item.shasum,
        },
      };
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({
          name: item.name,
          'dist-tags': { [item.version.includes('-') ? 'beta' : 'latest']: item.version },
          versions: { [item.version]: version },
        }),
      );
      return;
    }
    const archive = manifest.packages.find(
      (value) => pathname === `tarballs/${value.filename}` || pathname === npmTarballPath(value),
    );
    if (archive) {
      response.writeHead(200, { 'content-type': 'application/octet-stream' });
      createReadStream(join(directory, archive.filename)).pipe(response);
    } else if (
      pathname.startsWith('@getpaseo/') ||
      pathname.startsWith(`${npmScope}/`) ||
      pathname.startsWith('tarballs/')
    ) {
      response.writeHead(404);
      response.end(
        JSON.stringify({ error: 'Unknown archive or upstream first-party fallback is denied' }),
      );
    } else {
      response.writeHead(302, { location: target.location });
      response.end();
    }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { server, requests, url: `http://127.0.0.1:${server.address().port}/` };
}
