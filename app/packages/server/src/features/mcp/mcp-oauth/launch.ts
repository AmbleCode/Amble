import type { McpServerRegistry } from "@getpaseo/protocol/mcp-registry";

export interface OauthHeaderSource {
  /** Headers keyed by server name. The URL is the saved entry's URL, rechecked before use. */
  authorizationHeaders(
    servers: readonly { name: string; url: string }[],
    lookaheadMs?: number,
  ): Promise<Record<string, string>>;
  /**
   * Delete records and pending flows whose saved entry was removed, made local or re-pointed.
   * Runs before headers are attached so an orphaned token never reaches a new launch copy.
   */
  reconcile?(servers: Readonly<Record<string, { type: string; url?: string }>>): Promise<boolean>;
}

const hasAuthorization = (headers: Record<string, string> | undefined) =>
  Object.keys(headers ?? {}).some((key) => key.toLowerCase() === "authorization");

/**
 * The launch copy of the host registry: connected remote servers gain a Bearer header.
 * A header the owner typed by hand wins. The result is never persisted or summarized, so the
 * token cannot reach the registry list, logs or settings.
 *
 * Each entry is requested with its saved URL. The token source refuses a record issued for a
 * different URL, so editing or recreating an entry cannot attach an older token to it.
 */
export async function withOauthHeaders(
  registry: McpServerRegistry,
  source: OauthHeaderSource,
  lookaheadMs?: number,
): Promise<McpServerRegistry> {
  // Remove credentials for entries that no longer name the same server before reading any.
  await source.reconcile?.(registry);
  const remote: { name: string; url: string }[] = [];
  for (const [name, server] of Object.entries(registry)) {
    if (server.type !== "http" && server.type !== "sse") continue;
    if (hasAuthorization(server.headers)) continue;
    remote.push({ name, url: server.url });
  }
  if (remote.length === 0) return registry;
  const headers = await source.authorizationHeaders(remote, lookaheadMs);
  const result: McpServerRegistry = { ...registry };
  for (const { name } of remote) {
    const authorization = headers[name];
    const server = registry[name];
    if (!authorization || !server || (server.type !== "http" && server.type !== "sse")) continue;
    result[name] = { ...server, headers: { ...server.headers, Authorization: authorization } };
  }
  return result;
}
