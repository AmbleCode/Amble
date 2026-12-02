// Modified by Amble Contributors. See app/MODIFICATIONS.md.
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
  for (const source of scriptSources) {
    const scriptUrl = new URL(source, origin);
    if (scriptUrl.origin !== origin) continue;
    const response = await fetch(scriptUrl, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 3000);
      throw new Error(
        `Metro bundle warmup failed for ${scriptUrl.pathname}: HTTP ${response.status}\n${detail}`,
      );
    }
    await response.arrayBuffer();
  }
}
