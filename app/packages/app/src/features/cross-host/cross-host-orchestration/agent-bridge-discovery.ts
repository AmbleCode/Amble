import type {
  CrossHostAgentDiscoveryHost,
  CrossHostAgentDiscoveryRequest,
  CrossHostAgentResult,
} from "@getpaseo/protocol/cross-host-agent-bridge";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { stripSecretsFromText } from "../../diagnostics/error-history";
import {
  crossHostFailure,
  type ClientLookup,
  type ExecutionGuards,
  type HostIdentity,
} from "./agent-bridge-execution";
import { fitBots, readHostBots } from "./agent-bridge-bots";

const MAX_HOSTS = 4;
// Leave room for filters/envelopes under the existing 16 KiB CLI response bound.
const CATALOG_CHARACTER_BUDGET = 12_000;
// A Bot list is read by an agent rather than the CLI, and a cut one hides whom to hand work to.
const BOT_CATALOG_CHARACTER_BUDGET = 32_000;
const DISCOVERY_TIMEOUT_MS = 40_000;
const compact = (text: string) => stripSecretsFromText(text).slice(0, 200);

class DiscoveryFailure extends Error {
  constructor(
    readonly status: "unavailable" | "denied",
    readonly code: string,
  ) {
    super(code);
  }
}

