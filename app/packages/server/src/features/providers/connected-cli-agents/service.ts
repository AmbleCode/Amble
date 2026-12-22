import {
  CONNECTED_CLI_TERMINAL_ORIGIN_EMIT,
  CONNECTED_CLI_TERMINAL_ORIGINS,
} from "@getpaseo/protocol/lyre-wire-names";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { join, win32, posix } from "node:path";
import { z } from "zod";
import {
  ConnectedCliAgentSchema,
  CliToolCommandSchema,
  type ConnectedCliAgent,
} from "@getpaseo/protocol/connected-cli-agents";
import {
  DEFAULT_TERMINAL_PROFILES,
  resolveTerminalProfileLaunch,
} from "@getpaseo/protocol/terminal-profiles";
import type { TerminalProfile } from "@getpaseo/protocol/messages";
import { ProviderOverrideSchema } from "@getpaseo/protocol/provider-config";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { AgentStorage } from "../../../server/agent/agent-storage.js";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import type { TerminalManager } from "../../../terminal/terminal-manager.js";
import { createRealpathAwarePathMatcher } from "../../../utils/path.js";
import { writeJsonFileAtomic } from "../../../server/atomic-file.js";
import { findExecutable } from "../../../executable-resolution/executable-resolution.js";
import type { HostProviderInstallation } from "../provider-install/index.js";
import { findCliTools, KNOWN_CLI_TOOLS, locateCliTool } from "./find-tools.js";

const RecordSchema = z.object({
  id: z.string().uuid(),
  origin: z.enum(["discovered-session", ...CONNECTED_CLI_TERMINAL_ORIGINS, "existing-terminal"]),
  provider: z.string().min(1).max(80),
  providerHandleId: z.string().nullable(),
  terminalId: z.string().nullable(),
  launchRequestId: z.string().optional(),
  workspaceId: z.string(),
  projectId: z.string(),
  taskSummary: z.string().min(1).max(240),
  connectedAt: z.string().datetime(),
});
type Record = z.infer<typeof RecordSchema>;
const RecordsSchema = z.array(RecordSchema).max(1000);
const RECENT_MS = 24 * 60 * 60 * 1000;
const SUPPORTED_PROVIDERS = new Set(["claude", "codex", "opencode", "pi"]);

export class ConnectedCliAgentError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface ConnectedCliAgentServiceOptions {
  paseoHome: string;
  workspaceRegistry: Pick<WorkspaceRegistry, "get">;
  projectRegistry: Pick<ProjectRegistry, "get">;
  agentManager: Pick<AgentManager, "listImportableSessions">;
  agentStorage: Pick<AgentStorage, "listByProviderSession">;
  terminalManager: Pick<
    TerminalManager,
    "getTerminal" | "getTerminals" | "createTerminal" | "killTerminalAndWait"
  >;
  daemonConfigStore: Pick<DaemonConfigStore, "get">;
  now?: () => Date;
  write?: typeof writeJsonFileAtomic;
  resolveExecutable?: typeof findExecutable;
  locateCliTool?: typeof locateCliTool;
  providerInstallation?: HostProviderInstallation;
}

/** Explicit work-context links. No transcript, terminal output or credentials are stored. */
export class ConnectedCliAgentService {
  private readonly filePath: string;
  private records: Record[] | null = null;
  private loading: Promise<Record[]> | null = null;
  private mutation: Promise<void> = Promise.resolve();

  constructor(private readonly options: ConnectedCliAgentServiceOptions) {
    this.filePath = join(options.paseoHome, "connected-cli-agents.json");
  }

  get providerInstallation(): HostProviderInstallation | undefined {
    return this.options.providerInstallation;
  }

  async findTools(command?: string) {
    const config = this.options.daemonConfigStore.get();
    const profiles = config.terminalProfiles ?? DEFAULT_TERMINAL_PROFILES;
    const candidates = command
      ? [
          {
            name: command.split(/[\\/]/u).pop()!.slice(0, 80),
            command: CliToolCommandSchema.parse(command),
          },
        ]
      : [
          ...KNOWN_CLI_TOOLS,
          ...profiles.map((profile) => ({
            name: profile.name.slice(0, 80),
            command: profile.command,
          })),
        ];
    const unique = new Map<string, { name: string; command: string }>();
    for (const tool of candidates) {
      if (!CliToolCommandSchema.safeParse(tool.command).success || unique.has(tool.command))
        continue;
      unique.set(tool.command, tool);
      if (unique.size === 100) break;
    }
    const locate = this.options.locateCliTool ?? locateCliTool;
    return findCliTools([...unique.values()], async (input) => {
      // Bare native profiles use the same host-owned override as start().
      const provider = SUPPORTED_PROVIDERS.has(input) ? input : null;
      const override = provider ? config.providers[provider] : null;
      const parsed = ProviderOverrideSchema.safeParse(override);
      const managed = parsed.success ? parsed.data.command?.[0] : null;
      return locate(managed || input);
    });
  }

