/**
 * The connection and browser routes of a Tracking read, composed from existing owners. Neither route
 * holds a credential or a second authentication path: the connection read is the Connections
 * service's own prepare and run (its approvals apply), and the browser read is the Bot's own
 * granted browser through `computer-actions` (its grant, policy, live-browser gate and journal apply).
 */
import type {
  SongComputerAction,
  SongComputerActionResult,
} from "@getpaseo/protocol/song-computer";
import type {
  SongConnectionsRequest,
  SongConnectionsResult,
  SongConnectionTarget,
} from "@getpaseo/protocol/song-connections";
import type { BotsRunInitiator } from "../run-audit/index.js";
import type { RouteAttempt } from "./access.js";

/** Browser snapshots carry per-snapshot references and focus markers; they are not page content. */
export function normalizeSnapshot(snapshot: string): string {
  return snapshot
    .replace(
      /\s*\[(?:ref|cursor|active|focused|level|checked|expanded|selected)(?:=[^\]]*)?\]/g,
      "",
    )
    .replace(/^\s*-\s+/gm, "")
    .replace(/[ \t]+$/gm, "");
}

export interface BrowserRoutePorts<Resolved> {
  /** The Bot's own computer resolution; null when the Bot is not enrolled or unavailable. */
  resolve(agentId: string): Promise<Resolved | null>;
  action(
    resolved: Resolved,
    action: SongComputerAction,
    signal: AbortSignal,
  ): Promise<SongComputerActionResult>;
}

/** Codes that are a wait on someone else, so they do not count against the Tracking. */
const NOT_ITS_FAULT = new Set([
  "SONG_COMPUTER_BUSY",
  "SONG_COMPUTER_APPROVAL_REQUIRED",
  "SONG_COMPUTER_POLICY_DENIED",
  "SONG_COMPUTER_EGRESS_BLOCKED",
]);

function codeOf(error: unknown): string {
  const text = error instanceof Error ? error.message : "";
  const match = /\bSONG_[A-Z_]{4,}\b/.exec(text);
  return match?.[0] ?? "SONG_COMPUTER_UNAVAILABLE";
}

/** View only: navigate, then read. No click, type, key or scroll is ever sent from here. */
export function createBrowserRoute<Resolved>(ports: BrowserRoutePorts<Resolved>) {
  return async (agentId: string, url: string, signal: AbortSignal): Promise<RouteAttempt> => {
    const resolved = await ports.resolve(agentId).catch(() => null);
    if (!resolved) return { kind: "none" };
    try {
      await ports.action(resolved, { action: "navigate", url }, signal);
      const read = await ports.action(resolved, { action: "read" }, signal);
      if (read.result.command !== "snapshot")
        return { kind: "error", code: "SONG_COMPUTER_UNAVAILABLE", counts: true };
      const text = normalizeSnapshot(read.result.snapshot);
      if (!text.trim()) return { kind: "error", code: "SONG_RESEARCH_EMPTY_SOURCE", counts: true };
      return { kind: "text", page: { url: read.result.url, text } };
    } catch (error) {
      const code = codeOf(error);
      // No grant for this Bot's browser: this route has no access, so the next step is Needs sign-in.
      if (code === "SONG_COMPUTER_DENIED") return { kind: "none" };
      return { kind: "error", code, counts: !NOT_ITS_FAULT.has(code) };
    }
  };
}

export interface ConnectionRoutePorts {
  execute(request: SongConnectionsRequest, signal: AbortSignal): Promise<SongConnectionsResult>;
  /** The Bot's connection target (agent, Dot, workspace), or null when it has none. */
  target(agentId: string): Promise<SongConnectionTarget | null>;
}

interface ConnectionServer {
  name: string;
  enabled: boolean;
  supported: boolean;
  resourceCount?: number | null;
}

/** One connection's own prepare and run for the page. Null means this connection does not cover it. */
async function readThroughServer(
  ports: ConnectionRoutePorts,
  target: SongConnectionTarget,
  server: ConnectionServer,
  url: string,
  signal: AbortSignal,
): Promise<RouteAttempt | null> {
  if (!server.enabled || !server.supported || !(server.resourceCount && server.resourceCount > 0))
    return null;
  const read = await ports.execute(
    { action: "read_catalog", target, serverName: server.name },
    signal,
  );
  if (read.type !== "catalog") return null;
  const catalog = read.catalog;
  if (!catalog.enabled || !catalog.resources?.some((r) => r.enabled && r.uri === url)) return null;
  const prepared = await ports.execute(
    {
      action: "prepare_resource",
      target,
      serverName: server.name,
      uri: url,
      expectedCatalogRevision: catalog.revision,
      expectedConfigRevision: catalog.configRevision,
    },
    signal,
  );
  if (prepared.type !== "action") return null;
  if (prepared.action.status === "pending")
    return { kind: "error", code: "TRACKING_CONNECTION_APPROVAL_REQUIRED", counts: false };
  if (prepared.action.status !== "ready") return null;
  const ran = await ports.execute(
    {
      action: "run_action",
      target,
      actionId: prepared.action.id,
      expectedDigest: prepared.action.digest,
    },
    signal,
  );
  const result = ran.type === "action" && ran.action.status === "result" ? ran.action.result : null;
  if (!result || result.isError || !result.text.trim())
    return { kind: "error", code: "SONG_CONNECTIONS_UNAVAILABLE", counts: true };
  return { kind: "text", page: { url, text: result.text } };
}

/**
 * An existing connection covers a page when the Owner has enabled that exact page address as a resource
 * on an enabled connection of this Bot. The read is the connection's own prepare and run; a read that
 * needs the Owner's approval is not run and not decided here, it waits for the Owner where they review
 * connection actions.
 */
export function createConnectionRoute(ports: ConnectionRoutePorts) {
  return async (agentId: string, url: string, signal: AbortSignal): Promise<RouteAttempt> => {
    const target = await ports.target(agentId).catch(() => null);
    if (!target) return { kind: "none" };
    try {
      const snapshot = await ports.execute({ action: "snapshot", target }, signal);
      if (snapshot.type !== "snapshot") return { kind: "none" };
      for (const server of snapshot.snapshot.servers) {
        const attempt = await readThroughServer(ports, target, server, url, signal);
        if (attempt) return attempt;
      }
      return { kind: "none" };
    } catch (error) {
      const code = codeOf(error).replace(/^SONG_COMPUTER_/, "SONG_CONNECTIONS_");
      return { kind: "error", code, counts: true };
    }
  };
}

/**
 * The Owner's "Sign in" for a Tracking. The Bot's own browser is taken to the page (view only), then the
 * existing live-browser help request is raised so the Owner signs in themselves in that browser. Nothing
 * waits for the answer and no credential passes through here. A Bot with no browser grant has nothing to
 * hand over, which is reported as unavailable.
 */
export function createSignInHandoff<Resolved>(
  ports: BrowserRoutePorts<Resolved> & {
    requestHelp(botId: string, initiator: BotsRunInitiator, reason: string): Promise<void>;
  },
) {
  return async (
    botId: string,
    url: string,
    initiator: BotsRunInitiator,
    reason: string,
  ): Promise<"requested" | "unavailable"> => {
    const resolved = await ports.resolve(botId).catch(() => null);
    if (!resolved) return "unavailable";
    try {
      await ports.action(resolved, { action: "navigate", url }, AbortSignal.timeout(30_000));
    } catch (error) {
      if (codeOf(error) === "SONG_COMPUTER_DENIED") return "unavailable";
    }
    await ports.requestHelp(botId, initiator, reason);
    return "requested";
  };
}
