'use strict';
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Shared CJS build policy.
const sourceMapPolicy = require('./source-map-policy');
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Shared native audit boundary.
const nativeBundlePolicy = require('./native-bundle-source-map-policy.cjs');

// Shared packaged-app data rules. Both the build-time afterPack hook
// (foundation desktop) and the standalone audit CLI import these, so a new
// exclusion only has to be added once. Findings report names/categories only;
// matched values are never returned or printed.

// Keep equal to the payload audit's cap so both guards inspect the same files.
const MAX_TEXT_BYTES = 64 * 1024 ** 2;

// Cloudflare's cf.json (written by wrangler/miniflare) carries the developer's
// ISP, city, postal code, exact coordinates and timezone. These keys are
// specific enough to identify that profile without matching ordinary config.
const GEOLOCATION_KEYS = /\b(?:asOrganization|clientTcpRtt)\b/;
// Kept as two linear patterns: a single lookahead that spans the whole file is
// quadratic on the multi-megabyte license blobs we also scan.
const LATITUDE_FIELD = /"latitude"\s*:\s*"?-?\d/;
const LONGITUDE_FIELD = /"longitude"\s*:\s*"?-?\d/;

// A single regex with an unbounded gap (`[\s\S]{64,}`) overflows V8's regexp stack
// on a multi-megabyte bundle that contains the literal BEGIN marker without a
// matching END marker; the renderer entry now carries the key-validation hint
// text, so the build failed with RangeError. Find each marker and look for its
// footer procedurally instead: same detection, no recursion, any key size.
const PRIVATE_KEY_BEGIN = /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g;
const PRIVATE_KEY_END = /-----END (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g;
const PRIVATE_KEY_MIN_GAP = 64;

function hasPrivateKeyBlock(text) {
  for (const match of text.matchAll(PRIVATE_KEY_BEGIN)) {
    const start = match.index + match[0].length;
    if (start + PRIVATE_KEY_MIN_GAP > text.length) continue;
    PRIVATE_KEY_END.lastIndex = start + PRIVATE_KEY_MIN_GAP;
    if (PRIVATE_KEY_END.exec(text)) return true;
  }
  return false;
}

// Any dot-directory or state directory that only exists on a developer machine
// or in local tooling. Paths are normalized to forward slashes before matching.
const OWNER_STATE_SEGMENT =
  /(^|\/)(?:\.wrangler|\.vercel|\.dev|\.expo|\.eas|\.tasks|\.debug|\.secrets|\.vitest-attachments|\.vitest-screenshots|test-results|user-data|Local Storage|Network Persistent State|\.lyre|\.lyre-foundation|\.amble-signing|\.amble-review|\.paseo)(?:\/|$)/i;
const OWNER_STATE_FILE = /(^|\/)(?:cf\.json|cli-client-id|wrangler\.toml)$/i;
// `conversations` is legitimate inside unrelated SDKs, so scope it to the
// first-party workspace packages a dev run writes into.
const WORKSPACE_DEV_STATE =
  /(^|\/)node_modules\/@getpaseo\/[^/]+\/(?:conversations|test-results)(?:\/|$)/i;

function normalizePath(name) {
  return String(name).replaceAll('\\', '/').replace(/^\/+/, '');
}

// The server's first-party Artifacts feature lives in a directory named `artifacts`. Exempt only
// its compiled scripts and declarations under the packaged server; every other rule (and any other
// `artifacts` directory) still applies.
const FIRST_PARTY_ARTIFACTS_FEATURE =
  /^((?:(?:Contents\/)?[Rr]esources\/app\.asar\/)?node_modules\/@getpaseo\/server\/dist\/(?:server|src)\/features\/agent-session\/)artifacts(\/[^/]+\.(?:js|d\.ts))$/;

function forbiddenPackagePath(name) {
  const normalized = normalizePath(name).replace(
    FIRST_PARTY_ARTIFACTS_FEATURE,
    '$1artifacts-feature$2',
  );
  if (normalized.split('/').includes('..')) return true;
  return (
    /(^|\/)(?:\.git|\.codex|\.claude|\.ssh|\.aws|artifacts|coverage|__tests__|__fixtures__|\.env[^/]*)(?:\/|$)/i.test(
      normalized,
    ) ||
    /\.(?:map|pfx|p12|pem|key|jks|keystore|p8|mobileprovision|provisionprofile|cer|log|sqlite|sqlite3|db)$/i.test(
      normalized,
    ) ||
    /\.(?:test|spec)\.[^/]+$/i.test(normalized) ||
    /(^|\/)(?:credentials(?:\.(?:json|txt|ya?ml))?|id_rsa|id_ed25519|\.npmrc|\.netrc|\.yarnrc|auth\.json|secrets\.json)$/i.test(
      normalized,
    ) ||
    /^(?:dist|ui|node_modules\/@(?:originai|getpaseo)\/protocol)\/.*\.tsx?$/i.test(normalized) ||
    OWNER_STATE_SEGMENT.test(normalized) ||
    OWNER_STATE_FILE.test(normalized) ||
    WORKSPACE_DEV_STATE.test(normalized)
  );
}

function sensitiveTextKinds(text) {
  const patterns = [
    ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/],
    ['AWS access key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
    ['Supabase secret key', /\bsb_secret_[A-Za-z0-9_-]{16,}\b/],
    ['Supabase personal access token', /\bsbp_[A-Za-z0-9]{20,}\b/],
    ['provider key', /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{40,}\b/],
    ['Stripe live secret key', /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b/],
    ['Stripe webhook secret', /\bwhsec_[A-Za-z0-9]{16,}\b/],
    ['Cloudflare geolocation metadata', GEOLOCATION_KEYS],
    [
      'developer home path',
      /(?:[A-Z]:\\{1,2}Users\\{1,2}(?!Public\b|Default\b|foo\b|test\b|dev\b|developer\b|example\b|me\b|Administrator\b|Paseo\b)[^\\\s"']+|(?:[fF][iI][lL][eE]:\/\/|(?<![A-Za-z0-9_/.)\]-]))\/(?:Users|home)\/(?!paseo\b|claude\b|user\b|test\b|dev\b|developer\b|example\b|me\b)[a-zA-Z0-9._-]+\/)/,
    ],
  ];
  const kinds = hasPrivateKeyBlock(text) ? ['private key'] : [];
  kinds.push(...patterns.filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind));
  if (LATITUDE_FIELD.test(text) && LONGITUDE_FIELD.test(text))
    kinds.push('geolocation coordinates');
  for (const match of text.matchAll(/\beyJ[A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+/g)) {
    try {
      if (JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8')).role === 'service_role') {
        kinds.push('Supabase service-role key');
        break;
      }
    } catch {
      // Not a decodable JWT; other key patterns still apply.
    }
  }
  return kinds;
}

// Scan an @electron/asar archive and return [{path, category}] findings.
// `asar` is injected so callers use their own resolved copy.
function scanArchiveEntries(archive, asar, { textLimit = MAX_TEXT_BYTES } = {}) {
  const findings = [];
  let entries;
  try {
    entries = asar.listPackage(archive);
  } catch {
    return [{ path: normalizePath(archive), category: 'unreadable archive' }];
  }
  for (const item of entries) {
    const normalized = normalizePath(item);
    const archivePath = item.replace(/^[\\/]+/, '');
    let stat;
    try {
      stat = asar.statFile(archive, archivePath, false);
    } catch {
      findings.push({ path: normalized, category: 'unreadable archive entry' });
      continue;
    }
    if ('files' in stat) continue;
    if ('link' in stat) continue;
    if (forbiddenPackagePath(normalized))
      findings.push({ path: normalized, category: 'excluded artifact type' });
    if (!/\.(?:[cm]?js|json|html|css|txt|md|ya?ml|xml|tsx?|cmd|sh|ps1|bundle)$/i.test(normalized))
      continue;
    if (stat.size > textLimit) {
      findings.push({ path: normalized, category: 'text exceeds audit limit' });
      continue;
    }
    let bytes, text;
    try {
      bytes = asar.extractFile(archive, archivePath);
      text = bytes.toString('utf8');
    } catch {
      findings.push({ path: normalized, category: 'unreadable content' });
      continue;
    }
    for (const kind of sensitiveTextKinds(text))
      findings.push({ path: normalized, category: `possible ${kind}` });
    const native = nativeBundlePolicy.inspectNativeBundle(bytes, normalized);
    for (const category of native?.findings ?? sourceMapPolicy.findings(bytes, normalized))
      findings.push({ path: normalized, category });
  }
  return findings;
}

module.exports = { forbiddenPackagePath, sensitiveTextKinds, scanArchiveEntries };
