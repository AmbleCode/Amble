import type { McpServerConfig } from "@getpaseo/protocol/agent-types";

// Owned by existing sessions; weak identity prevents retained history from looking live.
interface NativeMcpLineage {
  provider: string;
  nativeMcpAdapter: "codex";
}
const launches = new WeakMap<
  object,
  { servers: Record<string, McpServerConfig>; lineage?: NativeMcpLineage }
>();
export function observeToolConnectionLaunch(
  session: object,
  servers: Record<string, McpServerConfig> | undefined,
  lineage?: NativeMcpLineage,
) {
  launches.set(session, {
    servers: structuredClone(servers ?? {}),
    lineage: lineage ? { ...lineage } : undefined,
  });
}
export function readToolConnectionLaunch(
  session: object,
  name: string,
  currentLineage?: NativeMcpLineage,
) {
  const captured = launches.get(session);
  const servers = captured?.servers;
  return {
    known: servers !== undefined,
    config: servers && Object.hasOwn(servers, name) ? structuredClone(servers[name]) : undefined,
    // Both identities come from host registry/session admission, never provider output.
    ...(currentLineage &&
    captured?.lineage?.provider === currentLineage.provider &&
    captured.lineage.nativeMcpAdapter === currentLineage.nativeMcpAdapter
      ? { nativeMcpAdapter: currentLineage.nativeMcpAdapter }
      : {}),
  };
}
