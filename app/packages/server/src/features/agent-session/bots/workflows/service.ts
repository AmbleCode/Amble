import { createHash } from "node:crypto";
import {
  BotSlackToolsRequestSchema,
  type BotSlackToolsResult,
  type BotSlackToolGrant,
} from "@getpaseo/protocol/bot-slack-tools";
import {
  BotWorkflowsRequestSchema,
  type BotWorkflowsResult,
  type BotWorkflowsRequest,
} from "@getpaseo/protocol/bot-workflows";
import {
  SlackHostError,
  type SlackAgentConnectionConfig,
  type SlackConversation,
  type SlackExecution,
  type SlackInboundJob,
  slackPrivatePrincipal,
  type SlackChatPreparation,
} from "../../../chat-agents/slack-agent/index.js";
import { botReply, namedBot } from "../../../chat-agents/channel-rooms/index.js";
import type { ChannelRoom } from "@getpaseo/protocol/channel-rooms";
import {
  MAX_BOT_SLACK_ENROLLMENTS,
  BotsWorkflowsError,
  BotsWorkflowsStateSchema,
  type BotsWorkflowsAccess,
  type BotsWorkflowsPorts,
  type BotsWorkflowsState,
  type BotsSlackToolGrantPorts,
  type BotsSlackToolContext,
} from "./contracts.js";
import { slackContextParts, slackMessageText } from "./slack-context.js";

type Binding = BotsWorkflowsState["bindings"][number];
type Reservation = BotsWorkflowsState["reservations"][number];
const key = (connectionId: string, channelId: string) => JSON.stringify([connectionId, channelId]);
const creationId = (connectionId: string, value: string) =>
  createHash("sha256")
    .update(JSON.stringify([connectionId, value]))
    .digest("hex");
const bindingId = (binding: Binding) =>
  creationId(binding.connectionId, key(binding.channelId, String(binding.revision)));
const sameBinding = (a: Binding, b: Binding) =>
  a.connectionId === b.connectionId &&
  a.channelId === b.channelId &&
  a.ownerId === b.ownerId &&
  a.revision === b.revision &&
  a.enabled === b.enabled &&
  a.updatedAt === b.updatedAt &&
  a.specialist.dotId === b.specialist.dotId &&
  a.specialist.name === b.specialist.name &&
  a.specialist.instructions === b.specialist.instructions &&
  JSON.stringify(a.toolGrant) === JSON.stringify(b.toolGrant);
const empty = (): BotsWorkflowsState => ({
  version: 1,
  bindings: [],
  enrollments: [],
  reservations: [],
});

