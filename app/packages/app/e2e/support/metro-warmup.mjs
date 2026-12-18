// Modified by Amble Contributors. See app/MODIFICATIONS.md.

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
  return [...bundle.matchAll(/"((?:\/|\\\\)[^"]*?\.bundle\?[^"]*)"/g)].map((match) =>
    String(JSON.parse(`"${match[1]}"`)).replaceAll("\\", "/"),
  );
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

/** @param {number} port */
export async function warmMetro(port) {
  // Modified by Amble: allow bounded cold-start warmup on slower Windows development hosts.
  const timeoutMs = Number(process.env.E2E_METRO_WARMUP_TIMEOUT_MS ?? 120_000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 600_000) {
    throw new Error("E2E_METRO_WARMUP_TIMEOUT_MS must be between 1000 and 600000");
  }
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
  // entries added while it is being walked, and each only once.
  let settingsBody = false;
  for (const chunk of chunks) {
    if (!decodeURIComponent(chunk).includes("settings")) continue;
    const text = await compile(new URL(chunk, origin), timeoutMs);
    for (const next of asyncChunkUrls(text)) chunks.add(next);
    if (chunk.startsWith(`/${SETTINGS_BODY_CHUNK}.bundle?`)) settingsBody = true;
  }
  if (!settingsBody) {
    throw new Error(`Metro warmup found no async chunk for ${SETTINGS_BODY_CHUNK}`);
  }
}