  private now(): Date {
    return this.options.now?.() ?? new Date();
  }

  private summary(value: string): string {
    const summary = value.trim();
    if (!summary)
      throw new ConnectedCliAgentError(
        "CLI_AGENT_SUMMARY_REQUIRED",
        "Describe the work before connecting an agent.",
      );
    return summary;
  }

  private async load(): Promise<Record[]> {
    if (this.records) return this.records;
    this.loading ??= (async () => {
      try {
        this.records = RecordsSchema.parse(JSON.parse(await fs.readFile(this.filePath, "utf8")));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        this.records = [];
      }
      return this.records;
    })();
    try {
      return await this.loading;
    } catch (error) {
      this.loading = null;
      throw error;
    }
  }

  private async project(projectId: string | null | undefined) {
    return projectId ? this.options.projectRegistry.get(projectId) : null;
  }

  private async workspace(workspaceId: string) {
    const workspace = await this.options.workspaceRegistry.get(workspaceId);
    // Connections are recorded against a project, so a workspace without one is not offered.
    const projectId = workspace?.projectId;
    const project = await this.project(projectId);
    if (!workspace || workspace.archivedAt || !projectId || !project || project.archivedAt) {
      throw new ConnectedCliAgentError(
        "CLI_AGENT_WORKSPACE_UNAVAILABLE",
        "Choose an active workspace.",
      );
    }
    return { ...workspace, projectId };
  }