/** Each read stays bound to the connection and authority that admitted it. */
class HostDiscovery {
  private readonly client: DaemonClient | null;
  private readonly identity: HostIdentity | null;
  private readonly empty: CrossHostAgentDiscoveryHost;
  constructor(
    private readonly request: CrossHostAgentDiscoveryRequest,
    host: { serverId: string; label: string },
    private readonly getClient: ClientLookup,
    private readonly guards: ExecutionGuards,
    private readonly characterBudget: number,
  ) {
    this.client = getClient(host.serverId);
    this.identity = guards.getIdentity(host.serverId);
    this.empty = {
      serverId: host.serverId,
      label: compact(host.label),
      status: "unavailable",
      workspaces: [],
      agents: [],
      workspaceCursor: null,
      agentCursor: null,
    };
  }
  private assertCurrent(): void {
    const { serverId } = this.empty;
    // Discovery never opens a connection, so a saved computer with no live client is
    // offline right now. Reporting that as a changed target sends callers looking for a
    // version or identity conflict instead of telling them to connect that computer.
    if (!this.client || !this.identity)
      throw new DiscoveryFailure("unavailable", "CROSS_HOST_TARGET_DISCONNECTED");
    const current = this.guards.getIdentity(serverId);
    if (
      !current ||
      this.getClient(serverId) !== this.client ||
      current.clientGeneration !== this.identity.clientGeneration ||
      current.activeConnectionId !== this.identity.activeConnectionId ||
      this.client.getLastServerInfoMessage()?.serverId !== serverId
    )
      throw new DiscoveryFailure("unavailable", "CROSS_HOST_TARGET_CHANGED");
    if (this.client.getConnectionState().status !== "connected")
      throw new DiscoveryFailure("unavailable", "CROSS_HOST_TARGET_DISCONNECTED");
  }
  private async authorize(): Promise<void> {
    const role = await this.guards.authorizeRequest?.(this.request.requestId);
    // The Developer level is retired (2026-11-16): a peer that is not an Owner is a Viewer and
    // never reaches the agent bridge. A stale "developer" role is denied, never widened.
    if (role !== "owner") throw new DiscoveryFailure("denied", "CROSS_HOST_GRANT_REVOKED");
    this.assertCurrent();
    const permissions = this.client!.getLastServerInfoMessage()?.permissions;
    // Discovery is agent/development access, never an app-only viewer catalog.
    if (!permissions?.includes("workspace.read") || !permissions.includes("workspace.write"))
      throw new DiscoveryFailure("denied", "CROSS_HOST_TARGET_DENIED");
  }
  private failed(error: unknown): CrossHostAgentDiscoveryHost {
    if (error instanceof DiscoveryFailure)
      return { ...this.empty, status: error.status, code: error.code };
    const denial =
      error instanceof Error && /denied|access|permission|not authorized/i.test(error.message);
    return {
      ...this.empty,
      status: denial ? "denied" : "unavailable",
      code: denial ? "CROSS_HOST_TARGET_DENIED" : "CROSS_HOST_TARGET_ERROR",
    };
  }
  async run(): Promise<CrossHostAgentDiscoveryHost> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        this.request.bots ? this.readBots() : this.read(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new DiscoveryFailure("unavailable", "CROSS_HOST_DISCOVERY_TIMEOUT")),
            DISCOVERY_TIMEOUT_MS,
          );
        }),
      ]);
    } catch (error) {
      return this.failed(error);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  private async readBots(): Promise<CrossHostAgentDiscoveryHost> {
    await this.authorize();
    const { bots, complete } = await readHostBots({
      client: this.client!,
      serverId: this.empty.serverId,
      check: () => this.authorize(),
      compact,
    });
    return fitBots(
      {
        ...this.empty,
        status: "ok",
        bots,
        ...(complete ? {} : { code: "CROSS_HOST_DISCOVERY_PARTIAL" }),
      },
      this.characterBudget,
    );
  }
  private async read(pageLimit?: number): Promise<CrossHostAgentDiscoveryHost> {
    await this.authorize();
    const limit = pageLimit ?? this.request.limit ?? 50;
    const projects = await this.client!.listProjects();
    await this.authorize();
    const byProjectKey = new Map(
      projects.projects.flatMap((project) =>
        project.projectKey ? [[project.projectKey, project.projectId] as const] : [],
      ),
    );
    const project = this.request.projectId
      ? projects.projects.find((item) => item.projectId === this.request.projectId)
      : undefined;
    const workspaces = await this.client!.fetchWorkspaces({
      ...(this.request.projectId ? { filter: { projectId: this.request.projectId } } : {}),
      ...(this.request.includeBackground ? { includeBackground: true } : {}),
      page: {
        limit,
        ...(this.request.workspaceCursor ? { cursor: this.request.workspaceCursor } : {}),
      },
    });
    await this.authorize();
    const visibleWorkspaces = workspaces.entries.filter(
      (workspace) =>
        !workspace.internal &&
        !workspace.archivingAt &&
        (!this.request.projectId || workspace.projectId === this.request.projectId) &&
        (!this.request.workspaceId || workspace.id === this.request.workspaceId),
    );
    const byId = new Map(visibleWorkspaces.map((workspace) => [workspace.id, workspace]));
    const agents = await this.client!.fetchAgents({
      filter: {
        includeArchived: false,
        ...(project?.projectKey ? { projectKeys: [project.projectKey] } : {}),
        ...(this.request.includeBackground ? { includeBackground: true } : {}),
      },
      sort: [
        { key: "status_priority", direction: "asc" },
        { key: "updated_at", direction: "desc" },
      ],
      page: { limit, ...(this.request.agentCursor ? { cursor: this.request.agentCursor } : {}) },
    });
    await this.authorize();
    const result: CrossHostAgentDiscoveryHost = {
      ...this.empty,
      status: "ok",
      // Project-less workspaces (plain chats) have no project to address them by here.
      workspaces: visibleWorkspaces.slice(0, limit).flatMap((workspace) =>
        workspace.projectId
          ? [
              {
                projectId: workspace.projectId,
                projectName: compact(workspace.projectDisplayName ?? ""),
                workspaceId: workspace.id,
                name: compact(workspace.name),
              },
            ]
          : [],
      ),
      agents: agents.entries
        .flatMap(({ agent, project: placement }) => {
          if (!agent.workspaceId || agent.internal || agent.archivedAt) return [];
          const workspace = byId.get(agent.workspaceId);
          const projectId =
            workspace?.projectId ??
            (placement ? byProjectKey.get(placement.projectKey) : undefined);
          if (this.request.projectId && projectId !== this.request.projectId) return [];
          if (this.request.workspaceId && agent.workspaceId !== this.request.workspaceId) return [];
          return [
            {
              ...(projectId ? { projectId } : {}),
              workspaceId: agent.workspaceId,
              agentId: agent.id,
              title: agent.title === null ? null : compact(agent.title),
              provider: agent.provider,
              model: agent.model,
              status: agent.status,
              updatedAt: agent.updatedAt,
              pendingPermissionCount: agent.pendingPermissions.length,
            },
          ];
        })
        .slice(0, limit),
      workspaceCursor: workspaces.pageInfo.hasMore ? workspaces.pageInfo.nextCursor : null,
      agentCursor: agents.pageInfo.hasMore ? agents.pageInfo.nextCursor : null,
      ...(agents.entries.some(
        ({ agent, project: placement }) =>
          !agent.internal &&
          !agent.archivedAt &&
          agent.workspaceId &&
          !byId.has(agent.workspaceId) &&
          !(placement && byProjectKey.has(placement.projectKey)),
      )
        ? { code: "CROSS_HOST_DISCOVERY_PARTIAL" }
        : {}),
    };
    if (JSON.stringify(result).length > this.characterBudget) {
      // Ask the owning directory for a smaller page so its cursor still names
      // the first omitted row. Local array slicing would silently skip work.
      if (limit > 1) return this.read(Math.max(1, Math.floor(limit / 2)));
      throw new DiscoveryFailure("unavailable", "CROSS_HOST_DISCOVERY_RESULT_TOO_LARGE");
    }
    return result;
  }
  async deliver(result: CrossHostAgentDiscoveryHost): Promise<CrossHostAgentDiscoveryHost> {
    try {
      await this.authorize();
      return result;
    } catch (error) {
      return this.failed(error);
    }
  }
}

