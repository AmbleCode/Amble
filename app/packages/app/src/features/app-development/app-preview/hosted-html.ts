const MAX_HTML_BYTES = 2 * 1024 * 1024;

export interface HostedHtmlPolicy {
  nonce?: string;
  csp: string[];
}

function directives(policy: string): Map<string, string[]> {
  const result = new Map<string, string[]>();
  for (const raw of policy.split(";")) {
    const [name, ...values] = raw.trim().split(/\s+/);
    if (name && !result.has(name.toLowerCase())) result.set(name.toLowerCase(), values);
  }
  return result;
}

function scriptSource(policy: string): string[] | undefined {
  const parsed = directives(policy);
  return parsed.get("script-src-elem") ?? parsed.get("script-src") ?? parsed.get("default-src");
}

function allowsRuntime(sources: string[] | undefined, nonce?: string): boolean {
  if (!sources) return true;
  if (sources.includes("'none'")) return false;
  if (sources.includes("'self'") && !sources.includes("'strict-dynamic'")) return true;
  return !!nonce && sources.includes(`'nonce-${nonce}'`);
}

/** Reject policies whose first-script adapter cannot execute under the app's own CSP. */
export function hostedHtmlPolicy(
  headers: readonly (readonly [string, string])[],
  html: string,
): HostedHtmlPolicy {
  if (headers.some(([name]) => name.toLowerCase() === "x-frame-options"))
    throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
  const policies = headers
    .filter(([name]) => name.toLowerCase() === "content-security-policy")
    .map(([, value]) => value);
  const firstScript = /<script\b/i.exec(html)?.index ?? html.length;
  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
    const value = tag[0];
    if (!/http-equiv\s*=\s*["']?content-security-policy\b/i.test(value)) continue;
    if (tag.index >= firstScript) throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
    const content = /\bcontent\s*=\s*(["'])([\s\S]*?)\1/i.exec(value)?.[2];
    if (!content) throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
    policies.push(content.replaceAll("&quot;", '"').replaceAll("&#39;", "'"));
  }
  if (policies.some((value) => /(?:^|;)\s*sandbox(?:\s|;|$)/i.test(value)))
    throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
  for (const policy of policies) {
    const ancestors = directives(policy).get("frame-ancestors");
    if (ancestors && !allowsAppEmbedding(ancestors)) throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
  }
  const nonces = policies.flatMap((value) =>
    (scriptSource(value) ?? [])
      .map((source) => /^'nonce-([A-Za-z0-9+/_=-]+)'$/.exec(source)?.[1])
      .filter((nonceValue): nonceValue is string => !!nonceValue),
  );
  const nonce = nonces.find((candidateNonce) =>
    policies.every((policy) => allowsRuntime(scriptSource(policy), candidateNonce)),
  );
  if (!policies.every((policy) => allowsRuntime(scriptSource(policy), nonce)))
    throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
  return { ...(nonce ? { nonce } : {}), csp: policies };
}

/** The only hosts whose embedding policy this app can satisfy. */
const APP_FRAME_ANCESTOR_ORIGINS: ReadonlySet<string> = new Set([
  "https://app.amblecode.com",
  "https://app.lyrestudio.net",
]);
/**
 * A policy may be embedded when it names `'self'` (or any host) and one of this app's origins
 * (or any host). Origins are compared as whole entries, so a look-alike host is not enough.
 */
function allowsAppEmbedding(sources: readonly string[]): boolean {
  if (sources.includes("*")) return true;
  return (
    sources.includes("'self'") && sources.some((source) => APP_FRAME_ANCESTOR_ORIGINS.has(source))
  );
}

function escapeJson(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c").replaceAll("&", "\\u0026");
}

/** Full-document rewrite is bounded; API and asset responses remain streamed. */
export function injectHostedRuntime(
  bytes: Uint8Array,
  headers: readonly (readonly [string, string])[],
  visibleCookies: unknown,
): Uint8Array {
  if (bytes.byteLength > MAX_HTML_BYTES) throw new Error("PREVIEW_BUFFER_LIMIT");
  const html = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const head = /<head(?:\s[^>]*)?>/i.exec(html);
  if (!head) throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
  const policy = hostedHtmlPolicy(headers, html);
  const nonce = policy.nonce ? ` nonce="${policy.nonce}"` : "";
  const config = `<script id="__amble_preview_config" type="application/json">${escapeJson({
    visibleCookies,
    csp: policy.csp,
  })}</script>`;
  const scripts = `<script${nonce} src="/__amble/preview-runtime.js"></script><script${nonce} src="/__amble/preview-runtime-ws.js"></script>`;
  const insertAt = head.index + head[0].length;
  const firstScript = /<script\b/i.exec(html.slice(insertAt))?.index;
  const limit = firstScript === undefined ? html.length : insertAt + firstScript;
  const precedingMeta = [...html.slice(insertAt, limit).matchAll(/<meta\b[^>]*>/gi)].filter(
    (match) => /http-equiv\s*=\s*["']?content-security-policy\b/i.test(match[0]),
  );
  const lastMeta = precedingMeta.at(-1);
  const position = lastMeta ? insertAt + lastMeta.index! + lastMeta[0].length : insertAt;
  return new TextEncoder().encode(
    html.slice(0, position) + config + scripts + html.slice(position),
  );
}
