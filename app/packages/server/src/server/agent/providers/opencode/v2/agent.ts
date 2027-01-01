// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { OpenCodeV2Session } from "./session.js";
import { V2_CAPABILITIES } from "./capabilities.js";
import {
  controls,
  permissionRules,
  applyResumeOverrides,
  requiresDedicatedV2Server,
} from "./configuration.js";
import { SessionMcp } from "./session-mcp.js";
import { commands } from "./commands.js";
import type { OpenCodeAgentClientDeps } from "../../opencode-agent.js";
import { V2Safety, checkedV2Session, v2SnapshotIdentity, v2Environment } from "./safety.js";
import {
  createOpenCodeContinuationResolver,
  openCodeAccountError,
  openCodeAccountRuntimeError,
  openCodeCliIdentity,
  openCodeDataHome,
  openCodeDirectKeyConversationUnavailable,
  openCodeDirectKeyMigrationFailed,
  openCodeHomeKey,
  redactedOpenCodeAccountLogger,
} from "../accounts.js";
import {
  migrateOpenCodeKeyProfileSession,
  OpenCodeSessionMigrationError,
  type OpenCodeSessionMigrationClient,
} from "../../../../../features/providers/opencode-session-migration/index.js";
import {
  OpenCodeV2NativeOAuthSetup,
  checkProviderInstallation,
  type NativeAccountSetupInput,
} from "../../../../../features/providers/provider-setup/index.js";

import { waitForLocationReady } from "./readiness.js";

import type { SessionInfo } from "@opencode/client";

import type { Logger } from "pino";
import type {
  AgentCapabilityFlags,
  AgentClient,
  AgentCreateSessionOptions,
  AgentResumeSessionOptions,
  AgentDraftControls,
  AgentLaunchContext,
  AgentPersistenceHandle,
  AgentSession,
  AgentSessionConfig,
  FetchCatalogOptions,
  ImportableProviderSession,
  ImportProviderSessionInput,
  ImportProviderSessionContext,
  ListImportableSessionsOptions,
  ProviderRefreshContext,
} from "../../../agent-sdk-types.js";
import {
  createProviderEnv,
  type ProviderRuntimeSettings,
} from "../../../provider-launch-config.js";
import type { ManagedProcessRegistry } from "../../../../managed-processes/managed-processes.js";

import { importSessionFromPersistence } from "../../../provider-session-import.js";

import type { OpenCodeBridge } from "../bridge.js";
import { resolveOpenCodeHomeDir } from "../paths.js";
import { V2Runtime, type V2Connection, type V2DedicatedLaunch } from "./runtime.js";
import type { OpenCodeServiceSelection } from "./service-selection.js";
import { modelRef, modesFromV2, modelsFromV2 } from "./mapping.js";
import type { OpenCodeContinuationResolver } from "../accounts.js";
import { ambleOffAtLaunch } from "../../../../../features/safety/amble-permissions/index.js";

type ContinuationOrigin = Awaited<ReturnType<OpenCodeContinuationResolver>>;

interface ResumeTarget {
  handle: AgentPersistenceHandle;
  overrides: Partial<AgentSessionConfig> | undefined;
  launch: AgentLaunchContext | undefined;
  historyOnly: boolean;
}
interface PreparedLaunch {
  launch: AgentLaunchContext | undefined;
  /** The complete shell environment, when the launch sets one. */
  environment: Record<string, string> | undefined;
  /** The complete environment the session runs under for usage discovery. */
  harnessEnvironment: Record<string, string>;
  mcp?: SessionMcp;
}
interface ConnectInput {
  config: AgentSessionConfig;
  continuationEnv: Record<string, string> | undefined;
}

interface V2AgentOptions extends OpenCodeAgentClientDeps {
  logger: Logger;
  settings?: ProviderRuntimeSettings;
  managedProcesses?: ManagedProcessRegistry;
  bridge?: OpenCodeBridge;
  runtime?: Pick<V2Runtime, "acquire" | "shutdown">;
  selection?: OpenCodeServiceSelection;
}