/** No connection establishment, provider execution or write occurs during discovery. */
export async function executeCrossHostAgentDiscovery(
  request: CrossHostAgentDiscoveryRequest,
  getClient: ClientLookup,
  guards: ExecutionGuards,
): Promise<CrossHostAgentResult> {
  const role = await guards.authorizeRequest?.(request.requestId);
  if (role !== "owner" && role !== "developer")
    return crossHostFailure(request, "denied", "CROSS_HOST_GRANT_REVOKED");
  const available = guards.listHosts?.();
  if (!available)
    return crossHostFailure(request, "unavailable", "CROSS_HOST_DISCOVERY_UNAVAILABLE");
  const hosts = request.serverId
    ? available.filter((host) => host.serverId === request.serverId)
    : available;
  if (request.serverId && !hosts.length)
    return crossHostFailure(request, "not_found", "CROSS_HOST_TARGET_NOT_FOUND");
  const offset = request.hostOffset ?? 0;
  const selected = hosts.slice(offset, offset + MAX_HOSTS);
  const budget = Math.floor(
    (request.bots ? BOT_CATALOG_CHARACTER_BUDGET : CATALOG_CHARACTER_BUDGET) /
      Math.max(1, selected.length),
  );
  const readers = selected.map(
    (host) => new HostDiscovery(request, host, getClient, guards, budget),
  );
  const results = await Promise.all(readers.map((reader) => reader.run()));
  const delivered = await Promise.all(
    readers.map((reader, index) => reader.deliver(results[index]!)),
  );
  const currentRole = await guards.authorizeRequest?.(request.requestId);
  if (currentRole !== role) return crossHostFailure(request, "denied", "CROSS_HOST_GRANT_REVOKED");
  return {
    requestId: request.requestId,
    operation: "discover",
    status: "ok",
    ...(request.serverId ? { serverId: request.serverId } : {}),
    ...(request.projectId ? { projectId: request.projectId } : {}),
    ...(request.workspaceId ? { workspaceId: request.workspaceId } : {}),
    hosts: delivered,
    hasMoreHosts: hosts.length > offset + MAX_HOSTS,
    ...(hosts.length > offset + MAX_HOSTS ? { nextHostOffset: offset + MAX_HOSTS } : {}),
  };
}
