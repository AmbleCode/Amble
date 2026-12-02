import { parsePastedMcpConfig } from "@/features/mcp/mcp-servers/paste/index";
import { isAmbleMcpServerName } from "@getpaseo/protocol/tool-name-normalization";

/** Credential fields are excluded before the retained Tools parser sees any values. */
export function prepareMcpReference(
  text: string,
  namespace: string,
): { text: string; excluded: string[] } {
  if (
    !/^[a-z][a-z0-9-]{0,63}$/.test(namespace) ||
    new TextEncoder().encode(text).length > 512 * 1024
  )
    throw new Error("SETUP_IMPORT_INVALID");
  const servers = readServers(text);
  const sanitized: Record<string, unknown> = Object.create(null);
  const excluded: string[] = [];
  for (const [name, raw] of Object.entries(servers)) {
    sanitized[`${namespace}-${name}`] = sanitizeEntry(name, raw, excluded);
  }
  const reviewed = parsePastedMcpConfig(JSON.stringify({ mcpServers: sanitized }));
  if (
    !reviewed.ok ||
    !reviewed.items.length ||
    reviewed.items.some((item) => item.issue || !item.config)
  )
    throw new Error("SETUP_IMPORT_INVALID");
  // Keep the accepted paste shape (HTTP inferred from URL) so the handoff can be
  // parsed again by the unchanged Tools owner. Its runtime config is a different shape.
  return {
    text: JSON.stringify({ mcpServers: sanitized }, null, 2) + "\n",
    excluded,
  };
}

function readServers(text: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new Error("SETUP_IMPORT_INVALID");
  const root = parsed as Record<string, unknown>;
  const servers = root.mcpServers ?? root;
  if (
    !servers ||
    typeof servers !== "object" ||
    Array.isArray(servers) ||
    Object.keys(servers).length > 32
  )
    throw new Error("SETUP_IMPORT_INVALID");
  return servers as Record<string, unknown>;
}
function sanitizeEntry(name: string, raw: unknown, excluded: string[]): Record<string, unknown> {
  if (
    !/^[A-Za-z0-9_-]{1,64}$/.test(name) ||
    isAmbleMcpServerName(name) ||
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw)
  )
    throw new Error("SETUP_IMPORT_INVALID");
  const config = raw as Record<string, unknown>;
  if (
    Object.keys(config).some(
      (key) => !["type", "command", "args", "url", "env", "headers", "alwaysLoad"].includes(key),
    )
  )
    throw new Error("SETUP_IMPORT_EXECUTABLE_UNSUPPORTED");
  if (config.env !== undefined) excluded.push(`${name}: environment values`);
  if (config.headers !== undefined) excluded.push(`${name}: header values`);
  const { env: _env, headers: _headers, ...safe } = config;
  if (safe.command !== undefined && (typeof safe.command !== "string" || !safe.command.trim()))
    throw new Error("SETUP_IMPORT_INVALID");
  const serialized = JSON.stringify(safe);
  if (
    /-----BEGIN [\w ]*PRIVATE KEY-----|\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{16,})|(?:--?|\b)(?:token|api[_-]?key|secret|password|authorization)\b/i.test(
      serialized,
    )
  )
    throw new Error("SETUP_IMPORT_CREDENTIALS_DENIED");
  normalizeUrl(safe);
  return safe;
}
function normalizeUrl(safe: Record<string, unknown>): void {
  if (safe.url !== undefined) {
    if (typeof safe.url !== "string") throw new Error("SETUP_IMPORT_INVALID");
    const url = new URL(safe.url);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error("SETUP_IMPORT_CREDENTIALS_DENIED");
    // The retained paste parser infers HTTP from a URL without a declared type.
    if (safe.type === "http") delete safe.type;
  }
}