export class OpenCodeV2AgentClient implements AgentClient {
  readonly provider = "opencode";
  readonly capabilities: AgentCapabilityFlags;
  private readonly runtime: Pick<V2Runtime, "acquire" | "shutdown">;
  private readonly connections = new Map<string, V2Connection>();
  private readonly safety: V2Safety;
  constructor(private readonly options: V2AgentOptions) {
    this.safety = new V2Safety(options.settings, options);
    if (this.safety.service) options.logger = redactedOpenCodeAccountLogger(options.logger);
    this.capabilities = {
      ...V2_CAPABILITIES,
      supportsNativePaseoTools: Boolean(options.bridge),
      supportsManagerCoordinator: Boolean(options.bridge),
    };
    this.runtime =
      options.runtime ??
      new V2Runtime({
        ...options,
        settings: { ...options.settings, env: this.safety.env() },
      });
  }
  async isAvailable() {
    if (this.options.selection && this.options.selection.kind !== "owned") return true;
    if (this.options.isOpenCodeAvailable) return this.options.isOpenCodeAvailable();
    const { checkProviderLaunchAvailable, resolveProviderLaunch } =
      await import("../../../provider-launch-config.js");
    const launch = await resolveProviderLaunch({
      commandConfig: this.options.settings?.command,
      defaultBinary: "opencode",
    });
    return (await checkProviderLaunchAvailable(launch)).available;
  }
  checkInstallation() {
    return checkProviderInstallation("opencode", this.options.settings);
  }
  createNativeAccountSetup(input: NativeAccountSetupInput) {
    if (
      this.options.localModel ||
      !openCodeCliIdentity({ ...process.env, ...this.options.settings?.env }, input.service)
    )
      return undefined;
    return new OpenCodeV2NativeOAuthSetup({
      ...input,
      cwd: input.cwd ?? (this.options.resolveHomeDir ?? resolveOpenCodeHomeDir)(),
      connect: (signal) => this.runtime.acquire({ dedicated: { env: this.safety.env() }, signal }),
    });
  }
  async shutdown() {
    await this.runtime.shutdown();
  }
  async fetchCatalog(options: FetchCatalogOptions, context?: ProviderRefreshContext) {
    await this.safety.preflight();
    const connection = await this.runtime.acquire({
      fresh: options.force,
      signal: context?.signal,
    });
    const location = {
      directory: options.scope === "workspace" ? options.cwd : resolveOpenCodeHomeDir(),
    };
    const request = { signal: context?.signal };
    const activity = <T>(name: string, operation: () => Promise<T>) =>
      context ? context.runActivity(name, operation) : operation();
    try {
      await activity("plugin.list", () =>
        waitForLocationReady({ client: connection.client, location, signal: request.signal }),
      );
      if (options.force)
        await activity("paseo.bridge.refresh", () =>
          connection.refreshLocation(location.directory, request.signal),
        );
      const [models, agents, providers] = await Promise.all([
        activity("model.list", () => connection.client.model.list({ location }, request)),
        activity("agent.list", () => connection.client.agent.list({ location }, request)),
        activity("provider.list", () => connection.client.provider.list({ location }, request)),
      ]);
      if (!providers.data.length)
        throw new Error(
          "OpenCode has no connected providers. Authenticate using opencode auth login.",
        );
      const allowed = this.safety.provider;
      return {
        models: modelsFromV2(
          models.data.filter((model) => !allowed || model.providerID === allowed),
        ),
        modes: modesFromV2(
          agents.data.filter(
            (agent) => !allowed || !agent.model || agent.model.providerID === allowed,
          ),
        ),
      };
    } catch (error) {
      throw this.safety.service ? openCodeAccountRuntimeError(error) : error;
    } finally {
      await connection.release();
    }
  }
  async createSession(
    config: AgentSessionConfig,
    launch?: AgentLaunchContext,
    options?: AgentCreateSessionOptions,
  ): Promise<AgentSession> {
    config = this.safety.config(config);
    await this.safety.preflight();
    const prepared = await this.prepareLaunch(config, launch, false);
    try {
      const connection = await this.acquireSession(config, launch);
      try {
        await this.safety.assertSelection(connection.client, config);
        const info = await connection.client.session.create({
          location: { directory: config.cwd },
          title: config.title,
          agent: config.modeId ?? "build",
          model: config.model ? modelRef(config.model, config.thinkingOptionId) : undefined,
          permissions: permissionRules(config),
        });
        await this.safety.assertSelection(connection.client, config, info);
        return await this.attach(
          connection,
          info,
          config,
          prepared,
          options?.persistSession !== false,
        );
      } catch (error) {
        await connection.release();
        throw this.safety.service ? openCodeAccountRuntimeError(error) : error;
      }
    } catch (error) {
      await prepared.mcp?.close();
      throw error;
    }
  }
  async resumeSession(
    handle: AgentPersistenceHandle,
    overrides?: Partial<AgentSessionConfig>,
    launch?: AgentLaunchContext,
    options?: AgentResumeSessionOptions,
  ): Promise<AgentSession> {
    return this.resumeOn(
      async ({ config, continuationEnv }) => {
        // A live connection may run outside this launch's wrap, so a wrapped resume starts its own.
        const live =
          continuationEnv || launch?.wrap
            ? undefined
            : this.connections.get(handle.nativeHandle ?? handle.sessionId)?.retain();
        return live ?? (await this.acquireSession(config, launch, continuationEnv));
      },
      { handle, overrides, launch, historyOnly: options?.purpose === "history" },
    );
  }
  private async resumeOn(
    connect: (input: ConnectInput) => Promise<V2Connection>,
    { handle, overrides, launch, historyOnly }: ResumeTarget,
  ): Promise<AgentSession> {
    const cwd = overrides?.cwd ?? handle.metadata?.cwd;
    if (typeof cwd !== "string")
      throw new Error("OpenCode resume requires the original working directory");
    const config = this.safety.config({
      ...handle.metadata,
      ...overrides,
      provider: "opencode",
      cwd,
    });
    const sessionId = handle.nativeHandle ?? handle.sessionId;
    const selectedEnv = this.safety.env(launch?.env);
    const originKey = handle.metadata?.opencodeHomeKey;
    const origin = await this.continuationOrigin(
      originKey,
      handle.metadata?.opencodeRuntimeMajor,
      sessionId,
      cwd,
      selectedEnv,
    );
    const continuationEnv = this.continuationEnvironment(origin, selectedEnv);
    await this.safety.preflight();
    const prepared = await this.prepareLaunch(config, launch, historyOnly, continuationEnv);
    try {
      const connection = await connect({ config, continuationEnv });
      try {
        const info = await connection.client.session
          .get({ sessionID: sessionId })
          .catch(async (error: unknown) => {
            if (
              originKey === undefined &&
              this.safety.privateKeyStorage &&
              this.safety.isMissingSession(error)
            )
              return this.migratePrivateKeySession(connection, sessionId, cwd, selectedEnv);
            return Promise.reject(
              originKey === undefined ? this.safety.missingSession(error) : error,
            );
          });
        if (originKey !== undefined) await checkedV2Session(info, sessionId, cwd);
        if (continuationEnv && origin)
          await this.linkContinuationSnapshots(
            connection,
            origin,
            originKey as string,
            selectedEnv,
            sessionId,
            cwd,
            launch?.wrap,
          );
        await this.safety.assertSelection(connection.client, config);
        await connection.client.session.update({
          sessionID: info.id,
          permissions: permissionRules(config),
        });
        await applyResumeOverrides(connection.client, info, overrides);
        await this.safety.assertSelection(connection.client, config, info);
        return await this.attach(
          connection,
          info,
          config,
          prepared,
          true,
          continuationEnv,
          typeof originKey === "string" ? originKey : undefined,
          historyOnly,
        );
      } catch (error) {
        await connection.release();
        if (originKey !== undefined) throw openCodeAccountError();
        if (this.safety.service) throw openCodeAccountRuntimeError(error);
        throw error;
      }
    } catch (error) {
      await prepared.mcp?.close();
      throw error;
    }
  }
  /**
   * A key profile saved its conversations in OpenCode's shared store before the private store
   * existed. Move only this conversation (and the children it owns) the first time it is opened,
   * then read it from the private store. The shared database is opened read-only and never given
   * to OpenCode.
   */
  private async migratePrivateKeySession(
    connection: V2Connection,
    sessionId: string,
    cwd: string,
    selectedEnv: Record<string, string>,
  ) {
    let result: "migrated" | "missing";
    try {
      result = await migrateOpenCodeKeyProfileSession({
        sessionId,
        cwd,
        configuredEnv: { ...process.env, ...this.options.settings?.env },
        selectedEnv,
        client: connection.client as unknown as OpenCodeSessionMigrationClient,
        logger: this.options.logger,
      });
    } catch (error) {
      throw openCodeDirectKeyMigrationFailed(
        error instanceof OpenCodeSessionMigrationError ? error.reason : "source-read-failed",
      );
    }
    if (result === "missing") throw openCodeDirectKeyConversationUnavailable();
    try {
      return await connection.client.session.get(
        { sessionID: sessionId },
        { signal: AbortSignal.timeout(20_000) },
      );
    } catch {
      this.options.logger.warn(
        { reason: "verification-failed" },
        "OpenCode key-profile conversation was not readable after migration",
      );
      throw openCodeDirectKeyMigrationFailed("verification-failed");
    }
  }
  private async continuationOrigin(
    originKey: unknown,
    runtimeMajor: unknown,
    sessionId: string,
    cwd: string,
    selectedEnv: Record<string, string>,
  ): Promise<ContinuationOrigin | undefined> {
    if (this.safety.service && typeof originKey !== "string") throw openCodeAccountError();
    if (originKey === undefined) return undefined;
    if (typeof originKey !== "string" || runtimeMajor !== 2) throw openCodeAccountError();
    const resolver =
      this.options.continuationResolver ??
      createOpenCodeContinuationResolver(() => [{ env: selectedEnv }]);
    return resolver({ homeKey: originKey, sessionId, cwd }).catch(() => {
      throw openCodeAccountError();
    });
  }
  private continuationEnvironment(
    origin: ContinuationOrigin | undefined,
    selectedEnv: Record<string, string>,
  ): Record<string, string> | undefined {
    if (
      !origin ||
      openCodeHomeKey(origin.dataHome) === openCodeHomeKey(openCodeDataHome(selectedEnv))
    )
      return undefined;
    if (
      !this.options.snapshotLinker ||
      !origin.env.LYRE_OPENCODE_ACCOUNT_HOME ||
      !selectedEnv.LYRE_OPENCODE_ACCOUNT_HOME ||
      origin.env.LYRE_OPENCODE_ACCOUNT_SERVICE !== selectedEnv.LYRE_OPENCODE_ACCOUNT_SERVICE
    )
      throw openCodeAccountError(true);
    return { ...selectedEnv, OPENCODE_DB: origin.database };
  }
  private async linkContinuationSnapshots(
    connection: V2Connection,
    origin: ContinuationOrigin,
    originKey: string,
    selectedEnv: Record<string, string>,
    sessionId: string,
    cwd: string,
    wrap?: AgentLaunchContext["wrap"],
  ) {
    const source = await this.runtime.acquire({
      dedicated: {
        env: v2Environment({ ...this.options.settings, env: origin.env as Record<string, string> }),
        wrap,
      },
    });
    try {
      await this.options.snapshotLinker!({
        originKey,
        selectedKey: openCodeHomeKey(openCodeDataHome(selectedEnv)),
        sessionId,
        cwd,
        origin: await v2SnapshotIdentity(source.client, sessionId, cwd),
        selected: await v2SnapshotIdentity(connection.client, sessionId, cwd),
      });
    } finally {
      await source.release();
    }
  }
  private acquireSession(
    config: AgentSessionConfig,
    launch?: AgentLaunchContext,
    continuationEnv?: Record<string, string>,
  ) {
    return this.runtime.acquire({
      dedicated: this.dedicatedLaunch(config, launch, continuationEnv),
    });
  }
  /**
   * A wrapped launch gets a server of its own, started behind the wrap, so it never shares a server
   * that runs outside its wrap. A launch environment that configures the server process, or a
   * checked continuation, also needs one; the environment is pinned by the safety owner.
   */
  private dedicatedLaunch(
    config: AgentSessionConfig,
    launch: AgentLaunchContext | undefined,
    continuationEnv?: Record<string, string>,
  ): V2DedicatedLaunch | undefined {
    if (continuationEnv) return { env: continuationEnv, wrap: launch?.wrap };
    if (launch?.wrap || requiresDedicatedV2Server(config, launch))
      return { env: this.safety.env(launch?.env), wrap: launch?.wrap };
    return undefined;
  }
  /**
   * Resolves what the session receives from its launch. OpenCode's own MCP servers are shared by
   * a location, so Amble hosts each session's servers itself, before OpenCode sees the session.
   */
  private async prepareLaunch(
    config: AgentSessionConfig,
    launch: AgentLaunchContext | undefined,
    historyOnly: boolean,
    continuationEnv?: Record<string, string>,
  ): Promise<PreparedLaunch> {
    // Pinned by the safety owner whether or not the launch sets its own environment.
    const harnessEnvironment = createProviderEnv({
      runtimeSettings: {
        ...this.options.settings,
        env: continuationEnv ?? this.safety.env(launch?.env),
      },
    });
    const environment = launch?.env ? harnessEnvironment : undefined;
    const servers = config.mcpServers ?? {};
    if (historyOnly || Object.keys(servers).length === 0)
      return { launch, environment, harnessEnvironment };
    if (!this.options.bridge)
      throw new Error("OpenCode MCP servers require the Amble tool bridge, which is not running");
    const mcp = await SessionMcp.connect({
      servers,
      cwd: config.cwd,
      env: harnessEnvironment,
      wrap: launch?.wrap,
      unrestricted: ambleOffAtLaunch(launch?.agentId),
    });
    return { launch, environment, harnessEnvironment, mcp };
  }
  private async attach(
    connection: V2Connection,
    info: SessionInfo,
    config: AgentSessionConfig,
    { launch, environment, harnessEnvironment, mcp }: PreparedLaunch,
    persist: boolean,
    continuationEnv?: Record<string, string>,
    originKey?: string,
    historyOnly = false,
  ) {
    const acquire = () => this.acquireSession(config, launch, continuationEnv);
    let ownedConnection = connection;
    const bridge = this.options.bridge;
    const bound = new Map<string, () => void>();
    const bindChild = (childId: string) => {
      this.connections.set(childId, ownedConnection);
      if (bound.has(childId)) return;
      const childUnbind = bridge?.bindSession({
        sessionId: childId,
        env: launch?.env ?? {},
        tools: launch?.paseoTools,
      });
      if (childUnbind) bound.set(childId, childUnbind);
    };
    // The bridge serves descendants before the session exists, so it reads the session late.
    let session: OpenCodeV2Session | undefined;
    let unbind: (() => void) | undefined;
    unbind = bridge?.bindSession({
      sessionId: info.id,
      env: launch?.env ?? {},
      tools: launch?.paseoTools,
      mcp,
      adoptDescendant: async (childId) => {
        bindChild(childId);
        await session?.adoptDescendant(childId);
      },
    });
    this.connections.set(info.id, connection);
    const releaseBindings = () => {
      unbind?.();
      for (const cleanup of bound.values()) cleanup();
      for (const [id, owner] of this.connections)
        if (owner === ownedConnection) this.connections.delete(id);
    };
    const moved = (next: V2Connection) => {
      for (const [id, owner] of this.connections)
        if (owner === ownedConnection) this.connections.set(id, next);
      ownedConnection = next;
    };
    session = new OpenCodeV2Session({
      connection,
      info,
      config,
      logger: this.options.logger,
      persist,
      requiresPaseoPlugin: Boolean(bridge),
      environment,
      harnessEnvironment,
      mcp,
      unbind: releaseBindings,
      bindChild,
      acquire,
      moved,
      safety: this.safety,
      storageHomeKey:
        originKey ??
        (this.safety.service
          ? openCodeHomeKey(openCodeDataHome(this.safety.env(launch?.env)))
          : undefined),
      historyOnly,
    });
    try {
      await session.initialize();
      return session;
    } catch (error) {
      await session.close();
      throw error;
    }
  }
  async listControls(config: AgentSessionConfig): Promise<AgentDraftControls> {
    return { controls, options: config.providerOptions ?? {} };
  }
  async listCommands(config: AgentSessionConfig) {
    const connection = await this.runtime.acquire();
    try {
      return await commands(connection.client, config.cwd);
    } finally {
      await connection.release();
    }
  }
  async listImportableSessions(
    options: ListImportableSessionsOptions = {},
  ): Promise<ImportableProviderSession[]> {
    const connection = await this.runtime.acquire();
    try {
      const sessions: SessionInfo[] = [];
      let cursor: string | undefined;
      const scanLimit = options.scanAll
        ? (options.limit ?? 200) * 3
        : Math.min(options.scanLimit ?? 100, 500);
      do {
        const page = await connection.client.session.list({
          ...(cursor ? { cursor } : { directory: options.cwd, search: options.query }),
          limit: Math.min(50, scanLimit - sessions.length),
        });
        sessions.push(...page.data);
        cursor = page.cursor.next ?? undefined;
      } while (cursor && sessions.length < scanLimit);
      return sessions
        .filter((info) => !info.parentID && !info.time.archived)
        .slice(0, options.limit ?? 50)
        .map((info) => ({
          providerHandleId: info.id,
          cwd: info.location.directory,
          title: info.title ?? null,
          firstPromptPreview: null,
          lastPromptPreview: null,
          lastActivityAt: new Date(info.time.updated),
        }));
    } finally {
      await connection.release();
    }
  }
  async importSession(input: ImportProviderSessionInput, context: ImportProviderSessionContext) {
    // The lookup and the resume share one connection, so a wrapped import never starts a server
    // outside its wrap.
    const launch = context.launchContext;
    const connection = await this.runtime.acquire({
      dedicated: launch?.wrap ? { env: this.safety.env(launch.env), wrap: launch.wrap } : undefined,
    });
    try {
      const info = await connection.client.session.get({ sessionID: input.providerHandleId });
      return await importSessionFromPersistence({
        provider: "opencode",
        request: input,
        context,
        resumeSession: (handle, overrides, resumeLaunch) =>
          this.resumeOn(async () => connection.retain(), {
            handle,
            overrides,
            launch: resumeLaunch,
            historyOnly: false,
          }),
        config: {
          title: info.title,
          modeId: info.agent,
          model: info.model ? `${info.model.providerID}/${info.model.id}` : undefined,
        },
        persistence: {
          provider: "opencode",
          sessionId: info.id,
          nativeHandle: info.id,
          metadata: {
            cwd: input.cwd,
            opencodeRuntimeMajor: 2,
            ...(this.safety.service
              ? { opencodeHomeKey: openCodeHomeKey(openCodeDataHome(this.safety.env())) }
              : {}),
          },
        },
      });
    } finally {
      await connection.release();
    }
  }
}