/** Adds context to the existing Slack owner; never provisions channels, providers or threads. */
export class BotsWorkflowsService {
  private tail: Promise<unknown> = Promise.resolve();
  private state: BotsWorkflowsState = empty();
  private disposed = false;
  private toolPorts?: BotsSlackToolGrantPorts;
  setToolGrantPorts(ports: BotsSlackToolGrantPorts) {
    this.toolPorts = ports;
  }
  private readonly active = new Map<
    string,
    { key: string; agentId: string; jobId: string; stop(): void }
  >();
  /** A disk reread is not proof that an unsuccessful revocation can be undone. */
  private readonly uncertainChanges = new Map<string, { binding: Binding; floor: number }>();
  private readonly heldReservations = new Map<string, Reservation>();
  private readonly creating = new Map<string, { scope: string; controller: AbortController }>();
  private readonly createCalls = new Map<
    string,
    { scope: string; promise: Promise<SlackConversation> }
  >();
  constructor(private readonly ports: BotsWorkflowsPorts) {}

  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const pending = this.tail.then(operation);
    this.tail = pending.catch(() => undefined);
    return pending;
  }
  private async load() {
    const parsed = BotsWorkflowsStateSchema.safeParse(
      (await this.ports.persistence.load()) ?? empty(),
    );
    if (!parsed.success) throw new BotsWorkflowsError("BOT_WORKFLOWS_UNAVAILABLE");
    const state = parsed.data;
    const scopes = new Set(
      state.bindings.map((binding) => key(binding.connectionId, binding.channelId)),
    );
    const ids = [
      ...state.enrollments.flatMap((entry) => (entry.creationId ? [entry.creationId] : [])),
      ...state.reservations.map((entry) => entry.creationId),
    ];
    if (
      scopes.size !== state.bindings.length ||
      new Set(state.enrollments.map((entry) => entry.agentId)).size !== state.enrollments.length ||
      new Set(ids).size !== ids.length ||
      [...state.enrollments, ...state.reservations].some(
        (entry) =>
          !scopes.has(key(entry.connectionId, entry.channelId)) ||
          (entry.toolTarget &&
            (entry.toolTarget.connectionId !== entry.connectionId ||
              entry.toolTarget.channelId !== entry.channelId ||
              entry.toolTarget.revision !== entry.revision ||
              entry.toolTarget.creationId !== entry.creationId ||
              ("agentId" in entry && entry.toolTarget.agentId !== entry.agentId) ||
              ("workspaceId" in entry && entry.toolTarget.workspaceId !== entry.workspaceId))),
      )
    )
      throw new BotsWorkflowsError("BOT_WORKFLOWS_UNAVAILABLE");
    this.state = state;
    // A revision retired before a failed state replacement cannot resume after
    // a host restart. These small immutable guards live outside active metadata.
    for (const binding of state.bindings)
      if (await this.ports.persistence.loadRetirement("binding", bindingId(binding))) {
        const scope = key(binding.connectionId, binding.channelId);
        if (!this.uncertainChanges.has(scope))
          this.uncertainChanges.set(scope, { binding, floor: binding.revision + 1 });
      }
    return state;
  }
  private async check(access: BotsWorkflowsAccess | null) {
    if (
      this.disposed ||
      !access?.ownerId ||
      access.ownerId.length > 512 ||
      !(await access.authorize())
    )
      throw new BotsWorkflowsError("BOT_WORKFLOWS_DENIED");
    return access;
  }
  private binding(connection: SlackAgentConnectionConfig, job: SlackInboundJob) {
    return this.state.bindings.find(
      (entry) =>
        entry.connectionId === connection.connectionId && entry.channelId === job.channelId,
    );
  }
  private blocked(connectionId: string, channelId: string) {
    return this.disposed || this.uncertainChanges.has(key(connectionId, channelId));
  }
  private live(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    binding: Binding,
    conversation?: SlackConversation,
  ) {
    const current = this.binding(connection, job);
    if (
      this.blocked(connection.connectionId, job.channelId) ||
      !current?.enabled ||
      current.revision !== binding.revision ||
      job.mode !== "chat" ||
      job.projectId !== null ||
      !connection.chatEnabled ||
      !connection.enabled ||
      connection.provider !== "claude" ||
      connection.installationId !== job.installationId ||
      connection.teamId !== job.teamId ||
      connection.userId !== job.userId ||
      !connection.channels.some(
        (channel) => channel.channelId === job.channelId && channel.projectId === null,
      )
    )
      return false;
    return !conversation || this.liveEnrollment(connection, job, binding, conversation);
  }

  private liveEnrollment(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    binding: Binding,
    conversation: SlackConversation,
  ): boolean {
    const enrollment = this.state.enrollments.find(
      (entry) => entry.agentId === conversation.agentId,
    );
    if (
      !enrollment ||
      enrollment.connectionId !== connection.connectionId ||
      enrollment.channelId !== job.channelId ||
      enrollment.revision !== binding.revision ||
      (enrollment.workspaceId && enrollment.workspaceId !== conversation.workspaceId)
    )
      return false;
    return true;
  }
  private async save(state: BotsWorkflowsState) {
    if (!BotsWorkflowsStateSchema.safeParse(state).success)
      throw new BotsWorkflowsError("BOT_WORKFLOWS_LIMIT");
    this.state = state;
    await this.ports.persistence.save(state);
  }
  /** Current host enrollment; a label, project or caller-supplied agent ID is insufficient. */
  async isBotAgent(ownerId: string, agentId: string): Promise<boolean> {
    return this.serial(async () => {
      const state = await this.load();
      const enrollment = state.enrollments.find((entry) => entry.agentId === agentId);
      if (!enrollment) return false;
      return state.bindings.some(
        (binding) =>
          binding.ownerId === ownerId &&
          binding.connectionId === enrollment.connectionId &&
          binding.channelId === enrollment.channelId,
      );
    });
  }
  private async assertRuntime(binding: Binding) {
    try {
      await this.ports.runtime?.assertOwnerRunning(binding.ownerId);
    } catch {
      throw new SlackHostError("BOT_WORKFLOWS_SLACK_PAUSED");
    }
  }
  private stopScope(scope: string) {
    for (const entry of [...this.state.enrollments, ...this.state.reservations])
      if (entry.toolTarget && key(entry.connectionId, entry.channelId) === scope)
        this.toolPorts?.invalidateAgent(entry.toolTarget.agentId);
    for (const running of this.active.values()) if (running.key === scope) running.stop();
    for (const pending of this.creating.values())
      if (pending.scope === scope) pending.controller.abort();
  }
  private invalidateToolTarget(agentId: string) {
    if (
      [...this.state.enrollments, ...this.state.reservations].some(
        (row) => row.toolTarget?.agentId === agentId,
      )
    )
      this.toolPorts?.invalidateAgent(agentId);
  }
  private capacity(): NonNullable<BotWorkflowsResult["capacity"]> {
    const saved = new Set([
      ...this.state.reservations.map((entry) => entry.creationId),
      ...this.state.enrollments.flatMap((entry) => (entry.creationId ? [entry.creationId] : [])),
    ]);
    const extra = [...this.heldReservations.keys()].filter((id) => !saved.has(id)).length;
    return {
      used: this.state.enrollments.length,
      reserved: this.state.reservations.length + extra,
      limit: MAX_BOT_SLACK_ENROLLMENTS,
    };
  }
  private result(ownerId: string): BotWorkflowsResult {
    const bindings = this.state.bindings
      .filter((binding) => binding.ownerId === ownerId)
      .map(({ ownerId: _ownerId, toolGrant: _grant, ...binding }) => binding);
    const recovery: NonNullable<BotWorkflowsResult["recovery"]> = [];
    for (const [scope, barrier] of this.uncertainChanges)
      if (barrier.binding.ownerId === ownerId) {
        const saved = this.state.bindings.find(
          (binding) => key(binding.connectionId, binding.channelId) === scope,
        );
        recovery.push({
          connectionId: barrier.binding.connectionId,
          channelId: barrier.binding.channelId,
          revision: saved?.revision ?? 0,
          reason: "uncertain_change",
        });
      }
    const reservations = [...this.state.reservations, ...this.heldReservations.values()];
    for (const entry of reservations) {
      const binding = this.state.bindings.find(
        (row) => row.connectionId === entry.connectionId && row.channelId === entry.channelId,
      );
      if (
        binding?.ownerId === ownerId &&
        !this.creating.has(entry.creationId) &&
        !recovery.some(
          (row) => row.connectionId === entry.connectionId && row.channelId === entry.channelId,
        )
      )
        recovery.push({
          connectionId: entry.connectionId,
          channelId: entry.channelId,
          revision: binding.revision,
          reason: "uncertain_creation",
        });
    }
    return { bindings, recovery, capacity: this.capacity() };
  }

  private validateChangeScope(
    current: BotsWorkflowsAccess,
    state: BotsWorkflowsState,
    request: Exclude<BotWorkflowsRequest, { action: "list_slack" }>,
    scope: string,
  ) {
    const barrier = this.uncertainChanges.get(scope);
    const existing = state.bindings.find(
      (entry) => key(entry.connectionId, entry.channelId) === scope,
    );
    if (
      (existing && existing.ownerId !== current.ownerId) ||
      (barrier && barrier.binding.ownerId !== current.ownerId)
    )
      throw new BotsWorkflowsError("BOT_WORKFLOWS_DENIED");
    if ((existing?.revision ?? 0) !== request.expectedRevision)
      throw new BotsWorkflowsError("BOT_WORKFLOWS_CONFLICT");
    const recovery = request.action === "recover_slack" || request.action === "retire_slack";
    if (barrier && !recovery) throw new BotsWorkflowsError("BOT_WORKFLOWS_RECOVERY_REQUIRED");
    if (!existing && !barrier && request.action !== "bind_slack")
      throw new BotsWorkflowsError("BOT_WORKFLOWS_NOT_FOUND");
    if (
      !existing &&
      !barrier &&
      new Set([
        ...state.bindings.map((entry) => key(entry.connectionId, entry.channelId)),
        ...this.uncertainChanges.keys(),
      ]).size >= 256
    )
      throw new BotsWorkflowsError("BOT_WORKFLOWS_LIMIT");
    return { existing, barrier, recovery };
  }

  private async validateSlackGrant(
    request: Exclude<BotWorkflowsRequest, { action: "list_slack" }>,
    recovery: boolean,
  ) {
    const connection = (await this.ports.listSlackConnections()).find(
      (entry) => entry.connectionId === request.connectionId,
    );
    // Recovery can revoke even after the original Slack grant was removed.
    if (
      !recovery &&
      (!connection?.enabled ||
        !connection.channels.some((entry) => entry.channelId === request.channelId))
    )
      throw new BotsWorkflowsError("BOT_WORKFLOWS_SLACK_GRANT_REQUIRED");
    if (
      request.action === "bind_slack" &&
      (!connection?.chatEnabled || connection.provider !== "claude")
    )
      throw new BotsWorkflowsError("BOT_WORKFLOWS_SLACK_TEXT_PROFILE_REQUIRED");
    if (
      request.action === "bind_slack" &&
      !connection?.channels.some(
        (entry) => entry.channelId === request.channelId && entry.projectId === null,
      )
    )
      throw new BotsWorkflowsError("BOT_WORKFLOWS_SLACK_TEXT_CHANNEL_REQUIRED");
  }

  private async retireScope(
    state: BotsWorkflowsState,
    scope: string,
    current: BotsWorkflowsAccess,
  ) {
    if ([...this.creating.values()].some((entry) => entry.scope === scope))
      throw new BotsWorkflowsError("BOT_WORKFLOWS_CREATION_IN_FLIGHT");
    for (const entry of state.enrollments.filter(
      (row) => key(row.connectionId, row.channelId) === scope,
    )) {
      await this.ports.persistence.retire({
        kind: "agent",
        id: entry.agentId,
        connectionId: entry.connectionId,
        channelId: entry.channelId,
        revision: entry.revision,
        ...(entry.toolTarget ? { managedTools: true } : {}),
      });
      if (entry.creationId)
        await this.ports.persistence.retire({
          kind: "creation",
          id: entry.creationId,
          connectionId: entry.connectionId,
          channelId: entry.channelId,
          revision: entry.revision,
        });
      await this.check(current);
    }
    const pending = new Map(
      [...state.reservations, ...this.heldReservations.values()]
        .filter((row) => key(row.connectionId, row.channelId) === scope)
        .map((row) => [row.creationId, row]),
    );
    for (const entry of pending.values()) {
      if (entry.toolTarget)
        await this.ports.persistence.retire({
          kind: "agent",
          id: entry.toolTarget.agentId,
          connectionId: entry.connectionId,
          channelId: entry.channelId,
          revision: entry.revision,
          managedTools: true,
        });
      await this.ports.persistence.retire({
        kind: "creation",
        id: entry.creationId,
        connectionId: entry.connectionId,
        channelId: entry.channelId,
        revision: entry.revision,
      });
      await this.check(current);
    }
    // Per-ID denial is durable before bounded metadata is removed. Keep the
    // paused ever-managed channel, never an ordinary-chat fallback.
    state.enrollments = state.enrollments.filter(
      (row) => key(row.connectionId, row.channelId) !== scope,
    );
    state.reservations = state.reservations.filter(
      (row) => key(row.connectionId, row.channelId) !== scope,
    );
  }

  execute(access: BotsWorkflowsAccess | null, input: unknown): Promise<BotWorkflowsResult> {
    return this.change(access, input);
  }
  private change(
    access: BotsWorkflowsAccess | null,
    input: unknown,
    toolGrant?: BotSlackToolGrant,
  ): Promise<BotWorkflowsResult> {
    return this.serial(async () => {
      const current = await this.check(access);
      const parsed = BotWorkflowsRequestSchema.safeParse(input);
      if (!parsed.success) throw new BotsWorkflowsError("BOT_WORKFLOWS_INVALID");
      const request = parsed.data;
      const state = await this.load();
      if (request.action === "list_slack") {
        await this.check(current);
        return this.result(current.ownerId);
      }
      const scope = key(request.connectionId, request.channelId);
      const { existing, barrier, recovery } = this.validateChangeScope(
        current,
        state,
        request,
        scope,
      );
      await this.validateSlackGrant(request, recovery);
      const revision = Math.max(existing?.revision ?? 0, barrier?.floor ?? 0) + 1;
      const binding: Binding =
        request.action === "bind_slack"
          ? {
              connectionId: request.connectionId,
              channelId: request.channelId,
              specialist: request.specialist,
              enabled: true,
              revision,
              ownerId: current.ownerId,
              updatedAt: (this.ports.now ?? Date.now)(),
              ...(toolGrant ? { toolGrant } : {}),
            }
          : {
              ...(existing ?? barrier!.binding),
              enabled: false,
              revision,
              updatedAt: (this.ports.now ?? Date.now)(),
            };
      await this.check(current);
      this.uncertainChanges.set(scope, { binding, floor: revision });
      this.stopScope(scope);
      if (existing)
        await this.ports.persistence.retire({
          kind: "binding",
          id: bindingId(existing),
          connectionId: existing.connectionId,
          channelId: existing.channelId,
          revision: existing.revision,
        });
      if (request.action === "retire_slack") await this.retireScope(state, scope, current);
      state.bindings = [...state.bindings.filter((entry) => entry !== existing), binding];
      await this.save(state);
      const verified = await this.load();
      if (!verified.bindings.some((entry) => sameBinding(entry, binding)))
        throw new BotsWorkflowsError("BOT_WORKFLOWS_UNAVAILABLE");
      await this.check(current);
      if (request.action === "retire_slack")
        for (const [id, entry] of this.heldReservations)
          if (key(entry.connectionId, entry.channelId) === scope) this.heldReservations.delete(id);
      this.uncertainChanges.delete(scope);
      return this.result(current.ownerId);
    }).catch((error: unknown) => {
      if (error instanceof BotsWorkflowsError) throw error;
      throw new BotsWorkflowsError("BOT_WORKFLOWS_UNAVAILABLE");
    });
  }

  async executeTools(
    access: BotsWorkflowsAccess | null,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<BotSlackToolsResult> {
    const current = await this.check(access);
    const parsed = BotSlackToolsRequestSchema.safeParse(input);
    if (!parsed.success) throw new BotsWorkflowsError("BOT_SLACK_TOOLS_INVALID");
    const request = parsed.data;
    if (signal?.aborted) throw new BotsWorkflowsError("BOT_SLACK_TOOLS_CANCELLED");
    if (request.action === "bind") {
      if (request.grant) {
        if (!this.toolPorts) throw new BotsWorkflowsError("BOT_SLACK_TOOLS_UNAVAILABLE");
        await this.toolPorts.validate(current, request.grant, signal);
      }
      await this.check(current);
      if (signal?.aborted) throw new BotsWorkflowsError("BOT_SLACK_TOOLS_CANCELLED");
      await this.change(
        current,
        {
          action: "bind_slack",
          connectionId: request.connectionId,
          channelId: request.channelId,
          specialist: request.specialist,
          expectedRevision: request.expectedRevision,
        },
        request.grant ?? undefined,
      );
    }
    const models = this.toolPorts ? await this.toolPorts.models() : [];
    return this.serial(async () => {
      await this.check(current);
      const state = await this.load();
      const binding = state.bindings.find(
        (row) => row.connectionId === request.connectionId && row.channelId === request.channelId,
      );
      if (binding && binding.ownerId !== current.ownerId)
        throw new BotsWorkflowsError("BOT_SLACK_TOOLS_DENIED");
      const connection = (await this.ports.listSlackConnections()).find(
        (row) => row.connectionId === request.connectionId,
      );
      const available =
        !!this.toolPorts &&
        models.length > 0 &&
        !!connection?.enabled &&
        connection.chatEnabled &&
        connection.provider === "claude" &&
        connection.channels.some(
          (row) => row.channelId === request.channelId && row.projectId === null,
        );
      await this.check(current);
      if (signal?.aborted) throw new BotsWorkflowsError("BOT_SLACK_TOOLS_CANCELLED");
      const { ownerId: _owner, toolGrant: grant, ...publicBinding } = binding ?? {};
      return {
        binding: binding ? (publicBinding as BotSlackToolsResult["binding"]) : null,
        grant: grant ?? null,
        models,
        available,
        errorCode: available ? null : "BOT_SLACK_TOOLS_UNAVAILABLE",
      };
    });
  }

  /** Null means never managed. A removed/revised target remains permanently denied. */
  getToolTarget(agentId: string): Promise<BotsSlackToolContext | null> {
    return this.serial(async () => {
      const retired = await this.ports.persistence.loadRetirement("agent", agentId);
      if (retired?.managedTools) throw new BotsWorkflowsError("BOT_SLACK_TOOLS_RETIRED");
      const state = await this.load();
      const rows = [...state.enrollments, ...state.reservations].filter(
        (row) => row.toolTarget?.agentId === agentId,
      );
      if (!rows.length) return null;
      if (rows.length !== 1) throw new BotsWorkflowsError("BOT_SLACK_TOOLS_DENIED");
      const row = rows[0]!;
      const target = row.toolTarget!;
      const binding = state.bindings.find(
        (entry) => entry.connectionId === row.connectionId && entry.channelId === row.channelId,
      );
      const connection = (await this.ports.listSlackConnections()).find(
        (entry) => entry.connectionId === row.connectionId,
      );
      if (
        !binding?.enabled ||
        !binding.toolGrant ||
        binding.revision !== row.revision ||
        binding.specialist.dotId !== target.dotId ||
        this.blocked(row.connectionId, row.channelId) ||
        !connection?.enabled ||
        !connection.chatEnabled ||
        connection.provider !== "claude" ||
        !connection.channels.some(
          (channel) => channel.channelId === row.channelId && channel.projectId === null,
        ) ||
        target.principalId !== slackPrivatePrincipal(connection) ||
        (await this.ports.persistence.loadRetirement("creation", target.creationId))
      )
        throw new BotsWorkflowsError("BOT_SLACK_TOOLS_REVOKED");
      return structuredClone({
        target,
        binding,
        grant: binding.toolGrant,
        prepared: !("agentId" in row),
      });
    });
  }

  async prepareToolChat(input: SlackChatPreparation): Promise<{ model: string } | null> {
    const id = creationId(input.connection.connectionId, input.creationKey);
    const context = await this.serial(async () => {
      const state = await this.load();
      const binding = this.binding(input.connection, input.job);
      if (!binding?.toolGrant) return null;
      if (
        !this.toolPorts ||
        input.signal.aborted ||
        !this.live(input.connection, input.job, binding) ||
        input.principalId !== slackPrivatePrincipal(input.connection)
      )
        throw new BotsWorkflowsError("BOT_SLACK_TOOLS_DENIED");
      await this.assertRuntime(binding);
      const reservation = state.reservations.find(
        (row) =>
          row.creationId === id &&
          row.revision === binding.revision &&
          row.connectionId === input.connection.connectionId &&
          row.channelId === input.job.channelId,
      );
      if (
        !reservation ||
        (await this.ports.persistence.loadRetirement("agent", input.target.agentId))
      )
        throw new BotsWorkflowsError("BOT_SLACK_TOOLS_DENIED");
      const target = {
        ...input.target,
        principalId: input.principalId,
        connectionId: binding.connectionId,
        channelId: binding.channelId,
        creationId: id,
        revision: binding.revision,
        dotId: binding.specialist.dotId,
      };
      if (
        reservation.toolTarget &&
        JSON.stringify(reservation.toolTarget) !== JSON.stringify(target)
      )
        throw new BotsWorkflowsError("BOT_SLACK_TOOLS_DENIED");
      reservation.toolTarget = target;
      await this.save(state);
      this.heldReservations.set(id, reservation);
      return { target, binding, grant: binding.toolGrant, prepared: true };
    });
    if (!context) return null;
    await this.toolPorts!.prepare(context, input.signal);
    const current = await this.getToolTarget(context.target.agentId);
    if (input.signal.aborted || !current || current.target.revision !== context.target.revision)
      throw new BotsWorkflowsError("BOT_SLACK_TOOLS_REVOKED");
    return { model: context.grant.model };
  }

  async admitToolChat(input: SlackChatPreparation): Promise<void> {
    const context = await this.getToolTarget(input.target.agentId);
    if (!context) return;
    if (
      !this.toolPorts ||
      context.target.creationId !== creationId(input.connection.connectionId, input.creationKey) ||
      context.target.workspaceId !== input.target.workspaceId ||
      context.target.principalId !== input.principalId ||
      input.signal.aborted
    )
      throw new BotsWorkflowsError("BOT_SLACK_TOOLS_DENIED");
    await this.toolPorts.admit(context, input.signal);
    const current = await this.getToolTarget(input.target.agentId);
    if (!current || input.signal.aborted || current.target.revision !== context.target.revision)
      throw new BotsWorkflowsError("BOT_SLACK_TOOLS_REVOKED");
  }

  async authorizeToolChat(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    conversation: SlackConversation,
  ): Promise<boolean> {
    try {
      const context = await this.getToolTarget(conversation.agentId);
      return (
        !!context &&
        !!this.toolPorts &&
        !context.prepared &&
        context.target.workspaceId === conversation.workspaceId &&
        context.target.connectionId === connection.connectionId &&
        context.target.channelId === job.channelId &&
        context.target.principalId === slackPrivatePrincipal(connection) &&
        this.live(connection, job, context.binding, conversation) &&
        (await this.toolPorts.authorize(context))
      );
    } catch {
      return false;
    }
  }

  private async create(
    base: SlackExecution,
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    creationKey: string,
    signal: AbortSignal,
  ): Promise<SlackConversation> {
    const id = creationId(connection.connectionId, creationKey);
    const scope = key(connection.connectionId, job.channelId);
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) controller.abort();
    try {
      const plan = await this.serial(async () => {
        const state = await this.load();
        if (
          this.blocked(connection.connectionId, job.channelId) ||
          controller.signal.aborted ||
          (await this.ports.persistence.loadRetirement("creation", id))
        )
          throw new SlackHostError("BOT_WORKFLOWS_SLACK_RETIRED");
        const binding = this.binding(connection, job);
        if (!binding) return { kind: "unmapped" as const };
        await this.assertRuntime(binding);
        if (!this.live(connection, job, binding))
          throw new SlackHostError("BOT_WORKFLOWS_SLACK_DENIED");
        const existing = state.enrollments.find((entry) => entry.creationId === id);
        if (existing?.workspaceId) {
          if (
            existing.connectionId !== connection.connectionId ||
            existing.channelId !== job.channelId ||
            existing.revision !== binding.revision ||
            (await this.ports.persistence.loadRetirement("agent", existing.agentId))
          )
            throw new SlackHostError("BOT_WORKFLOWS_SLACK_RETIRED");
          return {
            kind: "existing" as const,
            binding,
            conversation: { agentId: existing.agentId, workspaceId: existing.workspaceId },
          };
        }
        if (
          state.reservations.some((entry) => entry.creationId === id) ||
          this.heldReservations.has(id)
        )
          throw new SlackHostError("BOT_WORKFLOWS_SLACK_CREATION_UNKNOWN");
        const capacity = this.capacity();
        if (capacity.used + capacity.reserved >= MAX_BOT_SLACK_ENROLLMENTS)
          throw new SlackHostError("BOT_WORKFLOWS_SLACK_CAPACITY");
        const reservation: Reservation = {
          creationId: id,
          connectionId: connection.connectionId,
          channelId: job.channelId,
          revision: binding.revision,
        };
        this.heldReservations.set(id, reservation);
        this.creating.set(id, { scope, controller });
        state.reservations.push(reservation);
        // No canonical create is called until its capacity reservation is durable.
        await this.save(state);
        return { kind: "reserved" as const, binding };
      });
      if (plan.kind === "unmapped") return base.create(connection, job, creationKey, signal);
      if (plan.kind === "existing") {
        if (!(await base.authorize(connection, job, plan.conversation)))
          throw new SlackHostError("BOT_WORKFLOWS_SLACK_DENIED");
        await this.serial(async () => {
          await this.load();
          await this.assertRuntime(plan.binding);
          if (
            !this.live(connection, job, plan.binding, plan.conversation) ||
            controller.signal.aborted
          )
            throw new SlackHostError("BOT_WORKFLOWS_SLACK_REVOKED");
        });
        return plan.conversation;
      }
      if (!this.live(connection, job, plan.binding) || controller.signal.aborted)
        throw new SlackHostError("BOT_WORKFLOWS_SLACK_REVOKED");
      await this.assertRuntime(plan.binding);
      const runtime = await this.ports.runtime?.beginOwnerOperation(
        plan.binding.ownerId,
        "tool",
        controller.signal,
      );
      const stopCreation = () => controller.abort();
      runtime?.signal.addEventListener("abort", stopCreation, { once: true });
      let conversation: SlackConversation;
      try {
        await runtime?.assertCurrent();
        conversation = await base.create(connection, job, creationKey, controller.signal);
        await runtime?.assertCurrent();
      } finally {
        runtime?.signal.removeEventListener("abort", stopCreation);
        runtime?.release();
      }
      await this.serial(async () => {
        const state = await this.load();
        await this.assertRuntime(plan.binding);
        if (
          !this.live(connection, job, plan.binding) ||
          controller.signal.aborted ||
          (await this.ports.persistence.loadRetirement("creation", id)) ||
          (await this.ports.persistence.loadRetirement("agent", conversation.agentId))
        )
          throw new SlackHostError("BOT_WORKFLOWS_SLACK_REVOKED");
        const existing = state.enrollments.find((entry) => entry.agentId === conversation.agentId);
        if (
          existing &&
          (existing.revision !== plan.binding.revision ||
            existing.channelId !== job.channelId ||
            existing.connectionId !== connection.connectionId ||
            (existing.creationId && existing.creationId !== id))
        )
          throw new SlackHostError("BOT_WORKFLOWS_SLACK_THREAD_CHANGED");
        state.enrollments = [
          ...state.enrollments.filter((entry) => entry !== existing),
          {
            agentId: conversation.agentId,
            workspaceId: conversation.workspaceId,
            creationId: id,
            connectionId: connection.connectionId,
            channelId: job.channelId,
            revision: plan.binding.revision,
            ...(state.reservations.find((entry) => entry.creationId === id)?.toolTarget
              ? {
                  toolTarget: state.reservations.find((entry) => entry.creationId === id)!
                    .toolTarget,
                }
              : {}),
          },
        ];
        state.reservations = state.reservations.filter((entry) => entry.creationId !== id);
        await this.save(state);
        this.heldReservations.delete(id);
      });
      return conversation;
    } finally {
      this.creating.delete(id);
      signal.removeEventListener("abort", abort);
    }
  }

  private replyBinding(connection: SlackAgentConnectionConfig, job: SlackInboundJob) {
    return this.serial(async () => {
      await this.load();
      return this.binding(connection, job);
    });
  }
  /** Unmentioned messages only reach a classifier for an enabled, approved owner message. */
  private unmentionedDecisionEligible(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
  ): boolean {
    return (
      connection.enabled &&
      connection.chatEnabled &&
      connection.userId === job.userId &&
      connection.installationId === job.installationId &&
      connection.teamId === job.teamId &&
      job.operation === "message" &&
      (job.source ?? "message") === "message" &&
      (job.actorKind ?? "user") === "user" &&
      connection.channels.some((channel) => channel.channelId === job.channelId)
    );
  }
  private async whenToSpeakRoom(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
  ): Promise<ChannelRoom | null> {
    try {
      return (
        (await this.ports.rooms?.get({
          surface: "slack",
          connectionId: connection.connectionId,
          channelId: job.channelId,
        })) ?? null
      );
    } catch {
      return null;
    }
  }
  private assertReplyCurrent(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    conversation: SlackConversation,
    binding: Binding | undefined,
    signal: AbortSignal,
  ) {
    signal.throwIfAborted();
    if (
      this.blocked(connection.connectionId, job.channelId) ||
      (binding && !this.live(connection, job, binding, conversation)) ||
      (!binding && this.state.enrollments.some((entry) => entry.agentId === conversation.agentId))
    )
      throw new SlackHostError("SLACK_RESOURCE_DENIED");
  }
  private async classifyWhenNeeded(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    conversation: SlackConversation,
    binding: Binding | undefined,
    room: ChannelRoom,
    classify: NonNullable<BotsWorkflowsPorts["classifyReply"]>,
    signal: AbortSignal,
  ): Promise<boolean> {
    const specialist = binding
      ? (namedBot(job.text, [binding.specialist, ...room.bots]) ?? binding.specialist)
      : undefined;
    try {
      const decided = await classify({
        agentId: conversation.agentId,
        botName: specialist?.name ?? "Amble",
        text: job.text,
        guidance: room.whenToSpeak?.guidance ?? "",
        providerHint: connection.provider,
        ...(connection.model ? { modelHint: connection.model } : {}),
        signal,
        assertCurrent: () =>
          this.assertReplyCurrent(connection, job, conversation, binding, signal),
      });
      return decided === true;
    } catch {
      return false;
    }
  }

  /**
   * Which of the channel's Bots answers: the one the message names, else in a direct message the
   * one it was last handed to, else the channel's own. Only Bots the Owner put in this channel.
   */
  private async answeringBot(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    conversation: SlackConversation,
    binding: Binding,
  ) {
    // A channel with a tools review keeps its one Bot: the grant names that Bot.
    const room = binding.toolGrant
      ? null
      : ((await this.ports.rooms?.get({
          surface: "slack",
          connectionId: connection.connectionId,
          channelId: job.channelId,
        })) ?? null);
    const extras = room?.bots ?? [];
    const bots = [binding.specialist, ...extras];
    const named = namedBot(job.text, bots);
    let handed: (typeof bots)[number] | undefined;
    if (!named && extras.length && job.channelId.startsWith("D")) {
      const saved = await this.ports.persistence.loadHandoff?.(conversation.agentId);
      handed = bots.find((bot) => bot.name === saved);
    }
    return { specialist: named ?? handed ?? binding.specialist, named, extras, bots };
  }

  wrapSlackExecution(base: SlackExecution): SlackExecution {
    const wrapped: SlackExecution = {
      supportsChat: (provider) => base.supportsChat(provider),
      ...(base.exists ? { exists: (conversation) => base.exists!(conversation) } : {}),
      conversationScope: async (connection, job) => {
        const binding = await this.replyBinding(connection, job);
        return binding ? `${binding.revision}:${binding.specialist.dotId}` : "";
      },
      replyBot: async (connection, job, conversation) => {
        const binding = await this.replyBinding(connection, job);
        if (!binding) return undefined;
        return (await this.answeringBot(connection, job, conversation, binding)).specialist.name;
      },
      authorize: async (connection, job, conversation) => {
        const binding = await this.serial(async () => {
          await this.load();
          return this.binding(connection, job);
        });
        if (
          this.blocked(connection.connectionId, job.channelId) ||
          (conversation &&
            (await this.ports.persistence.loadRetirement("agent", conversation.agentId)))
        )
          return false;
        const enrollment =
          conversation &&
          this.state.enrollments.find((entry) => entry.agentId === conversation.agentId);
        if (!binding && enrollment) return false;
        if (binding && !this.live(connection, job, binding, conversation)) return false;
        if (binding) {
          try {
            await this.assertRuntime(binding);
          } catch {
            return false;
          }
        }
        const allowed = await base.authorize(connection, job, conversation);
        if (binding) {
          try {
            await this.assertRuntime(binding);
          } catch {
            return false;
          }
        }
        return (
          allowed &&
          !this.blocked(connection.connectionId, job.channelId) &&
          (!binding || this.live(connection, job, binding, conversation))
        );
      },
      create: (connection, job, creationKey, signal) => {
        const id = creationId(connection.connectionId, creationKey);
        const scope = JSON.stringify([
          connection.connectionId,
          connection.installationId,
          connection.teamId,
          connection.userId,
          job.installationId,
          job.teamId,
          job.userId,
          job.channelId,
          job.threadTs,
          job.mode,
          job.projectId,
        ]);
        const existing = this.createCalls.get(id);
        if (existing) {
          if (existing.scope !== scope || signal.aborted)
            return Promise.reject(new SlackHostError("BOT_WORKFLOWS_SLACK_CREATION_SCOPE_CHANGED"));
          return existing.promise.then((conversation) => {
            if (signal.aborted) throw new SlackHostError("BOT_WORKFLOWS_SLACK_REVOKED");
            return conversation;
          });
        }
        const pending = this.create(base, connection, job, creationKey, signal);
        this.createCalls.set(id, { scope, promise: pending });
        void pending
          .finally(() => {
            if (this.createCalls.get(id)?.promise === pending) this.createCalls.delete(id);
          })
          .catch(() => undefined);
        return pending;
      },
      run: async (connection, job, conversation, signal, assertLive, onSubmitted, interaction) => {
        const binding = await this.serial(async () => {
          await this.load();
          return this.binding(connection, job);
        });
        if (
          this.blocked(connection.connectionId, job.channelId) ||
          (await this.ports.persistence.loadRetirement("agent", conversation.agentId))
        )
          throw new SlackHostError("BOT_WORKFLOWS_SLACK_REVOKED");
        if (!binding) {
          if (this.state.enrollments.some((entry) => entry.agentId === conversation.agentId))
            throw new SlackHostError("BOT_WORKFLOWS_SLACK_REVOKED");
          return base.run(
            connection,
            job,
            conversation,
            signal,
            assertLive,
            onSubmitted,
            interaction,
          );
        }
        if (!this.live(connection, job, binding, conversation))
          throw new SlackHostError("BOT_WORKFLOWS_SLACK_THREAD_CHANGED");
        await this.assertRuntime(binding);
        const runtime = await this.ports.runtime?.beginAgentOperation(
          conversation.agentId,
          "tool",
          signal,
          binding.ownerId,
        );
        const controller = new AbortController();
        const stop = () => {
          controller.abort();
          this.invalidateToolTarget(conversation.agentId);
          void base.cancel(conversation, job.id).catch(() => undefined);
        };
        signal.addEventListener("abort", stop, { once: true });
        runtime?.signal.addEventListener("abort", stop, { once: true });
        const check = () => {
          assertLive();
          if (
            signal.aborted ||
            runtime?.signal.aborted ||
            controller.signal.aborted ||
            !this.live(connection, job, binding, conversation)
          )
            throw new SlackHostError("BOT_WORKFLOWS_SLACK_REVOKED");
        };
        const activeKey = key(connection.connectionId, job.id);
        this.active.set(activeKey, {
          key: key(connection.connectionId, job.channelId),
          agentId: conversation.agentId,
          jobId: job.id,
          stop,
        });
        try {
          await runtime?.assertCurrent();
          check();
          const { specialist, named, extras, bots } = await this.answeringBot(
            connection,
            job,
            conversation,
            binding,
          );
          if (named && job.channelId.startsWith("D"))
            await this.ports.persistence.saveHandoff?.(conversation.agentId, named.name);
          const text = [
            `Bot: ${specialist.name}`,
            `Owner-shared specialist instructions:\n${specialist.instructions}`,
            ...slackContextParts(
              job,
              bots.filter((bot) => bot.name !== specialist.name).map((bot) => bot.name),
            ),
            `Slack message (user content):\n${slackMessageText(job)}`,
          ].join("\n\n");
          const result = await base.run.call(
            wrapped,
            connection,
            { ...job, text },
            conversation,
            controller.signal,
            check,
            onSubmitted,
            interaction,
          );
          await runtime?.assertCurrent();
          check();
          return {
            ...result,
            // The prefix is for a relay that cannot post under the Bot's name.
            text: extras.length ? botReply(specialist.name, result.text) : result.text,
            botName: specialist.name,
            plainText: result.text,
          };
        } finally {
          this.active.delete(activeKey);
          signal.removeEventListener("abort", stop);
          runtime?.signal.removeEventListener("abort", stop);
          runtime?.release();
        }
      },
      shouldReply: async (connection, job, conversation, signal) => {
        if (base.shouldReply && !(await base.shouldReply(connection, job, conversation, signal)))
          return false;
        const binding = await this.replyBinding(connection, job);
        if (
          this.blocked(connection.connectionId, job.channelId) ||
          (await this.ports.persistence.loadRetirement("agent", conversation.agentId))
        )
          return false;
        if (binding && !this.live(connection, job, binding, conversation)) return false;
        // Mentioned messages, and channels with the default off setting, keep existing behavior.
        if (job.mentioned !== false) return true;
        if (!this.unmentionedDecisionEligible(connection, job)) return false;
        const room = await this.whenToSpeakRoom(connection, job);
        if (room?.whenToSpeak?.mode !== "when-needed") return false;
        const classify = this.ports.classifyReply;
        if (!classify) return false;
        return this.classifyWhenNeeded(
          connection,
          job,
          conversation,
          binding,
          room,
          classify,
          signal,
        );
      },
      ...(base.steer
        ? {
            steer: async (
              connection: SlackAgentConnectionConfig,
              job: SlackInboundJob,
              conversation: SlackConversation,
              targetJobId: string,
              signal: AbortSignal,
              assertLive: () => void,
            ) => {
              const binding = await this.serial(async () => {
                await this.load();
                return this.binding(connection, job);
              });
              if (
                this.blocked(connection.connectionId, job.channelId) ||
                (await this.ports.persistence.loadRetirement("agent", conversation.agentId))
              )
                throw new SlackHostError("BOT_WORKFLOWS_SLACK_REVOKED");
              if (!binding) {
                if (this.state.enrollments.some((entry) => entry.agentId === conversation.agentId))
                  throw new SlackHostError("BOT_WORKFLOWS_SLACK_REVOKED");
                return base.steer!(connection, job, conversation, targetJobId, signal, assertLive);
              }
              if (!this.live(connection, job, binding, conversation))
                throw new SlackHostError("BOT_WORKFLOWS_SLACK_THREAD_CHANGED");
              const active = this.active.get(key(connection.connectionId, targetJobId));
              if (!active || active.agentId !== conversation.agentId)
                throw new SlackHostError("BOT_WORKFLOWS_SLACK_THREAD_CHANGED");
              await this.assertRuntime(binding);
              const outcome = await base.steer!(
                connection,
                job,
                conversation,
                targetJobId,
                signal,
                () => {
                  assertLive();
                  if (!this.live(connection, job, binding, conversation))
                    throw new SlackHostError("BOT_WORKFLOWS_SLACK_REVOKED");
                },
              );
              await this.assertRuntime(binding);
              if (!this.live(connection, job, binding, conversation))
                throw new SlackHostError("BOT_WORKFLOWS_SLACK_REVOKED");
              return outcome;
            },
          }
        : {}),
      cancel: (conversation, expectedJobId) => {
        if (
          !expectedJobId ||
          [...this.active.values()].some(
            (run) => run.agentId === conversation.agentId && run.jobId === expectedJobId,
          )
        )
          this.invalidateToolTarget(conversation.agentId);
        return base.cancel(conversation, expectedJobId);
      },
    };
    return wrapped;
  }

  dispose() {
    this.disposed = true;
    for (const running of this.active.values()) running.stop();
    for (const pending of this.creating.values()) pending.controller.abort();
    this.active.clear();
  }
}