  private async change<T>(action: () => Promise<T>): Promise<T> {
    const result = this.mutation.then(action);
    this.mutation = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async save(next: Record[]): Promise<void> {
    await (this.options.write ?? writeJsonFileAtomic)(this.filePath, next);
    this.records = next;
  }

  private async providerSessions(workspaceId: string) {
    const workspace = await this.workspace(workspaceId);
    const listing = await this.options.agentManager.listImportableSessions({
      limit: 500,
      scanLimit: 500,
      cwd: workspace.cwd,
      providerFilter: new Set(SUPPORTED_PROVIDERS),
    });
    const matches = createRealpathAwarePathMatcher(workspace.cwd);
    return {
      workspace,
      sessions: listing.sessions.filter(
        (item) => matches(item.cwd) && SUPPORTED_PROVIDERS.has(item.provider),
      ),
      providerErrors: listing.providerErrors,
    };
  }

  async discover(workspaceId: string) {
    const workspace = await this.workspace(workspaceId);
    let sessions: Awaited<ReturnType<typeof this.providerSessions>>["sessions"] = [];
    let providerErrors: Array<{ provider: string; message: string }> = [];
    try {
      ({ sessions, providerErrors } = await this.providerSessions(workspaceId));
    } catch {
      providerErrors = [
        { provider: "AI providers", message: "Session discovery unavailable for this provider." },
      ];
    }
    const records = await this.load();
    const matches = createRealpathAwarePathMatcher(workspace.cwd);
    const terminals = (
      await this.options.terminalManager.getTerminals(workspace.cwd, { workspaceId })
    )
      .filter(
        (terminal) =>
          terminal.workspaceId === workspaceId && matches(terminal.cwd) && !terminal.getExitInfo(),
      )
      .slice(0, 200)
      .map((terminal) => ({
        id: terminal.id,
        name: terminal.name.slice(0, 200),
        connected: records.some((record) => record.terminalId === terminal.id),
      }));
    const eligible = (
      await Promise.all(
        sessions.slice(0, 200).map(async (item) => ({
          item,
          imported: (
            await this.options.agentStorage.listByProviderSession(
              item.provider,
              item.providerHandleId,
            )
          ).some((record) => !record.archivedAt),
        })),
      )
    ).filter((item) => !item.imported);
    return {
      sessions: eligible.map(({ item }) => ({
        provider: item.provider as "claude" | "codex" | "opencode" | "pi",
        providerHandleId: item.providerHandleId,
        title: item.title,
        lastActivityAt: item.lastActivityAt.toISOString(),
        connected: records.some(
          (record) =>
            record.origin === "discovered-session" &&
            record.provider === item.provider &&
            record.providerHandleId === item.providerHandleId,
        ),
      })),
      terminals,
      providerErrors: providerErrors.map((item) => ({
        provider: item.provider,
        message: "Session discovery unavailable for this provider.",
      })),
    };
  }

  async attachTerminal(input: {
    workspaceId: string;
    terminalId: string;
    taskSummary: string;
  }): Promise<ConnectedCliAgent[]> {
    return this.change(async () => {
      const taskSummary = this.summary(input.taskSummary);
      const workspace = await this.workspace(input.workspaceId);
      const terminal = this.options.terminalManager.getTerminal(input.terminalId);
      const matches = createRealpathAwarePathMatcher(workspace.cwd);
      if (
        !terminal ||
        terminal.workspaceId !== workspace.workspaceId ||
        !matches(terminal.cwd) ||
        terminal.getExitInfo()
      )
        throw new ConnectedCliAgentError(
          "CLI_AGENT_TERMINAL_MISSING",
          "This terminal is no longer open in the selected workspace. Refresh the list.",
        );
      const records = await this.load();
      if (records.some((record) => record.terminalId === terminal.id))
        throw new ConnectedCliAgentError(
          "CLI_AGENT_ALREADY_CONNECTED",
          "This terminal is already connected.",
        );
      await this.save([
        ...records,
        {
          id: randomUUID(),
          origin: "existing-terminal",
          provider: terminal.name.trim().slice(0, 80) || "Terminal",
          providerHandleId: null,
          terminalId: terminal.id,
          workspaceId: workspace.workspaceId,
          projectId: workspace.projectId,
          taskSummary,
          connectedAt: this.now().toISOString(),
        },
      ]);
      return this.list();
    });
  }

  async connect(input: {
    workspaceId: string;
    provider: Record["provider"];
    providerHandleId: string;
    taskSummary: string;
  }): Promise<ConnectedCliAgent[]> {
    return this.change(async () => {
      const taskSummary = this.summary(input.taskSummary);
      const { workspace, sessions } = await this.providerSessions(input.workspaceId);
      const session = sessions.find(
        (item) =>
          item.provider === input.provider && item.providerHandleId === input.providerHandleId,
      );
      if (!session)
        throw new ConnectedCliAgentError(
          "CLI_AGENT_SESSION_MISSING",
          "This session is no longer available in the selected workspace. Refresh the list.",
        );
      const records = await this.load();
      if (
        records.some(
          (item) =>
            item.provider === input.provider && item.providerHandleId === input.providerHandleId,
        )
      ) {
        throw new ConnectedCliAgentError(
          "CLI_AGENT_ALREADY_CONNECTED",
          "This session is already connected.",
        );
      }
      const imported = await this.options.agentStorage.listByProviderSession(
        input.provider,
        input.providerHandleId,
      );
      if (imported.some((item) => !item.archivedAt)) {
        throw new ConnectedCliAgentError(
          "CLI_AGENT_ALREADY_MANAGED",
          "This session is already an Amble agent.",
        );
      }
      await this.save([
        ...records,
        {
          id: randomUUID(),
          origin: "discovered-session",
          provider: input.provider,
          providerHandleId: input.providerHandleId,
          terminalId: null,
          workspaceId: workspace.workspaceId,
          projectId: workspace.projectId,
          taskSummary,
          connectedAt: this.now().toISOString(),
        },
      ]);
      return this.list();
    });
  }

  async start(input: {
    workspaceId: string;
    profileId: string;
    taskSummary: string;
    requestId?: string;
  }): Promise<ConnectedCliAgent[]> {
    return this.change(async () => {
      const taskSummary = this.summary(input.taskSummary);
      const workspace = await this.workspace(input.workspaceId);
      const profiles =
        this.options.daemonConfigStore.get().terminalProfiles ?? DEFAULT_TERMINAL_PROFILES;
      const profile = profiles.find((item: TerminalProfile) => item.id === input.profileId);
      if (!profile)
        throw new ConnectedCliAgentError(
          "CLI_AGENT_PROFILE_MISSING",
          "The selected terminal profile is unavailable.",
        );
      const commandBase = win32
        .basename(posix.basename(profile.command))
        .replace(/\.(exe|cmd|bat)$/iu, "")
        .toLowerCase();
      const launch = resolveTerminalProfileLaunch(profile, "");
      const knownProvider = SUPPORTED_PROVIDERS.has(commandBase);
      // Saved terminal profiles may run project tools such as Unity. Their
      // executable and arguments remain owned by the host's terminal profile.
      const providerName = knownProvider ? commandBase : profile.name.trim().slice(0, 80);
      if (!providerName)
        throw new ConnectedCliAgentError(
          "CLI_AGENT_PROFILE_UNSUPPORTED",
          "Choose a named terminal profile.",
        );
      const records = await this.load();
      if (input.requestId && records.some((item) => item.launchRequestId === input.requestId))
        return this.list();
      // A Amble-managed installation records its exact runtime and CLI entry point in
      // the provider override. Use it for the shipped bare profile; saved custom
      // executable paths remain authoritative for their own profiles.
      const provider = knownProvider
        ? ProviderOverrideSchema.parse(
            this.options.daemonConfigStore.get().providers?.[commandBase] ?? {},
          )
        : undefined;
      const managed =
        knownProvider && profile.command === commandBase ? provider?.command : undefined;
      const command = managed?.[0] ?? launch.command;
      const resolved = await (this.options.resolveExecutable ?? findExecutable)(command);
      if (!resolved) {
        throw new ConnectedCliAgentError(
          "CLI_AGENT_BINARY_MISSING",
          "This CLI is not installed on the selected computer. Set it up in Amble, then try again.",
        );
      }
      const terminal = await this.options.terminalManager.createTerminal({
        cwd: workspace.cwd,
        workspaceId: workspace.workspaceId,
        name: launch.name,
        command: resolved,
        args: [...(managed?.slice(1) ?? []), ...launch.args],
        ...(managed && provider?.env ? { env: provider.env } : {}),
      });
      try {
        await this.save([
          ...records,
          {
            id: randomUUID(),
            origin: CONNECTED_CLI_TERMINAL_ORIGIN_EMIT,
            provider: providerName,
            providerHandleId: null,
            terminalId: terminal.id,
            ...(input.requestId ? { launchRequestId: input.requestId } : {}),
            workspaceId: workspace.workspaceId,
            projectId: workspace.projectId,
            taskSummary,
            connectedAt: this.now().toISOString(),
          },
        ]);
      } catch (error) {
        await this.options.terminalManager.killTerminalAndWait(terminal.id);
        throw error;
      }
      return this.list();
    });
  }

  async disconnect(id: string): Promise<ConnectedCliAgent[]> {
    return this.change(async () => {
      const records = await this.load();
      if (!records.some((item) => item.id === id))
        throw new ConnectedCliAgentError(
          "CLI_AGENT_LINK_MISSING",
          "This connection was already removed.",
        );
      await this.save(records.filter((item) => item.id !== id));
      return this.list();
    });
  }

  async list(workspaceId?: string): Promise<ConnectedCliAgent[]> {
    const records = (await this.load()).filter(
      (item) => !workspaceId || item.workspaceId === workspaceId,
    );
    const discoveredByWorkspace = new Map<
      string,
      Promise<Awaited<ReturnType<typeof this.providerSessions>> | null>
    >();
    const entries = await Promise.all(
      records.map(async (record) => {
        const workspace = await this.options.workspaceRegistry.get(record.workspaceId);
        const project = await this.project(workspace?.projectId);
        if (
          !workspace ||
          workspace.archivedAt ||
          workspace.projectId !== record.projectId ||
          !project ||
          project.archivedAt
        )
          return null;
        let status: ConnectedCliAgent["status"] = "missing";
        let lastActivityAt: string | null = null;
        if (record.origin !== "discovered-session") {
          const terminal = record.terminalId
            ? this.options.terminalManager.getTerminal(record.terminalId)
            : undefined;
          if (!terminal) status = "terminal-missing";
          else if (terminal.getExitInfo()) status = "terminal-exited";
          else status = "terminal-open";
        } else {
          if (!discoveredByWorkspace.has(record.workspaceId)) {
            discoveredByWorkspace.set(
              record.workspaceId,
              this.providerSessions(record.workspaceId).catch(() => null),
            );
          }
          const listing = await discoveredByWorkspace.get(record.workspaceId);
          const session = listing?.sessions.find(
            (item) =>
              item.provider === record.provider &&
              item.providerHandleId === record.providerHandleId,
          );
          if (session) {
            lastActivityAt = session.lastActivityAt.toISOString();
            status =
              this.now().getTime() - session.lastActivityAt.getTime() <= RECENT_MS
                ? "recent"
                : "stale";
          } else if (
            !listing ||
            listing.providerErrors.some((item) => item.provider === record.provider)
          ) {
            status = "unavailable";
          }
        }
        return ConnectedCliAgentSchema.parse({
          id: record.id,
          origin: record.origin,
          provider: record.provider,
          workspaceId: record.workspaceId,
          projectId: record.projectId,
          taskSummary: record.taskSummary,
          connectedAt: record.connectedAt,
          lastActivityAt,
          status,
          terminalId: record.terminalId,
        });
      }),
    );
    return entries.filter((item): item is ConnectedCliAgent => item !== null);
  }
}
