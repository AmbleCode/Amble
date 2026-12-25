// Modified by Amble Contributors. See app/MODIFICATIONS.md.

// A cold CI runner transforms the whole web bundle (≈ 6,200 modules) on this request: 70–120 s
// on GitHub's runners. The limit only catches a Metro that stopped making progress.
export const COLD_BUNDLE_TIMEOUT_MS = 300_000;

// Async chunks a host connection waits on before the app can show it as Connected. Metro compiles
// an async chunk on its first request, and the protocol validator alone can take over a minute
// cold, so without this the first test's host reads Offline until the chunk lands.
const CONNECTION_CHUNKS = ["packages/protocol/dist/validation/ws-outbound"];

// Settings loads its body as a further async chunk, about 8,000 modules that take longer to
// compile cold than a test waits for the page.
const SETTINGS_BODY_CHUNK = "packages/app/src/screens/settings/settings-body";

/**
 * Split-bundle URLs a dev bundle names for its async imports (`/dir/module.bundle?...`). Metro
 * joins them with the host's path separator, so Windows hosts write backslashes.
 * @param {string} bundle
 */
function asyncChunkUrls(bundle) {
  return [...bundle.matchAll(/"((?:\/|\\\\)[^"]*?\.bundle\?[^"]*)"/g)]
    .filter((match) => !inComment(bundle, match.index))
    .map((match) => String(JSON.parse(`"${match[1]}"`)).replaceAll("\\", "/"));
}

// A dev bundle keeps comments. Expo's own docs name an example URL ("/foobar.bundle?...") in one,
// and it is not a chunk the app can load, so only URLs in code count.
// Modified by Amble: skip URLs that sit on a comment line.
function inComment(bundle, index) {
  const start = bundle.lastIndexOf("\n", index) + 1;
  return /^\s*(?:\*|\/\/|\/\*)/.test(bundle.slice(start, index));
}

/**
 * @param {URL} url
 * @param {number} timeoutMs
 */
async function compile(url, timeoutMs) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `Metro bundle warmup failed for ${url.pathname}: HTTP ${response.status}\n${text.slice(0, 3000)}`,
    );
  }
  return text;
}

// Modified by Amble: allow a bounded override for slower Windows development hosts.
function readWarmupTimeoutMs() {
  const timeoutMs = Number(process.env.E2E_METRO_WARMUP_TIMEOUT_MS ?? COLD_BUNDLE_TIMEOUT_MS);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 600_000) {
    throw new Error("E2E_METRO_WARMUP_TIMEOUT_MS must be between 1000 and 600000");
  }
  return timeoutMs;
}

/**
 * @param {number} port
 * @param {{ includeLazyChunks?: boolean }} [options]
 */
export async function warmMetro(port, options = {}) {
  const { includeLazyChunks = true } = options;
  const timeoutMs = readWarmupTimeoutMs();
  const origin = `http://127.0.0.1:${port}`;
  const documentResponse = await fetch(origin, { signal: AbortSignal.timeout(timeoutMs) });
  if (!documentResponse.ok) {
    throw new Error(`Metro document warmup failed with HTTP ${documentResponse.status}`);
  }
  const document = await documentResponse.text();
  const scriptSources = [...document.matchAll(/<script[^>]+src=["']([^"']+)["']/g)].map(
    (match) => match[1],
  );
  if (scriptSources.length === 0) {
    throw new Error("Metro document warmup found no scripts to compile");
  }
  /** @type {Set<string>} */
  const chunks = new Set();
  for (const source of scriptSources) {
    const scriptUrl = new URL(source, origin);
    if (scriptUrl.origin !== origin) continue;
    for (const chunk of asyncChunkUrls(await compile(scriptUrl, timeoutMs))) chunks.add(chunk);
  }
  for (const name of CONNECTION_CHUNKS) {
    const chunk = [...chunks].find((url) => url.startsWith(`/${name}.bundle?`));
    if (!chunk) {
      throw new Error(`Metro warmup found no async chunk for ${name} in the app bundle`);
    }
    await compile(new URL(chunk, origin), timeoutMs);
  }
  // Each Settings chunk names the next one, so follow them as they are compiled. A Set visits
  // entries added while it is being walked, and each only once. The other lazy chunks (file pane,
  // terminal pane and other heavy screens) are warmed here too, unless the caller opts out.
  let settingsBody = false;
  for (const chunk of chunks) {
    const settings = decodeURIComponent(chunk).includes("settings");
    if (!settings && !includeLazyChunks) continue;
    const text = await compile(new URL(chunk, origin), timeoutMs);
    if (!settings) continue;
    for (const next of asyncChunkUrls(text)) chunks.add(next);
    if (chunk.startsWith(`/${SETTINGS_BODY_CHUNK}.bundle?`)) settingsBody = true;
  }
  if (!settingsBody) {
    throw new Error(`Metro warmup found no async chunk for ${SETTINGS_BODY_CHUNK}`);
  }
}
