import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import {
  RuleContextSchema,
  RuleAcknowledgementSchema,
  ruleResultEligible,
  ruleResultFingerprint,
  ruleAcknowledgementDigest,
  ruleActionPinned,
  type StoredRuleCheck,
  type BotsConnectionRuleCheckIdentity,
  type BotsConnectionRuleCheckResult,
  type BotsConnectionRuleCheckAcknowledgement,
} from "./rule-checks.js";
import type { BotsRunBinding } from "../run-audit/contracts.js";
import {
  classifyBotsActionKind,
  evaluateBotApproval,
  isBotsReadActionName,
  offeredAnswers,
  standingAllowed,
  type BotsActionKind,
} from "../approval-order/index.js";
import {
  BotsAccessPolicySchema,
  botsAccessAsks,
  botsAccessAsksKind,
  defaultBotsAccessPolicy,
  type BotsAccessPolicy,
} from "./access-policy.js";
import { botsSchemaHash, BotsStandingError, type BotsStandingScope } from "./standing.js";
import { isAmbleMcpServerName } from "@getpaseo/protocol/tool-name-normalization";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import {
  BotConnectionEnrollmentSchema,
  BotConnectionTargetSchema,
  BotConnectionsRequestSchema,
  BotAccessRequestSchema,
  type BotAccessRequest,
  type BotAccessResult,
  type BotAskKindsResult,
  type BotAskKind,
  type BotAccessSnapshot,
  type BotConnectionMode,
  BotConnectionMonitorSourceSchema,
  type BotConnectionAction,
  type BotConnectionBinding,
  type BotConnectionEnrollment,
  type BotConnectionSnapshot,
  type BotConnectionTarget,
  type BotConnectionsRequest,
  type BotConnectionsResult,
  type BotConnectionMonitorSource,
  type BotConnectionMonitorOperation,
} from "@getpaseo/protocol/bot-connections";
import {
  assertBotsToolArguments,
  callBotsHttpTool,
  containsBotsSecret,
  redactBotsSecrets,
  botsJson,
  discoverBotsHttpSources,
  readBotsHttpResource,
  botsMcpCapabilities,
} from "../../../../integrations/bot-mcp/index.js";
import {
  BotsConnectionsError,
  BotsConnectionsPlanError,
  BotsConnectionsStateSchema,
  type BotsConnectionsAccess,
  type BotsConnectionsCode,
  type BotsConnectionsPorts,
  type BotsConnectionsReservationAccess,
  type BotsConnectionsState,
  type StoredCatalog,
  type BotsConnectionMonitorContext,
  type BotsConnectionMonitorEffectState,
  type BotsConnectionMonitorSourceGuard,
  type BotsConnectionRuleGateway,
} from "./contracts.js";
import { ambleGatesOff } from "../../../safety/amble-permissions/index.js";

const TTL = 60 * 60 * 1000;
function fail(code: BotsConnectionsCode): never {
  throw new BotsConnectionsError(code);
}
const validateArguments = (schema: string, args: Record<string, unknown>) => {
  try {
    assertBotsToolArguments(schema, args);
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    fail(
      code === "BOT_CONNECTIONS_INVALID" || code === "BOT_CONNECTIONS_LIMIT"
        ? code
        : "BOT_CONNECTIONS_UNSUPPORTED",
    );
  }
};
const sameTarget = (a: BotConnectionTarget, b: BotConnectionTarget) =>
  a.agentId === b.agentId && a.dotId === b.dotId && a.workspaceId === b.workspaceId;
const hash = (input: unknown) => createHash("sha256").update(botsJson(input, 100000)).digest("hex");
const frozen = (row: BotConnectionAction) => ({
  id: row.id,
  sequence: row.sequence,
  target: row.target,
  requestedBy: row.requestedBy,
  serverName: row.serverName,
  toolName: row.toolName,
  pageBindingRevision: row.pageBindingRevision,
  bindingRevision: row.bindingRevision,
  globalRevision: row.globalRevision,
  specialistRevision: row.specialistRevision,
  catalogRevision: row.catalogRevision,
  configRevision: row.configRevision,
  requiresApproval: row.requiresApproval,
  inputSchema: row.inputSchema,
  arguments: row.arguments,
  createdAt: row.createdAt,
  expiresAt: row.expiresAt,
  ...(row.resourceUri ? { resourceUri: row.resourceUri } : {}),
  ...(row.monitorEffect ? { monitorEffect: row.monitorEffect } : {}),
});
const summary = ({
  id,
  sequence,
  digest,
  serverName,
  toolName,
  status,
  createdAt,
  expiresAt,
}: BotConnectionAction) => ({
  id,
  sequence,
  digest,
  serverName,
  toolName,
  status,
  createdAt,
  expiresAt,
});
/**
 * Ask-first, unless the Owner turned it off. A tool recognized as paying, deleting, sending,
 * sharing, posting or changing a credential asks whatever that switch says (owner decision
 * 2026-11-25). The classifier only adds asking.
 */
const needsApproval = (tool: {
  name?: string;
  requiresApproval: boolean;
  approvalReviewed?: boolean;
}) => {
  const kind = tool.name ? classifyBotsActionKind(tool.name) : "other";
  const gated =
    evaluateBotApproval({
      surface: "connection",
      kind,
      host: null,
      deniedByPolicy: false,
      standing: null,
      defaultAsk: tool.requiresApproval || tool.approvalReviewed !== true,
      ownerCanAnswer: true,
      standingAvailable: true,
    }).outcome !== "allow";
  // A credential an app's own tool rotates asks like the other kinds, even when Ask-first is off.
  return gated || kind === "credential_change";
};
const catalogView = ({ dotId: _dot, tools, ...catalog }: StoredCatalog, ownerOnly: boolean) => ({
  ...catalog,
  tools: tools.map(({ inputSchema: _schema, approvalReviewed: _reviewed, ...tool }) => ({
    ...tool,
    requiresApproval: ownerOnly || needsApproval({ ...tool, approvalReviewed: _reviewed }),
  })),
});
async function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new BotsConnectionsError("BOT_CONNECTIONS_UNKNOWN"));
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    void operation.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

/** Drop-only launch composition BEFORE reserved Amble gateway injection. No registry mutation. */
export function filterBotsManagedMcpServers<T>(
  servers: Record<string, T> | undefined,
  managed: boolean,
): Record<string, T> | undefined {
  if (!managed || !servers) return servers;
  // Root calls this before injecting its authoritative reserved gateway, so remove *all* supplied entries.
  return {};
}

/** One host service/writer owns this store. External calls never hold the metadata lock. */
function assertCatalogSchema(inputSchema: string) {
  // Compile without requiring an arbitrary empty example to satisfy required fields.
  try {
    assertBotsToolArguments(inputSchema, {});
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "BOT_CONNECTIONS_INVALID") throw error;
  }
}
function discoveredCatalogTools(
  discovered: Awaited<ReturnType<NonNullable<BotsConnectionsPorts["discover"]>>>,
  previous: StoredCatalog | undefined,
  config: Parameters<typeof containsBotsSecret>[1],
): { tools: StoredCatalog["tools"]; partial: boolean } {
  const tools: StoredCatalog["tools"] = [];
  let partial = discovered.partial;
  let bytes = 0;
  for (const item of discovered.tools.slice(0, 128)) {
    try {
      if (
        !/^[A-Za-z0-9_.-]{1,100}$/.test(item.name) ||
        item.name === "__resource_read" ||
        tools.some((row) => row.name === item.name)
      )
        throw new Error("invalid name");
      const inputSchema = botsJson(item.inputSchema, 32768);
      assertCatalogSchema(inputSchema);
      const title = (item.title ?? item.name).slice(0, 160);
      const description = (item.description ?? "").slice(0, 1000);
      if (
        containsBotsSecret(JSON.stringify([item.name, title, description, inputSchema]), config) ||
        bytes + Buffer.byteLength(inputSchema) > 256 * 1024
      )
        throw new Error("limited");
      bytes += Buffer.byteLength(inputSchema);
      const prior = previous?.tools.find((row) => row.name === item.name);
      const readOnlyHint = item.annotations?.readOnlyHint === true;
      tools.push({
        name: item.name,
        title,
        description,
        readOnlyHint,
        enabled: prior?.enabled ?? true,
        requiresApproval: prior?.requiresApproval ?? true,
        approvalReviewed: prior?.approvalReviewed === true,
        inputSchema,
      });
    } catch {
      partial = true;
    }
  }
  partial ||= discovered.tools.length > 128;
  return { tools, partial };
}
function discoveredCatalogResources(
  discovered: Awaited<ReturnType<NonNullable<BotsConnectionsPorts["discover"]>>>,
  previous: StoredCatalog | undefined,
  config: Parameters<typeof containsBotsSecret>[1],
) {
  const resources: NonNullable<StoredCatalog["resources"]> = [];
  let partial = false;
  for (const item of (discovered.resources ?? []).slice(0, 128)) {
    if (
      !item.uri ||
      item.uri.length > 2048 ||
      containsBotsSecret(JSON.stringify(item), config) ||
      resources.some((row) => row.uri === item.uri)
    ) {
      partial = true;
      continue;
    }
    resources.push({
      uri: item.uri,
      name: item.name.slice(0, 160),
      ...(item.mimeType ? { mimeType: item.mimeType.slice(0, 160) } : {}),
      enabled: previous?.resources?.find((row) => row.uri === item.uri)?.enabled ?? false,
    });
  }
  return { resources, partial: partial || (discovered.resources?.length ?? 0) > 128 };
}
function monitorReceiptGuard(state: BotsConnectionsState) {
  const floors = new Map(state.monitorCursors.map((cursor) => [cursor.id, cursor.nextSequence]));
  const seen = new Set<string>();
  return (action: BotConnectionAction) => {
    if (!action.monitorEffect) return;
    const key = JSON.stringify([
      action.monitorEffect.responsibilityId,
      action.monitorEffect.sequence,
    ]);
    if (
      (floors.get(action.monitorEffect.responsibilityId) ?? -1) <= action.monitorEffect.sequence ||
      seen.has(key)
    )
      fail("BOT_CONNECTIONS_UNAVAILABLE");
    seen.add(key);
  };
}
function monitorEffectFor(
  monitor: BotsConnectionMonitorContext | undefined,
  source: BotConnectionMonitorSource | undefined,
  sequence: number | undefined,
) {
  const effect =
    monitor && source
      ? {
          responsibilityId: monitor.responsibilityId,
          revision: monitor.revision,
          wakeId: monitor.wakeId,
          sequence: sequence ?? 0,
          sourceSeal: source.seal,
        }
      : undefined;
  if (effect && (!sequence || !Number.isSafeInteger(sequence))) fail("BOT_CONNECTIONS_INVALID");
  if (!monitor && sequence !== undefined) fail("BOT_CONNECTIONS_DENIED");
  return effect;
}
interface ValidatedMonitorSource {
  source: BotConnectionMonitorSource;
  context: BotsConnectionMonitorContext;
}
type ConnectionSettingsRequest = Extract<
  BotConnectionsRequest,
  {
    action:
      | "set_global"
      | "set_specialist"
      | "rebind_agent"
      | "set_server"
      | "set_tool"
      | "set_resource";
  }
>;
function isSettingsRequest(request: BotConnectionsRequest): request is ConnectionSettingsRequest {
  return [
    "set_global",
    "set_specialist",
    "rebind_agent",
    "set_server",
    "set_tool",
    "set_resource",
  ].includes(request.action);
}

export class BotsConnectionsService implements BotsConnectionRuleGateway {
  private tail: Promise<unknown> = Promise.resolve();
  private disposed = false;
  // An opaque generation cannot wrap or become valid again after a later write.
  private metadataGeneration = Symbol();
  private active = new Map<string, { agentId: string; controller: AbortController }>();
  private now: () => number;
  constructor(private readonly ports: BotsConnectionsPorts) {
    this.now = ports.now ?? Date.now;
  }
  private serial<T>(run: () => Promise<T>): Promise<T> {
    const result = this.tail.then(run);
    this.tail = result.catch(() => undefined);
    return result;
  }
  private async check(access: BotsConnectionsAccess, signal?: AbortSignal) {
    if (
      !access ||
      this.disposed ||
      signal?.aborted ||
      access.ownerId !== "owner" ||
      !access.callerId ||
      access.callerId.length > 240 ||
      (access.actor !== "owner" && access.actor !== "agent") ||
      (access.actor === "agent" && (!access.agentId || access.callerId !== access.agentId)) ||
      !(await access.authorize())
    )
      fail("BOT_CONNECTIONS_DENIED");
    if (signal?.aborted) fail("BOT_CONNECTIONS_DENIED");
    await this.checkMonitor(access);
  }
  private async checkMonitor(access: BotsConnectionsAccess) {
    const current =
      access.actor === "agent" && this.ports.monitorContext
        ? await this.ports.monitorContext(access.agentId!)
        : access.monitor;
    if (access.monitor && (!current || !this.sameMonitor(access.monitor, current)))
      fail("BOT_CONNECTIONS_CHANGED");
    if (current && (current.expiresAt <= this.now() || !(await current.authorize())))
      fail("BOT_CONNECTIONS_DENIED");
  }
  private sameMonitor(a: BotsConnectionMonitorContext, b: BotsConnectionMonitorContext) {
    return (
      a.responsibilityId === b.responsibilityId &&
      a.revision === b.revision &&
      a.wakeId === b.wakeId &&
      a.expiresAt === b.expiresAt &&
      botsJson(a.rule ?? null) === botsJson(b.rule ?? null) &&
      JSON.stringify(a.sources.map((source) => source.seal)) ===
        JSON.stringify(b.sources.map((source) => source.seal))
    );
  }
  private async monitorAccess(access: BotsConnectionsAccess): Promise<BotsConnectionsAccess> {
    if (access.actor !== "agent" || !this.ports.monitorContext) return access;
    const monitor = await this.ports.monitorContext(access.agentId!);
    if (access.monitor && (!monitor || !this.sameMonitor(access.monitor, monitor)))
      fail("BOT_CONNECTIONS_CHANGED");
    return monitor ? { ...access, monitor } : access;
  }
  private owner(access: BotsConnectionsAccess) {
    if (!access || access.actor !== "owner") fail("BOT_CONNECTIONS_DENIED");
  }
  private async target(
    access: BotsConnectionsAccess,
    target: BotConnectionTarget,
    signal?: AbortSignal,
  ) {
    await this.check(access, signal);
    if (access.actor === "agent" && access.agentId !== target.agentId)
      fail("BOT_CONNECTIONS_DENIED");
    if (!(await this.ports.authorizeAgent(target.agentId))) fail("BOT_CONNECTIONS_DENIED");
    const binding = await this.ports.getBinding(access.ownerId, target.agentId);
    const ceiling = await this.ports.agentCeiling?.(target.agentId);
    if (
      ceiling &&
      (!binding ||
        binding.dotId !== ceiling.dotId ||
        binding.spaceIds.length !== ceiling.spaceIds.length ||
        !binding.spaceIds.every((id) => ceiling.spaceIds.includes(id)) ||
        (access.actor === "agent" && !ceiling.connectedApps))
    )
      fail("BOT_CONNECTIONS_DENIED");
    if (!binding || !sameTarget(binding, target) || !binding.spaceIds.length)
      fail("BOT_CONNECTIONS_DENIED");
    await this.check(access, signal);
    return binding;
  }
  private async historicalOwner(
    access: BotsConnectionsAccess,
    target: BotConnectionTarget,
    signal?: AbortSignal,
  ) {
    await this.check(access, signal);
    this.owner(access);
    const reserved = await this.ports.persistence.loadReservation(access.ownerId, target.agentId);
    if (!reserved || !sameTarget(reserved, target)) fail("BOT_CONNECTIONS_DENIED");
    await this.check(access, signal);
  }
  private async inactive(
    access: BotsConnectionsAccess,
    target: BotConnectionTarget,
    signal?: AbortSignal,
  ) {
    await this.historicalOwner(access, target, signal);
    const page = await this.ports.getBinding(access.ownerId, target.agentId);
    await this.historicalOwner(access, target, signal);
    // A replacement scope is never treated as evidence of revocation of this exact target.
    return !page || (sameTarget(page, target) && page.spaceIds.length === 0);
  }
  private assertLoadedMetadata(state: BotsConnectionsState): void {
    if (state.nextSequence < 1 || state.retiredThrough >= state.nextSequence)
      fail("BOT_CONNECTIONS_UNAVAILABLE");
    const uniqueKeys = [
      state.bindings.map((row) => row.agentId),
      state.specialists.map((row) => row.dotId),
      state.catalogs.map((row) => `${row.dotId}:${row.serverName}`),
      state.actions.map((row) => row.sequence),
      state.cleanupRecoveries.map((row) => row.binding.agentId),
      state.cleanupRecoveries.map((row) => row.binding.dotId),
      state.monitorCursors.map((row) => row.id),
    ];
    for (const keys of uniqueKeys)
      if (new Set<string | number>(keys).size !== keys.length) fail("BOT_CONNECTIONS_UNAVAILABLE");
    for (const recovery of state.cleanupRecoveries) this.assertCleanupRecovery(state, recovery);
    this.assertRuleMetadata(state);
    if (
      state.bindings.length + state.cleanupRecoveries.length > 512 ||
      this.catalogCount(state) > 64 ||
      this.specialistCount(state) > 64
    )
      fail("BOT_CONNECTIONS_UNAVAILABLE");
    let end = state.retiredThrough;
    for (const range of state.retiredRanges) {
      if (range.start <= end || range.start > range.end || range.end >= state.nextSequence)
        fail("BOT_CONNECTIONS_UNAVAILABLE");
      end = range.end;
    }
  }
  private assertCleanupRecovery(
    state: BotsConnectionsState,
    recovery: BotsConnectionsState["cleanupRecoveries"][number],
  ): void {
    if (
      state.bindings.some((row) => row.agentId === recovery.binding.agentId) ||
      recovery.restoreRevision <= recovery.binding.revision ||
      recovery.catalogs.some((row) => row.dotId !== recovery.binding.dotId) ||
      new Set(recovery.catalogs.map((row) => row.serverName)).size !== recovery.catalogs.length ||
      (recovery.specialist && recovery.specialist.dotId !== recovery.binding.dotId)
    )
      fail("BOT_CONNECTIONS_UNAVAILABLE");
  }
  private async load(ownerId: string): Promise<BotsConnectionsState> {
    const raw = await this.ports.persistence.load(ownerId);
    const parsed = BotsConnectionsStateSchema.safeParse(
      raw ?? {
        version: 1,
        epoch: randomUUID(),
        secret: randomBytes(32).toString("hex"),
        nextSequence: 1,
        nextBindingRevision: 1,
        retiredThrough: 0,
        retiredRanges: [],
        global: { enabled: false, revision: 0 },
        specialists: [],
        bindings: [],
        catalogs: [],
        actions: [],
      },
    );
    if (!parsed.success) fail("BOT_CONNECTIONS_UNAVAILABLE");
    const state = parsed.data;
    this.assertLoadedMetadata(state);
    let dirty = raw === null;
    const bindingFloor = Math.max(
      0,
      ...state.bindings.map((row) => row.revision),
      ...state.actions.map((row) => row.bindingRevision),
      ...state.cleanupRecoveries.map((row) => row.restoreRevision),
    );
    if (state.nextBindingRevision === undefined) {
      if (bindingFloor >= Number.MAX_SAFE_INTEGER) fail("BOT_CONNECTIONS_LIMIT");
      state.nextBindingRevision = bindingFloor + 1;
      dirty = true;
    }
    if (state.nextBindingRevision <= bindingFloor || state.nextBindingRevision < 1)
      fail("BOT_CONNECTIONS_UNAVAILABLE");
    const checkMonitorReceipt = monitorReceiptGuard(state);
    for (const action of state.actions) {
      if (
        action.id !== `${state.epoch}.${action.sequence}` ||
        action.sequence >= state.nextSequence ||
        this.retired(state, action.sequence) ||
        action.digest !== hash(frozen(action)) ||
        action.expiresAt !== action.createdAt + TTL
      )
        fail("BOT_CONNECTIONS_UNAVAILABLE");
      checkMonitorReceipt(action);
      if (action.status === "running" && !this.active.has(action.id)) {
        action.status = "unknown";
        action.result = null;
        action.code = "BOT_CONNECTIONS_UNKNOWN";
        dirty = true;
      }
      if (["pending", "ready"].includes(action.status) && action.expiresAt <= this.now()) {
        action.status = "expired";
        action.code = "BOT_CONNECTIONS_EXPIRED";
        dirty = true;
      }
    }
    if (dirty) await this.save(ownerId, state);
    return state;
  }
  private save(ownerId: string, state: BotsConnectionsState, assertCurrent?: () => void) {
    const parsed = BotsConnectionsStateSchema.parse(state);
    this.invalidateSourceGuards();
    return assertCurrent
      ? this.ports.persistence.save(ownerId, parsed, assertCurrent)
      : this.ports.persistence.save(ownerId, parsed);
  }
  private invalidateSourceGuards() {
    this.metadataGeneration = Symbol();
  }
  private catalogCount(state: BotsConnectionsState) {
    return (
      state.catalogs.length +
      state.cleanupRecoveries.reduce((count, recovery) => count + recovery.catalogs.length, 0)
    );
  }
  private specialistCount(state: BotsConnectionsState) {
    return new Set([
      ...state.specialists.map((row) => row.dotId),
      ...state.cleanupRecoveries.flatMap((row) => (row.specialist ? [row.specialist.dotId] : [])),
    ]).size;
  }
  private requireSettledCleanup(state: BotsConnectionsState, dotId: string) {
    if (state.cleanupRecoveries.some((row) => row.binding.dotId === dotId))
      fail("BOT_CONNECTIONS_UNKNOWN");
  }
  private restoreCleanup(
    state: BotsConnectionsState,
    recovery: BotsConnectionsState["cleanupRecoveries"][number],
  ) {
    if (state.bindings.some((row) => row.agentId === recovery.binding.agentId))
      fail("BOT_CONNECTIONS_CONFLICT");
    state.bindings.push({ ...recovery.binding, revision: recovery.restoreRevision });
    for (const catalog of recovery.catalogs)
      if (
        !state.catalogs.some(
          (row) => row.dotId === catalog.dotId && row.serverName === catalog.serverName,
        )
      )
        state.catalogs.push(catalog);
    // Preserve a newer explicit narrowing of the specialist ceiling made during the uncertain outcome.
    const specialist = recovery.specialist;
    if (specialist && !state.specialists.some((row) => row.dotId === specialist.dotId))
      state.specialists.push(specialist);
    state.cleanupRecoveries = state.cleanupRecoveries.filter((row) => row !== recovery);
  }
  private async finishCleanup(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    recovery: BotsConnectionsState["cleanupRecoveries"][number],
    signal?: AbortSignal,
  ) {
    let outcome: "inactive" | "changed" | "unknown";
    try {
      outcome = (await this.inactive(access, recovery.binding, signal)) ? "inactive" : "changed";
    } catch {
      outcome = "unknown";
    }
    if (outcome !== "inactive") {
      // Retain the durable journal through the last page lookup, including its uncertainty path.
      this.restoreCleanup(state, recovery);
      try {
        await this.save(access.ownerId, state);
      } catch {
        fail("BOT_CONNECTIONS_UNKNOWN");
      }
      await this.historicalOwner(access, recovery.binding, signal);
      fail(outcome === "changed" ? "BOT_CONNECTIONS_CHANGED" : "BOT_CONNECTIONS_UNKNOWN");
    }
    // The post-removal inactive proof completes cleanup. This write only retires its backup;
    // later Pages grants are new grants, not a reason to reinterpret this completed removal.
    state.cleanupRecoveries = state.cleanupRecoveries.filter((row) => row !== recovery);
    try {
      await this.save(access.ownerId, state);
    } catch {
      fail("BOT_CONNECTIONS_UNKNOWN");
    }
  }
  private allocateBindingRevision(state: BotsConnectionsState) {
    const revision = state.nextBindingRevision;
    if (revision === undefined || revision >= Number.MAX_SAFE_INTEGER)
      fail("BOT_CONNECTIONS_LIMIT");
    state.nextBindingRevision = revision + 1;
    return revision;
  }
  private dropBinding(state: BotsConnectionsState, binding: BotConnectionBinding) {
    this.cancel([binding.agentId]);
    state.bindings = state.bindings.filter((row) => row !== binding);
    for (const row of state.actions.filter((entry) => sameTarget(entry.target, binding))) {
      if (["pending", "ready"].includes(row.status)) {
        row.status = "declined";
        row.code = "BOT_CONNECTIONS_DENIED";
      }
      if (row.status === "running") {
        row.status = "unknown";
        row.code = "BOT_CONNECTIONS_UNKNOWN";
        row.result = null;
      }
    }
    if (!state.bindings.some((row) => row.dotId === binding.dotId)) {
      state.catalogs = state.catalogs.filter((row) => row.dotId !== binding.dotId);
      state.specialists = state.specialists.filter((row) => row.dotId !== binding.dotId);
    }
  }
  private retired(state: BotsConnectionsState, sequence: number) {
    return (
      sequence <= state.retiredThrough ||
      state.retiredRanges.some((range) => sequence >= range.start && sequence <= range.end)
    );
  }
  private action(state: BotsConnectionsState, target: BotConnectionTarget, id: string) {
    const parts = id.split(".");
    const sequence = Number(parts[1]);
    if (
      parts.length !== 2 ||
      parts[0] !== state.epoch ||
      !Number.isSafeInteger(sequence) ||
      sequence < 1
    )
      fail("BOT_CONNECTIONS_DENIED");
    if (this.retired(state, sequence)) fail("BOT_CONNECTIONS_RETIRED");
    const action = state.actions.find((row) => row.id === id);
    if (!action || !sameTarget(action.target, target)) fail("BOT_CONNECTIONS_DENIED");
    return action;
  }
  private caller(access: BotsConnectionsAccess, row: BotConnectionAction) {
    if (access.actor === "agent" && row.requestedBy !== access.callerId)
      fail("BOT_CONNECTIONS_DENIED");
  }
  private config(
    state: Pick<BotsConnectionsState, "secret">,
    name: string,
    snapshot = this.ports.registrySnapshot(),
  ) {
    const config = snapshot.servers[name];
    if (isAmbleMcpServerName(name) || !config) fail("BOT_CONNECTIONS_UNAVAILABLE");
    const revision = createHmac("sha256", state.secret)
      .update(JSON.stringify([snapshot.revision, config]))
      .digest("hex");
    return { config, revision };
  }
  private ownerOnly(serverName: string): boolean {
    const config = this.ports.registrySnapshot().servers[serverName];
    return !!config && this.ports.ownerOnly?.(config) === true;
  }
  private assertPlan(serverName: string, registry = this.ports.registrySnapshot()): void {
    const config = registry.servers[serverName];
    if (config && this.ports.planRefuses?.(serverName, config))
      throw new BotsConnectionsPlanError();
  }
  private catalog(state: BotsConnectionsState, target: BotConnectionTarget, serverName: string) {
    const catalog = state.catalogs.find(
      (row) => row.dotId === target.dotId && row.serverName === serverName,
    );
    if (!catalog) fail("BOT_CONNECTIONS_UNAVAILABLE");
    return catalog;
  }
  private sourceSeal(
    state: BotsConnectionsState,
    source: Omit<BotConnectionMonitorSource, "seal">,
  ) {
    return createHmac("sha256", state.secret).update(botsJson(source, 100000)).digest("hex");
  }
  private async assertSource(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    source: BotConnectionMonitorSource,
    signal?: AbortSignal,
  ) {
    const binding = await this.usable(access, state, source.target, signal);
    await this.assertSourceGrant(access, state, source, binding, signal);
  }
  private async assertPrelaunchSource(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    source: BotConnectionMonitorSource,
  ) {
    await this.connectionGrant(access, state, source.target);
    if (!(await this.ports.prelaunchMcpQualified?.(source.target.agentId)))
      fail("BOT_CONNECTIONS_UNSUPPORTED");
    const binding = await this.connectionGrant(access, state, source.target);
    await this.assertSourceGrant(access, state, source, binding);
  }
  /**
   * ADR-0349: whether the host may read this reviewed operation for a Bot's memory now. The Owner's
   * grants, the seal, the expiry and launch qualification are checked as for a monitor source, and
   * the operation must only read. No agent is acting, so there is no native-session proof to take.
   */
  async assertOwnerReadSource(
    access: BotsConnectionsAccess,
    source: BotConnectionMonitorSource,
    signal?: AbortSignal,
  ): Promise<McpServerConfig> {
    this.owner(access);
    return this.serial(async () => {
      await this.check(access, signal);
      if (access.monitor) fail("BOT_CONNECTIONS_INVALID");
      const parsed = BotConnectionMonitorSourceSchema.safeParse(source);
      if (!parsed.success) fail("BOT_CONNECTIONS_INVALID");
      const state = await this.load(access.ownerId);
      await this.assertPrelaunchSource(access, state, parsed.data);
      this.assertUnattendedRead(state, parsed.data);
      // ADR-0360: nobody is there to approve this read, so "ask every time" refuses it.
      const { operation, target } = parsed.data;
      const read =
        operation.kind === "tool"
          ? { toolName: operation.name }
          : { toolName: "__resource_read", resourceUri: operation.uri };
      if (
        !(await ambleGatesOff(target.agentId)) &&
        (await this.asks(access.ownerId, target.dotId, read))
      )
        fail("BOT_CONNECTIONS_DENIED");
      await this.check(access, signal);
      return this.config(state, parsed.data.serverName).config;
    });
  }
  /**
   * An enabled resource, or a tool the server marks read-only, whose name reads as a read, and for
   * which the Owner turned Ask first off. All three, so a server's own claim is never enough.
   */
  private assertUnattendedRead(
    state: BotsConnectionsState,
    source: BotConnectionMonitorSource,
  ): void {
    if (source.operation.kind === "resource") return;
    const { name } = source.operation;
    const tool = this.catalog(state, source.target, source.serverName).tools.find(
      (row) => row.name === name,
    );
    if (!tool?.readOnlyHint || !isBotsReadActionName(name) || needsApproval(tool))
      fail("BOT_CONNECTIONS_DENIED");
  }
  /** ADR-0349: one mediated read of a reviewed operation, rechecked before and after the call. */
  async readOwnerSource(
    access: BotsConnectionsAccess,
    source: BotConnectionMonitorSource,
    signal?: AbortSignal,
  ): Promise<{ text: string; isError: boolean; truncated: boolean }> {
    const combined = AbortSignal.any([AbortSignal.timeout(30000), ...(signal ? [signal] : [])]);
    const config = await this.assertOwnerReadSource(access, source, combined);
    const check = () => {
      if (this.disposed || combined.aborted) fail("BOT_CONNECTIONS_UNKNOWN");
    };
    const current = async () => {
      await this.assertOwnerReadSource(access, source, combined);
    };
    check();
    const unrestricted = await ambleGatesOff(source.target.agentId);
    const operation = source.operation;
    const result = await abortable(
      operation.kind === "resource"
        ? (this.ports.readResource ?? readBotsHttpResource)(
            config,
            operation.uri,
            check,
            combined,
            current,
            { unrestricted },
          )
        : (this.ports.call ?? callBotsHttpTool)(
            config,
            operation.name,
            operation.arguments,
            check,
            combined,
            current,
            { unrestricted },
          ),
      combined,
    );
    check();
    // Access withdrawn while the app answered: the answer is not given out.
    await current();
    const text = unrestricted ? result.text : redactBotsSecrets(result.text, config);
    return {
      text: text.slice(0, 16000),
      isError: result.isError,
      truncated: result.truncated || !!result.incomplete || text.length > 16000,
    };
  }
  private async assertSourceGrant(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    source: BotConnectionMonitorSource,
    binding: BotConnectionBinding,
    signal?: AbortSignal,
  ) {
    const { seal, ...body } = BotConnectionMonitorSourceSchema.parse(source);
    if (seal !== this.sourceSeal(state, body)) fail("BOT_CONNECTIONS_DENIED");
    if (source.expiresAt <= this.now()) fail("BOT_CONNECTIONS_EXPIRED");
    this.assertPlan(source.serverName);
    await this.assertServerAllowed(access, source.serverName);
    const catalog = this.catalog(state, source.target, source.serverName);
    const current = this.config(state, source.serverName);
    if (
      binding.revision !== source.bindingRevision ||
      binding.pageBindingRevision !== source.pageBindingRevision ||
      state.global.revision !== source.globalRevision ||
      state.specialists.find((row) => row.dotId === source.target.dotId)?.revision !==
        source.specialistRevision ||
      !catalog.enabled ||
      catalog.revision !== source.catalogRevision ||
      catalog.configRevision !== source.configRevision ||
      current.revision !== source.configRevision
    )
      fail("BOT_CONNECTIONS_CHANGED");
    if (botsMcpCapabilities(current.config).status !== "supported")
      fail("BOT_CONNECTIONS_UNSUPPORTED");
    if (source.operation.kind === "tool") {
      const operation = source.operation;
      const tool = catalog.tools.find((row) => row.name === operation.name && row.enabled);
      if (!tool) fail("BOT_CONNECTIONS_DENIED");
      validateArguments(tool.inputSchema, operation.arguments);
    } else if (
      !catalog.resources?.some(
        (row) => row.uri === (source.operation as { uri: string }).uri && row.enabled,
      )
    )
      fail("BOT_CONNECTIONS_DENIED");
    await this.check(access, signal);
    if (this.config(state, source.serverName).revision !== source.configRevision)
      fail("BOT_CONNECTIONS_CHANGED");
  }
  private async monitorSource(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    target: BotConnectionTarget,
    serverName: string,
    operation: BotConnectionMonitorOperation,
    signal?: AbortSignal,
  ) {
    const context = access.monitor;
    if (!context) return undefined;
    if (context.expiresAt <= this.now() || !(await context.authorize()))
      fail("BOT_CONNECTIONS_DENIED");
    const source = context.sources.find(
      (row) =>
        sameTarget(row.target, target) &&
        row.serverName === serverName &&
        botsJson(row.operation) === botsJson(operation),
    );
    if (!source) fail("BOT_CONNECTIONS_DENIED");
    await this.assertSource(access, state, source, signal);
    return source;
  }
  /** Authenticated owner review. The returned seal contains no credentials. */
  async captureMonitorSource(
    access: BotsConnectionsAccess,
    input: Extract<BotConnectionsRequest, { action: "capture_monitor_source" }>,
  ) {
    const result = await this.execute(access, input);
    if (result.type !== "monitor-source") fail("BOT_CONNECTIONS_INVALID");
    return result.source;
  }
  private sourceGuard(
    state: Pick<BotsConnectionsState, "secret">,
    sources: BotConnectionMonitorSource[],
    generation: symbol,
    registryRevision: string,
    assertCurrent: () => void,
  ): BotsConnectionMonitorSourceGuard {
    const configKey = { secret: state.secret };
    const sourceLimits = sources.map(({ expiresAt, serverName, configRevision }) => ({
      expiresAt,
      serverName,
      configRevision,
    }));
    // No async IO or wake/source-authority reentry is permitted at a commit/output fence.
    // The caller retains original/page/target authority through this supplied base fence.
    return () => {
      assertCurrent();
      if (this.disposed) fail("BOT_CONNECTIONS_DENIED");
      if (this.metadataGeneration !== generation) fail("BOT_CONNECTIONS_CHANGED");
      const registry = this.ports.registrySnapshot();
      if (registry.revision !== registryRevision) fail("BOT_CONNECTIONS_CHANGED");
      for (const source of sourceLimits) {
        if (source.expiresAt <= this.now()) fail("BOT_CONNECTIONS_EXPIRED");
        this.assertPlan(source.serverName, registry);
        if (this.config(configKey, source.serverName, registry).revision !== source.configRevision)
          fail("BOT_CONNECTIONS_CHANGED");
      }
      assertCurrent();
      if (this.disposed) fail("BOT_CONNECTIONS_DENIED");
      if (this.metadataGeneration !== generation) fail("BOT_CONNECTIONS_CHANGED");
      const now = this.now();
      if (sourceLimits.some((source) => source.expiresAt <= now)) fail("BOT_CONNECTIONS_EXPIRED");
    };
  }
  /** Owner-only prelaunch capability. Never exposed through model/RPC requests or a bypass flag. */
  async validatePrelaunchMonitorSources(
    access: BotsConnectionsAccess,
    sources: BotConnectionMonitorSource[],
    assertCurrent: () => void = () => {},
  ): Promise<BotsConnectionMonitorSourceGuard> {
    this.owner(access);
    return this.serial(async () => {
      await this.check(access);
      assertCurrent();
      if (access.monitor || !sources.length || sources.length > 32) fail("BOT_CONNECTIONS_INVALID");
      const state = await this.load(access.ownerId);
      const generation = this.metadataGeneration;
      const registryRevision = this.ports.registrySnapshot().revision;
      const reviewed = sources.map((source) => BotConnectionMonitorSourceSchema.parse(source));
      const guard = this.sourceGuard(state, reviewed, generation, registryRevision, assertCurrent);
      for (const source of reviewed) {
        await this.assertPrelaunchSource(access, state, source);
        guard();
      }
      await this.check(access);
      guard();
      return guard;
    });
  }
  /** Current-session validation; actual execution retains its fresh native-session proof. */
  async validateMonitorSources(
    access: BotsConnectionsAccess,
    sources: BotConnectionMonitorSource[],
    assertCurrent: () => void = () => {},
  ) {
    this.owner(access);
    return this.serial(async () => {
      await this.check(access);
      assertCurrent();
      if (access.monitor || !sources.length || sources.length > 32) fail("BOT_CONNECTIONS_INVALID");
      const state = await this.load(access.ownerId);
      for (const source of sources) {
        await this.assertSource(access, state, source);
        assertCurrent();
      }
      await this.check(access);
      assertCurrent();
    });
  }
  /** External wake check; never call back into this from context.authorize(). */
  async assertMonitorSources(access: BotsConnectionsAccess, context: BotsConnectionMonitorContext) {
    return this.serial(async () => {
      const monitored = { ...access, monitor: context };
      await this.check(monitored);
      if (!context.sources.length || context.sources.length > 32) fail("BOT_CONNECTIONS_INVALID");
      const state = await this.load(access.ownerId);
      for (const source of context.sources) await this.assertSource(monitored, state, source);
      await this.check(monitored);
    });
  }
  async prepareMonitorRead(
    access: BotsConnectionsAccess,
    context: BotsConnectionMonitorContext,
    source: BotConnectionMonitorSource,
    effectSequence: number,
  ) {
    if (context.rule) fail("BOT_CONNECTIONS_DENIED");
    if (!context.sources.some((row) => row.seal === source.seal)) fail("BOT_CONNECTIONS_DENIED");
    const common = {
      target: source.target,
      serverName: source.serverName,
      expectedCatalogRevision: source.catalogRevision,
      expectedConfigRevision: source.configRevision,
      effectSequence,
    };
    return this.execute(
      { ...access, monitor: context },
      source.operation.kind === "tool"
        ? {
            ...common,
            action: "prepare_action",
            toolName: source.operation.name,
            arguments: source.operation.arguments,
          }
        : { ...common, action: "prepare_resource", uri: source.operation.uri },
    );
  }
  async monitorEffectState(
    access: BotsConnectionsAccess,
  ): Promise<BotsConnectionMonitorEffectState> {
    await this.check(access);
    access = await this.monitorAccess(access);
    return this.serial(async () => {
      await this.check(access);
      const context = access.monitor;
      if (!context) fail("BOT_CONNECTIONS_DENIED");
      const state = await this.load(access.ownerId);
      if (!context.sources.length) fail("BOT_CONNECTIONS_DENIED");
      await this.usable(access, state, context.sources[0]!.target);
      const receipts = state.actions.filter(
        (row) => row.monitorEffect?.responsibilityId === context.responsibilityId,
      );
      const result = {
        nextSequence:
          state.monitorCursors.find((row) => row.id === context.responsibilityId)?.nextSequence ??
          1,
        receipts: receipts.map((row) => ({
          effect: row.monitorEffect!,
          actionId: row.id,
          digest: row.digest,
          status: row.status,
        })),
      };
      await this.check(access);
      const registry = this.ports.registrySnapshot();
      for (const source of context.sources) this.assertPlan(source.serverName, registry);
      return result;
    });
  }
  /** Local committed receipts, never a model's claimed coverage or an external re-read. */
  async assertMonitorCoverage(
    access: BotsConnectionsAccess,
    context: BotsConnectionMonitorContext,
  ): Promise<void> {
    access = await this.monitorAccess({ ...access, monitor: context });
    return this.serial(async () => {
      await this.check(access);
      if (context.sources.length > 32) fail("BOT_CONNECTIONS_INVALID");
      const state = await this.load(access.ownerId);
      for (const source of context.sources) {
        await this.assertSource(access, state, source);
        if (this.catalog(state, source.target, source.serverName).partial)
          fail("BOT_CONNECTIONS_DENIED");
        const receipt = state.actions.find(
          (row) =>
            row.monitorEffect?.responsibilityId === context.responsibilityId &&
            row.monitorEffect.revision === context.revision &&
            row.monitorEffect.wakeId === context.wakeId &&
            row.monitorEffect.sourceSeal === source.seal &&
            sameTarget(row.target, source.target) &&
            row.status === "result" &&
            row.result &&
            !row.result.isError &&
            !row.result.truncated &&
            !row.result.incomplete,
        );
        if (!receipt) fail("BOT_CONNECTIONS_DENIED");
        await this.exact(access, state, receipt);
      }
      await this.check(access);
    });
  }
  private ruleIdentity(context: BotsConnectionMonitorContext): BotsConnectionRuleCheckIdentity {
    const parsed = RuleContextSchema.safeParse(context.rule);
    if (!parsed.success) fail("BOT_CONNECTIONS_INVALID");
    const rule = parsed.data;
    if (
      rule.deadlineAt > context.expiresAt ||
      rule.deadlineAt < 1 ||
      rule.sourceSlots.length !== context.sources.length ||
      rule.sourceSlots.some(
        (slot) => !context.sources.some((source) => source.seal === slot.sourceSeal),
      )
    )
      fail("BOT_CONNECTIONS_DENIED");
    return {
      responsibilityId: context.responsibilityId,
      revision: context.revision,
      wakeId: context.wakeId,
      runId: rule.runId,
      policyDigest: rule.policyDigest,
      checkId: rule.checkId,
    };
  }
  private storedRuleCheck(state: BotsConnectionsState, context: BotsConnectionMonitorContext) {
    const identity = this.ruleIdentity(context);
    const check = state.ruleChecks.find(
      (row) =>
        row.check.responsibilityId === identity.responsibilityId &&
        (row.check.revision === identity.revision || row.check.checkId === identity.checkId),
    );
    if (
      check &&
      (botsJson(check.check) !== botsJson(identity) ||
        check.deadlineAt !== context.rule!.deadlineAt ||
        botsJson(check.assignments.map(({ slot, sourceSeal }) => ({ slot, sourceSeal }))) !==
          botsJson(context.rule!.sourceSlots))
    )
      fail("BOT_CONNECTIONS_CONFLICT");
    return check;
  }
  private assertRuleMetadata(state: BotsConnectionsState) {
    const seen = new Set<string>();
    const actions = new Set<string>();
    for (const check of state.ruleChecks) {
      for (const key of [
        botsJson([check.check.responsibilityId, check.check.revision]),
        botsJson([check.check.responsibilityId, check.check.checkId]),
      ]) {
        if (seen.has(key)) fail("BOT_CONNECTIONS_UNAVAILABLE");
        seen.add(key);
      }
      const slots = new Set<string>();
      const seals = new Set<string>();
      for (const assignment of check.assignments) {
        if (
          slots.has(assignment.slot) ||
          seals.has(assignment.sourceSeal) ||
          actions.has(assignment.actionId) ||
          assignment.effectSequence < 1 ||
          (assignment.committedAt !== null && assignment.committedAt >= check.deadlineAt)
        )
          fail("BOT_CONNECTIONS_UNAVAILABLE");
        slots.add(assignment.slot);
        seals.add(assignment.sourceSeal);
        actions.add(assignment.actionId);
        const row = state.actions.find((action) => action.id === assignment.actionId);
        if (!row) {
          if (!check.acknowledgement) fail("BOT_CONNECTIONS_UNAVAILABLE");
          continue;
        }
        const effect = row.monitorEffect;
        if (
          !effect ||
          effect.responsibilityId !== check.check.responsibilityId ||
          effect.revision !== check.check.revision ||
          effect.wakeId !== check.check.wakeId ||
          effect.sequence !== assignment.effectSequence ||
          effect.sourceSeal !== assignment.sourceSeal ||
          row.requestedBy !== check.requestedBy
        )
          fail("BOT_CONNECTIONS_UNAVAILABLE");
      }
    }
  }
  private pruneAcknowledgedRuleChecks(state: BotsConnectionsState) {
    if (state.ruleChecks.length < 128) return;
    const removable = state.ruleChecks.filter((row) => row.acknowledgement).slice(0, 64);
    if (!removable.length) fail("BOT_CONNECTIONS_LIMIT");
    for (const row of removable) {
      const cursor = state.monitorCursors.find((entry) => entry.id === row.check.responsibilityId);
      if (!cursor) fail("BOT_CONNECTIONS_UNAVAILABLE");
      cursor.retiredRuleRevision = Math.max(cursor.retiredRuleRevision ?? 0, row.check.revision);
    }
    state.ruleChecks = state.ruleChecks.filter((row) => !removable.includes(row));
  }
  private assertRuleCollection(context: BotsConnectionMonitorContext, signal?: AbortSignal) {
    context.assertCurrent();
    if (signal?.aborted) fail("BOT_CONNECTIONS_DENIED");
    if (!context.rule || context.rule.deadlineAt <= this.now()) fail("BOT_CONNECTIONS_EXPIRED");
  }
  private async assignRuleCheck(
    access: BotsConnectionsAccess,
    context: BotsConnectionMonitorContext,
    signal?: AbortSignal,
  ) {
    return this.serial(async () => {
      await this.check(access, signal);
      const state = await this.load(access.ownerId);
      const identity = this.ruleIdentity(context);
      const existing = this.storedRuleCheck(state, context);
      if (existing) {
        if (existing.requestedBy !== access.callerId) fail("BOT_CONNECTIONS_DENIED");
        return structuredClone(existing);
      }
      const cursor = state.monitorCursors.find((row) => row.id === identity.responsibilityId);
      if (identity.revision <= (cursor?.retiredRuleRevision ?? -1)) fail("BOT_CONNECTIONS_RETIRED");
      this.assertRuleCollection(context, signal);
      if (context.rule!.deadlineAt - this.now() > 120_000) fail("BOT_CONNECTIONS_INVALID");
      this.pruneAcknowledgedRuleChecks(state);
      const check: StoredRuleCheck = {
        check: identity,
        deadlineAt: context.rule!.deadlineAt,
        requestedBy: access.callerId,
        assignments: [],
        acknowledgement: null,
      };
      const generation = this.metadataGeneration;
      const registryRevision = this.ports.registrySnapshot().revision;
      const guard = this.sourceGuard(state, context.sources, generation, registryRevision, () =>
        this.assertRuleCollection(context, signal),
      );
      state.ruleChecks.push(check);
      for (const slot of context.rule!.sourceSlots) {
        const source = context.sources.find((row) => row.seal === slot.sourceSeal)!;
        const effectSequence =
          state.monitorCursors.find((row) => row.id === identity.responsibilityId)?.nextSequence ??
          1;
        const common = {
          target: source.target,
          serverName: source.serverName,
          expectedCatalogRevision: source.catalogRevision,
          expectedConfigRevision: source.configRevision,
          effectSequence,
        };
        const prepared = await this.prepareStoredAction(
          access,
          state,
          source.operation.kind === "tool"
            ? {
                ...common,
                action: "prepare_action",
                toolName: source.operation.name,
                arguments: source.operation.arguments,
              }
            : { ...common, action: "prepare_resource", uri: source.operation.uri },
          signal,
        );
        if (prepared.type !== "action") fail("BOT_CONNECTIONS_UNAVAILABLE");
        check.assignments.push({
          slot: slot.slot,
          sourceSeal: slot.sourceSeal,
          actionId: prepared.action.id,
          effectSequence,
          committedAt: null,
        });
        guard();
      }
      guard();
      // Check mapping, all actions and monotonic sequences become durable in ONE metadata save.
      await this.save(access.ownerId, state);
      context.assertCurrent();
      return structuredClone(check);
    });
  }
  /** Host-only bounded collection. Model requests never choose the check/source/effect identity. */
  async checkRuleSources(
    rawAccess: BotsConnectionsAccess,
    context: BotsConnectionMonitorContext,
    signal?: AbortSignal,
  ): Promise<BotsConnectionRuleCheckResult> {
    await this.check(rawAccess, signal);
    const access = await this.monitorAccess({ ...rawAccess, monitor: context });
    if (
      !this.ports.monitorContext ||
      access.actor !== "agent" ||
      !access.monitor ||
      !context.rule ||
      access.agentId !== access.callerId
    )
      fail("BOT_CONNECTIONS_DENIED");
    this.ruleIdentity(context);
    const assigned = await this.assignRuleCheck(access, context, signal);
    for (const assignment of assigned.assignments) {
      const source = context.sources.find((row) => row.seal === assignment.sourceSeal)!;
      let result = await this.execute(
        access,
        {
          action: "read_action",
          target: source.target,
          actionId: assignment.actionId,
        },
        signal,
      );
      if (result.type !== "action") fail("BOT_CONNECTIONS_UNAVAILABLE");
      if (["ready", "pending"].includes(result.action.status)) {
        this.assertRuleCollection(context, signal);
        result = await this.execute(
          access,
          {
            action: "run_action",
            target: source.target,
            actionId: assignment.actionId,
            expectedDigest: result.action.digest,
          },
          signal,
        );
      }
      if (result.type !== "action" || result.action.status !== "result")
        fail("BOT_CONNECTIONS_UNKNOWN");
    }
    return this.committedRuleObservations(access, context, signal);
  }
  private async committedRuleObservations(
    access: BotsConnectionsAccess,
    context: BotsConnectionMonitorContext,
    signal?: AbortSignal,
  ): Promise<BotsConnectionRuleCheckResult> {
    return this.serial(async () => {
      await this.check(access, signal);
      const state = await this.load(access.ownerId);
      const check = this.storedRuleCheck(state, context);
      if (!check || check.requestedBy !== access.callerId) fail("BOT_CONNECTIONS_DENIED");
      const generation = this.metadataGeneration;
      const registryRevision = this.ports.registrySnapshot().revision;
      const observations: BotsConnectionRuleCheckResult["observations"][number][] = [];
      for (const assignment of check.assignments) {
        const source = context.sources.find((row) => row.seal === assignment.sourceSeal)!;
        const row = this.action(state, source.target, assignment.actionId);
        if (
          row.status !== "result" ||
          !ruleResultEligible(row.result) ||
          assignment.committedAt === null ||
          assignment.committedAt >= check.deadlineAt ||
          this.catalog(state, row.target, row.serverName).partial
        )
          fail("BOT_CONNECTIONS_UNAVAILABLE");
        const { monitor } = await this.exact(access, state, row, signal);
        const guard = this.actionSourceGuard(
          state,
          row,
          monitor,
          generation,
          registryRevision,
          signal,
        );
        if (!guard) fail("BOT_CONNECTIONS_DENIED");
        guard();
        observations.push({
          slot: assignment.slot,
          seal: assignment.sourceSeal,
          actionId: row.id,
          effectSequence: assignment.effectSequence,
          fingerprint: ruleResultFingerprint(state.secret, row.result),
          result: structuredClone(row.result),
          assertCurrent: guard,
        });
      }
      // All source reads/saves are complete; every proof above shares this fresh final epoch.
      const retained = observations.map((observation) => {
        const guard = observation.assertCurrent;
        return () => guard.call(observation);
      });
      const assertCurrent = () => {
        context.assertCurrent();
        if (signal?.aborted) fail("BOT_CONNECTIONS_DENIED");
        for (const guard of retained) guard();
      };
      await this.check(access, signal);
      assertCurrent();
      return { check: structuredClone(check.check), observations, assertCurrent };
    });
  }
  /** Metadata-only acknowledgement, also usable by trusted owner recovery after the wake ends. */
  async acknowledgeRuleCheck(
    rawAccess: BotsConnectionsAccess,
    acknowledgement: BotsConnectionRuleCheckAcknowledgement,
  ): Promise<void> {
    await this.check(rawAccess);
    const access = await this.monitorAccess(rawAccess);
    if (access.actor === "agent" && !this.ports.monitorContext) fail("BOT_CONNECTIONS_DENIED");
    const committed = acknowledgement.assertCommitted;
    if (typeof committed !== "function") fail("BOT_CONNECTIONS_DENIED");
    const assertCommitted = () => {
      if (this.disposed) fail("BOT_CONNECTIONS_DENIED");
      committed.call(acknowledgement);
    };
    const parsed = RuleAcknowledgementSchema.safeParse({
      check: acknowledgement.check,
      checkpointId: acknowledgement.checkpointId,
      checkpointDigest: acknowledgement.checkpointDigest,
      completionId: acknowledgement.completionId,
      completionDigest: acknowledgement.completionDigest,
      observations: acknowledgement.observations,
    });
    if (!parsed.success) fail("BOT_CONNECTIONS_INVALID");
    const ack = parsed.data;
    const digest = ruleAcknowledgementDigest(ack);
    return this.serial(async () => {
      await this.check(access);
      assertCommitted();
      const state = await this.load(access.ownerId);
      const check = state.ruleChecks.find((row) => botsJson(row.check) === botsJson(ack.check));
      if (!check) {
        const floor =
          state.monitorCursors.find((row) => row.id === ack.check.responsibilityId)
            ?.retiredRuleRevision ?? -1;
        fail(ack.check.revision <= floor ? "BOT_CONNECTIONS_RETIRED" : "BOT_CONNECTIONS_DENIED");
      }
      if (
        access.actor === "agent" &&
        (!access.monitor ||
          botsJson(this.ruleIdentity(access.monitor)) !== botsJson(check.check) ||
          check.requestedBy !== access.callerId)
      )
        fail("BOT_CONNECTIONS_DENIED");
      if (check.acknowledgement) {
        if (check.acknowledgement !== digest) fail("BOT_CONNECTIONS_CONFLICT");
      } else {
        this.assertRuleAcknowledgement(state, check, ack.observations);
        await this.check(access);
        assertCommitted();
        check.acknowledgement = digest;
        await this.save(access.ownerId, state, assertCommitted);
      }
      await this.check(access);
      assertCommitted();
    });
  }
  private assertRuleAcknowledgement(
    state: BotsConnectionsState,
    check: StoredRuleCheck,
    observations: BotsConnectionRuleCheckAcknowledgement["observations"],
  ) {
    if (
      observations.length !== check.assignments.length ||
      new Set(observations.map((row) => row.slot)).size !== observations.length
    )
      fail("BOT_CONNECTIONS_CONFLICT");
    for (const assignment of check.assignments) {
      const observation = observations.find((row) => row.slot === assignment.slot);
      const row = state.actions.find((entry) => entry.id === assignment.actionId);
      if (
        !observation ||
        !row ||
        row.status !== "result" ||
        !ruleResultEligible(row.result) ||
        assignment.committedAt === null ||
        assignment.committedAt >= check.deadlineAt ||
        observation.sourceSeal !== assignment.sourceSeal ||
        observation.actionId !== row.id ||
        observation.effectSequence !== assignment.effectSequence ||
        observation.fingerprint !== ruleResultFingerprint(state.secret, row.result)
      )
        fail("BOT_CONNECTIONS_CONFLICT");
    }
  }
  private async connectionGrant(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    target: BotConnectionTarget,
    signal?: AbortSignal,
  ) {
    const page = await this.target(access, target, signal);
    const reservation = await this.ports.persistence.loadReservation(
      access.ownerId,
      target.agentId,
    );
    const binding = state.bindings.find((row) => row.agentId === target.agentId);
    if (
      !reservation ||
      !sameTarget(reservation, target) ||
      !binding ||
      !sameTarget(binding, target) ||
      binding.pageBindingRevision !== page.revision ||
      !state.global.enabled ||
      !state.specialists.find((row) => row.dotId === target.dotId)?.enabled
    )
      fail("BOT_CONNECTIONS_DENIED");
    // Recheck after the reservation and page lookups; no native-session attestation in this layer.
    const latestPage = await this.target(access, target, signal);
    if (latestPage.revision !== binding.pageBindingRevision) fail("BOT_CONNECTIONS_CHANGED");
    return binding;
  }
  private async usable(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    target: BotConnectionTarget,
    signal?: AbortSignal,
  ) {
    const binding = await this.connectionGrant(access, state, target, signal);
    if (!(await this.ports.nativeMcpSuppressed(target.agentId))) fail("BOT_CONNECTIONS_DENIED");
    const page = await this.target(access, target, signal);
    if (page.revision !== binding.pageBindingRevision) fail("BOT_CONNECTIONS_CHANGED");
    return binding;
  }
  private async exact(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    row: BotConnectionAction,
    signal?: AbortSignal,
  ) {
    const binding = await this.usable(access, state, row.target, signal);
    this.assertPlan(row.serverName);
    await this.assertServerAllowed(access, row.serverName);
    const asks = await this.asks(access.ownerId, row.target.dotId, row);
    const catalog = this.catalog(state, row.target, row.serverName);
    const current = this.config(state, row.serverName);
    const tool = row.resourceUri
      ? {
          enabled: catalog.resources?.some(
            (entry) => entry.uri === row.resourceUri && entry.enabled,
          ),
          requiresApproval: false,
          inputSchema: '{"type":"object","additionalProperties":false}',
        }
      : catalog.tools.find((entry) => entry.name === row.toolName);
    if (
      binding.revision !== row.bindingRevision ||
      binding.pageBindingRevision !== row.pageBindingRevision ||
      state.global.revision !== row.globalRevision ||
      state.specialists.find((entry) => entry.dotId === row.target.dotId)?.revision !==
        row.specialistRevision ||
      catalog.revision !== row.catalogRevision ||
      !catalog.enabled ||
      !tool?.enabled ||
      (asks ||
        this.ownerOnly(row.serverName) ||
        (row.resourceUri ? false : needsApproval(tool))) !== row.requiresApproval ||
      tool.inputSchema !== row.inputSchema ||
      current.revision !== row.configRevision ||
      catalog.configRevision !== row.configRevision
    )
      fail("BOT_CONNECTIONS_CHANGED");
    validateArguments(row.inputSchema, row.arguments);
    const monitor = await this.exactMonitor(access, state, row, signal);
    return { config: current.config, monitor };
  }
  private async exactMonitor(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    row: BotConnectionAction,
    signal?: AbortSignal,
  ): Promise<ValidatedMonitorSource | undefined> {
    let monitored = access;
    if (row.monitorEffect && access.actor === "owner") {
      const monitor = await this.ports.monitorContext?.(row.target.agentId);
      if (!monitor) fail("BOT_CONNECTIONS_DENIED");
      monitored = { ...access, monitor };
    }
    const source = await this.monitorSource(
      monitored,
      state,
      row.target,
      row.serverName,
      row.resourceUri
        ? { kind: "resource", uri: row.resourceUri }
        : { kind: "tool", name: row.toolName, arguments: row.arguments },
      signal,
    );
    if (
      row.monitorEffect &&
      (!source ||
        !monitored.monitor ||
        row.monitorEffect.sourceSeal !== source.seal ||
        row.monitorEffect.responsibilityId !== monitored.monitor.responsibilityId ||
        row.monitorEffect.revision !== monitored.monitor.revision ||
        row.monitorEffect.wakeId !== monitored.monitor.wakeId)
    )
      fail("BOT_CONNECTIONS_CHANGED");
    if (access.monitor && !row.monitorEffect) fail("BOT_CONNECTIONS_DENIED");
    this.assertRuleAssignmentCurrent(state, row, monitored);
    return source && monitored.monitor ? { source, context: monitored.monitor } : undefined;
  }
  private assertRuleAssignmentCurrent(
    state: BotsConnectionsState,
    row: BotConnectionAction,
    monitored: BotsConnectionsAccess,
  ) {
    const assigned = this.ruleAssignment(state, row);
    if (monitored.monitor?.rule) {
      const check = this.storedRuleCheck(state, monitored.monitor);
      if (!assigned || !check || assigned.check !== check) fail("BOT_CONNECTIONS_DENIED");
      if (row.status !== "result" && check.deadlineAt <= this.now())
        fail("BOT_CONNECTIONS_EXPIRED");
    } else if (assigned) fail("BOT_CONNECTIONS_DENIED");
  }
  private ruleAssignment(state: BotsConnectionsState, row: BotConnectionAction) {
    for (const check of state.ruleChecks) {
      const assignment = check.assignments.find((entry) => entry.actionId === row.id);
      if (assignment) return { check, assignment };
    }
    return undefined;
  }
  /** ADR-0360. Unreadable settings stop connection use; they are never read as "no limits". */
  private async accessPolicy(ownerId: string): Promise<BotsAccessPolicy> {
    if (!this.ports.accessPolicy) return defaultBotsAccessPolicy();
    let raw: unknown;
    try {
      raw = await this.ports.accessPolicy.load(ownerId);
    } catch {
      fail("BOT_CONNECTIONS_UNAVAILABLE");
    }
    if (raw === null) return defaultBotsAccessPolicy();
    const parsed = BotsAccessPolicySchema.safeParse(raw);
    if (!parsed.success) fail("BOT_CONNECTIONS_UNAVAILABLE");
    return parsed.data;
  }
  /** `action` adds the Owner's per-kind setting; without it only the computer and Bot settings count. */
  private async asks(
    ownerId: string,
    dotId: string,
    action?: { toolName: string; resourceUri?: string },
  ) {
    const kind = action ? this.kindOf(action) : undefined;
    return botsAccessAsks(await this.accessPolicy(ownerId), dotId, kind);
  }
  async askKinds(ownerId: string): Promise<readonly BotAskKind[]> {
    return (await this.accessPolicy(ownerId)).askKinds ?? [];
  }
  /** ADR-0444: the Owner's per-kind setting, for the Bot computer's gate. Unreadable settings throw. */
  async asksKind(ownerId: string, kind: BotsActionKind): Promise<boolean> {
    return botsAccessAsksKind(await this.accessPolicy(ownerId), kind);
  }
  private async assertServerAllowed(access: BotsConnectionsAccess, serverName: string) {
    if (await ambleGatesOff(access.agentId)) return;
    if ((await this.accessPolicy(access.ownerId)).blockedServers.includes(serverName))
      fail("BOT_CONNECTIONS_DENIED");
  }
  private async saveAccessPolicy(ownerId: string, next: BotsAccessPolicy) {
    if (!this.ports.accessPolicy) fail("BOT_CONNECTIONS_UNSUPPORTED");
    const parsed = BotsAccessPolicySchema.safeParse({ ...next, revision: next.revision + 1 });
    if (!parsed.success) fail("BOT_CONNECTIONS_LIMIT");
    this.invalidateSourceGuards();
    try {
      await this.ports.accessPolicy.save(ownerId, parsed.data);
    } catch {
      fail("BOT_CONNECTIONS_UNAVAILABLE");
    }
    return parsed.data;
  }
  private registryNames(registry: { servers: Record<string, McpServerConfig> }) {
    return Object.keys(registry.servers)
      .filter(
        (name) =>
          !isAmbleMcpServerName(name) &&
          /^[A-Za-z0-9_.-]{1,100}$/.test(name) &&
          !containsBotsSecret(name, registry.servers[name]!),
      )
      .slice(0, 128);
  }

  /**
   * ADR-0360: the Owner's Bot connection settings for this computer. Off and on are the existing
   * computer and Bot switches; "ask every time" and blocked connections are restrictions on top.
   */
  async botAccess(
    access: BotsConnectionsAccess,
    raw: unknown,
    signal?: AbortSignal,
  ): Promise<BotAccessResult | BotAskKindsResult> {
    await this.check(access, signal);
    this.owner(access);
    if (access.monitor) fail("BOT_CONNECTIONS_DENIED");
    const parsed = BotAccessRequestSchema.safeParse(raw);
    if (!parsed.success) fail("BOT_CONNECTIONS_INVALID");
    const request = parsed.data;
    return this.serial(async () => {
      await this.check(access, signal);
      const state = await this.load(access.ownerId);
      let policy = await this.accessPolicy(access.ownerId);
      if (request.action === "access_read_kinds" || request.action === "access_set_kind") {
        if (request.action === "access_set_kind") {
          await this.check(access, signal);
          policy = await this.applyAskKind(access.ownerId, state, policy, request);
        }
        await this.check(access, signal);
        return { type: "bot-ask-kinds", askEveryTime: policy.askKinds ?? [] };
      }
      if (request.action !== "access_read") {
        if (request.expectedRevision !== this.accessRevision(state, policy))
          fail("BOT_CONNECTIONS_CONFLICT");
        await this.check(access, signal);
        policy = await this.applyAccess(access.ownerId, state, policy, request);
      }
      await this.check(access, signal);
      return { type: "bot-access", access: this.accessView(state, policy) };
    });
  }
  private async applyAskKind(
    ownerId: string,
    state: BotsConnectionsState,
    policy: BotsAccessPolicy,
    request: Extract<BotAccessRequest, { action: "access_set_kind" }>,
  ) {
    const others = (policy.askKinds ?? []).filter((kind) => kind !== request.kind);
    if (request.askEveryTime === botsAccessAsksKind(policy, request.kind)) return policy;
    const kinds = request.askEveryTime ? [...others, request.kind] : others;
    const { askKinds: _askKinds, ...rest } = policy;
    const next = await this.saveAccessPolicy(
      ownerId,
      kinds.length ? { ...rest, askKinds: kinds } : rest,
    );
    if (request.askEveryTime) this.cancel(this.botAgents(state));
    return next;
  }
  private accessRevision(state: BotsConnectionsState, policy: BotsAccessPolicy) {
    return hash([
      state.global.revision,
      state.specialists.map((row) => [row.dotId, row.revision]),
      state.catalogs.map((row) => [row.dotId, row.serverName, row.revision]),
      policy.revision,
    ]);
  }
  private accessView(state: BotsConnectionsState, policy: BotsAccessPolicy): BotAccessSnapshot {
    const registry = this.ports.registrySnapshot();
    const on = (asks: boolean) => (asks ? ("ask" as const) : ("allowed" as const));
    const dotIds = new Set([
      ...state.specialists.map((row) => row.dotId),
      ...state.catalogs.map((row) => row.dotId),
    ]);
    return {
      revision: this.accessRevision(state, policy),
      host: { mode: state.global.enabled ? on(policy.askEveryTime) : "off" },
      connections: this.registryNames(registry).map((name) => ({
        name,
        transport: registry.servers[name]!.type,
        supported: botsMcpCapabilities(registry.servers[name]!).status === "supported",
        allowed: !policy.blockedServers.includes(name),
      })),
      bots: [...dotIds]
        .sort()
        .slice(0, 128)
        .map((dotId) => ({
          dotId,
          mode: state.specialists.find((row) => row.dotId === dotId)?.enabled
            ? on(policy.askBots.includes(dotId))
            : "off",
          connections: state.catalogs
            .filter((row) => row.dotId === dotId)
            .map((row) => ({ name: row.serverName, enabled: row.enabled }))
            .sort((a, b) => a.name.localeCompare(b.name))
            .slice(0, 64),
        })),
    };
  }
  /** Restrictions are saved before a switch turns on and lifted after it, so a failure stays strict. */
  private async applyAccess(
    ownerId: string,
    state: BotsConnectionsState,
    policy: BotsAccessPolicy,
    request: Exclude<
      BotAccessRequest,
      { action: "access_read" | "access_read_kinds" | "access_set_kind" }
    >,
  ): Promise<BotsAccessPolicy> {
    switch (request.action) {
      case "access_set_host":
        return this.applyHostMode(ownerId, state, policy, request.mode);
      case "access_set_host_server":
        return this.applyHostServer(ownerId, state, policy, request);
      case "access_set_bot":
        return this.applyBotMode(ownerId, state, policy, request);
      case "access_set_bot_server":
        await this.applyBotServer(ownerId, state, request);
        return policy;
    }
  }
  private botAgents(state: BotsConnectionsState, dotId?: string) {
    return state.bindings
      .filter((row) => dotId === undefined || row.dotId === dotId)
      .map((row) => row.agentId);
  }
  private async applyHostMode(
    ownerId: string,
    state: BotsConnectionsState,
    policy: BotsAccessPolicy,
    mode: BotConnectionMode,
  ) {
    let next = policy;
    if (mode === "ask" && !next.askEveryTime)
      next = await this.saveAccessPolicy(ownerId, { ...next, askEveryTime: true });
    const enabled = mode !== "off";
    if (state.global.enabled !== enabled) {
      state.global.enabled = enabled;
      state.global.revision++;
      await this.save(ownerId, state);
    }
    if (mode === "allowed" && next.askEveryTime)
      next = await this.saveAccessPolicy(ownerId, { ...next, askEveryTime: false });
    if (mode !== "allowed") this.cancel(this.botAgents(state));
    return next;
  }
  private async applyHostServer(
    ownerId: string,
    state: BotsConnectionsState,
    policy: BotsAccessPolicy,
    request: Extract<BotAccessRequest, { action: "access_set_host_server" }>,
  ) {
    const others = policy.blockedServers.filter((name) => name !== request.serverName);
    const blocked = others.length !== policy.blockedServers.length;
    if (request.allowed !== blocked) return policy;
    // Only a connection this computer has can be blocked; any saved block can be lifted.
    if (!request.allowed) this.config(state, request.serverName);
    const next = await this.saveAccessPolicy(ownerId, {
      ...policy,
      blockedServers: request.allowed ? others : [...others, request.serverName],
    });
    if (!request.allowed) this.cancel(this.botAgents(state));
    return next;
  }
  /** The Bot's existing per-connection grant. A connection it never set up gets no new grant here. */
  private async applyBotServer(
    ownerId: string,
    state: BotsConnectionsState,
    request: Extract<BotAccessRequest, { action: "access_set_bot_server" }>,
  ) {
    const catalog = state.catalogs.find(
      (row) => row.dotId === request.dotId && row.serverName === request.serverName,
    );
    if (!catalog) fail("BOT_CONNECTIONS_UNAVAILABLE");
    if (catalog.enabled === request.enabled) return;
    catalog.enabled = request.enabled;
    catalog.revision++;
    this.cancel(this.botAgents(state, request.dotId));
    await this.save(ownerId, state);
  }
  private async applyBotMode(
    ownerId: string,
    state: BotsConnectionsState,
    policy: BotsAccessPolicy,
    request: Extract<BotAccessRequest, { action: "access_set_bot" }>,
  ) {
    const { dotId, mode } = request;
    this.requireSettledCleanup(state, dotId);
    const others = policy.askBots.filter((id) => id !== dotId);
    let next = policy;
    if (mode === "ask" && others.length === next.askBots.length)
      next = await this.saveAccessPolicy(ownerId, { ...next, askBots: [...others, dotId] });
    const enabled = mode !== "off";
    let specialist = state.specialists.find((row) => row.dotId === dotId);
    if (!specialist) {
      if (this.specialistCount(state) >= 64) fail("BOT_CONNECTIONS_LIMIT");
      specialist = { dotId, enabled: false, revision: 0 };
      state.specialists.push(specialist);
    }
    if (specialist.enabled !== enabled || specialist.revision === 0) {
      specialist.enabled = enabled;
      specialist.revision++;
      await this.save(ownerId, state);
    }
    if (mode === "allowed" && others.length !== next.askBots.length)
      next = await this.saveAccessPolicy(ownerId, { ...next, askBots: others });
    if (mode !== "allowed") this.cancel(this.botAgents(state, dotId));
    return next;
  }

  async isManaged(ownerId: string, agentId: string) {
    if (ownerId !== "owner") fail("BOT_CONNECTIONS_DENIED");
    return !!(await this.ports.persistence.loadReservation(ownerId, agentId));
  }
  /** True when this Bot has any connected account or app tool bound to it. */
  async hasBindings(ownerId: string, agentId: string): Promise<boolean> {
    if (ownerId !== "owner") fail("BOT_CONNECTIONS_DENIED");
    return (await this.load(ownerId)).bindings.some((binding) => binding.agentId === agentId);
  }
  async agentTarget(access: BotsConnectionsAccess): Promise<BotConnectionTarget> {
    await this.check(access);
    if (access.actor !== "agent" || !access.agentId) fail("BOT_CONNECTIONS_DENIED");
    const binding = await this.ports.getBinding(access.ownerId, access.agentId);
    if (!binding) fail("BOT_CONNECTIONS_DENIED");
    const target = {
      agentId: binding.agentId,
      dotId: binding.dotId,
      workspaceId: binding.workspaceId,
    };
    await this.target(access, target);
    return target;
  }
  async reserveManagedAgent(access: BotsConnectionsReservationAccess, raw: BotConnectionTarget) {
    return this.serial(async () => {
      if (
        !access ||
        access.actor !== "owner" ||
        access.ownerId !== "owner" ||
        !access.callerId ||
        !(await access.authorize()) ||
        typeof access.authorizePreparedWorkspace !== "function"
      )
        fail("BOT_CONNECTIONS_DENIED");
      const target = BotConnectionTargetSchema.parse(raw);
      const check = async () => {
        if (
          this.disposed ||
          access.actor !== "owner" ||
          access.ownerId !== "owner" ||
          !access.callerId ||
          !(await access.authorize()) ||
          !(await access.authorizePreparedWorkspace(target))
        )
          fail("BOT_CONNECTIONS_DENIED");
        if (!(await access.authorize())) fail("BOT_CONNECTIONS_DENIED");
      };
      await check();
      this.invalidateSourceGuards();
      await this.ports.persistence.reserve(access.ownerId, target);
      await check();
      return target;
    });
  }
  async enrollManagedAgent(
    access: BotsConnectionsAccess,
    raw: BotConnectionEnrollment,
    signal?: AbortSignal,
  ): Promise<BotConnectionBinding> {
    return this.serial(async () => {
      this.owner(access);
      const enrollment = BotConnectionEnrollmentSchema.parse(raw);
      const current = await this.target(access, enrollment, signal);
      const reserved = await this.ports.persistence.loadReservation(
        access.ownerId,
        enrollment.agentId,
      );
      if (
        !reserved ||
        !sameTarget(reserved, enrollment) ||
        current.revision !== enrollment.pageBindingRevision
      )
        fail("BOT_CONNECTIONS_DENIED");
      const state = await this.load(access.ownerId);
      const existing = state.bindings.find((row) => row.agentId === enrollment.agentId);
      if (existing) {
        if (
          !sameTarget(existing, enrollment) ||
          existing.pageBindingRevision !== enrollment.pageBindingRevision
        )
          fail("BOT_CONNECTIONS_CONFLICT");
        const latest = await this.target(access, enrollment, signal);
        if (latest.revision !== existing.pageBindingRevision) fail("BOT_CONNECTIONS_CHANGED");
        return existing;
      }
      this.requireSettledCleanup(state, enrollment.dotId);
      if (
        state.bindings.length + state.cleanupRecoveries.length >= 512 ||
        (!state.specialists.some((row) => row.dotId === enrollment.dotId) &&
          this.specialistCount(state) >= 64)
      )
        fail("BOT_CONNECTIONS_LIMIT");
      const binding = {
        agentId: enrollment.agentId,
        dotId: enrollment.dotId,
        workspaceId: enrollment.workspaceId,
        pageBindingRevision: enrollment.pageBindingRevision,
        revision: this.allocateBindingRevision(state),
        managed: true as const,
      };
      state.bindings.push(binding);
      // Enrollment never raises an existing specialist/global ceiling. New specialist opt-in is explicit.
      if (!state.specialists.some((row) => row.dotId === enrollment.dotId))
        state.specialists.push({
          dotId: enrollment.dotId,
          enabled: enrollment.connectedApps,
          revision: 1,
        });
      await this.target(access, enrollment, signal);
      await this.save(access.ownerId, state);
      const latest = await this.target(access, enrollment, signal);
      if (latest.revision !== binding.pageBindingRevision) fail("BOT_CONNECTIONS_CHANGED");
      return binding;
    });
  }
  private cancel(agentIds: Iterable<string>) {
    this.invalidateSourceGuards();
    for (const agentId of new Set(agentIds)) {
      for (const item of this.active.values())
        if (item.agentId === agentId) item.controller.abort();
      void this.ports.cancelAgentRun(agentId).catch(() => undefined);
    }
  }
  async invalidateAgent(agentId: string) {
    this.invalidateSourceGuards();
    for (const item of this.active.values()) if (item.agentId === agentId) item.controller.abort();
    // The conversation's binding changed or ended: what was allowed for it ends too.
    await this.ports.standing?.clearAgent(agentId);
    await this.ports.cancelAgentRun(agentId);
  }
  async invalidateRegistry() {
    this.invalidateSourceGuards();
    const agents = await this.serial(async () =>
      (await this.load("owner")).bindings.map((row) => row.agentId),
    );
    for (const agentId of agents) await this.invalidateAgent(agentId);
  }
  dispose() {
    this.invalidateSourceGuards();
    this.disposed = true;
    this.cancel([...this.active.values()].map((item) => item.agentId));
  }

  private async snapshot(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    target: BotConnectionTarget,
  ): Promise<BotConnectionSnapshot> {
    const page = await this.target(access, target);
    const registry = this.ports.registrySnapshot();
    const policy = await this.accessPolicy(access.ownerId);
    const servers = this.registryNames(registry)
      .filter((name) => {
        const config = registry.servers[name];
        return access.actor === "owner" || !config || !this.ports.planRefuses?.(name, config);
      })
      .map((name) => {
        const current = this.config(state, name);
        const catalog = state.catalogs.find(
          (row) => row.dotId === target.dotId && row.serverName === name,
        );
        return {
          name,
          transport: current.config.type,
          supported: botsMcpCapabilities(current.config).status === "supported",
          configRevision: current.revision,
          enabled: catalog?.enabled ?? false,
          catalogRevision: catalog?.revision ?? 0,
          toolCount: catalog?.tools.length ?? 0,
          resourceCount: catalog?.resources?.length ?? 0,
          capabilities: botsMcpCapabilities(current.config),
          stale: !catalog || catalog.configRevision !== current.revision,
        };
      })
      .filter(
        (row) =>
          access.actor === "owner" ||
          (row.enabled && !row.stale && row.supported && !policy.blockedServers.includes(row.name)),
      );
    const visibleServers = access.monitor
      ? servers.filter((row) =>
          access.monitor!.sources.some(
            (source) => source.serverName === row.name && sameTarget(source.target, target),
          ),
        )
      : servers;
    const specialist = state.specialists.find((row) => row.dotId === target.dotId);
    return {
      target,
      binding: state.bindings.find((row) => sameTarget(row, target)) ?? null,
      currentPageBindingRevision: page.revision,
      nativeMcpSuppressed: await this.ports.nativeMcpSuppressed(target.agentId),
      global: state.global,
      specialist: { enabled: specialist?.enabled ?? false, revision: specialist?.revision ?? 0 },
      servers: visibleServers,
      actions: state.actions
        .filter(
          (row) =>
            sameTarget(row.target, target) &&
            (access.actor === "owner" || row.requestedBy === access.callerId),
        )
        .slice(-128)
        .toReversed()
        .map(summary),
      retiredThrough: state.retiredThrough,
      ...(await this.standingView(access, target)),
    };
  }
  async execute(
    access: BotsConnectionsAccess,
    raw: unknown,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    await this.check(access, signal);
    access = await this.monitorAccess(access);
    await this.check(access, signal);
    const parsed = BotConnectionsRequestSchema.safeParse(raw);
    if (!parsed.success) fail("BOT_CONNECTIONS_INVALID");
    const request = parsed.data;
    const dispatched = await this.dispatch(access, request, signal);
    const guard = await this.assertDelivery(access, request, dispatched, signal);
    if (guard) guard();
    return this.annotate(dispatched);
  }
  /** Monitored action output returns a retained guard; invoke it at actual output after every await. */
  async assertDelivery(
    access: BotsConnectionsAccess,
    request: BotConnectionsRequest,
    result: BotConnectionsResult,
    signal?: AbortSignal,
  ): Promise<void | BotsConnectionMonitorSourceGuard> {
    await this.check(access, signal);
    access = await this.monitorAccess(access);
    return this.serial(async () => {
      await this.check(access, signal);
      if (
        [
          "retire_actions",
          "list_history",
          "remove_binding",
          "recover_binding",
          "cleanup_binding",
        ].includes(request.action)
      ) {
        await this.historicalOwner(access, request.target, signal);
        if (request.action === "recover_binding" || request.action === "cleanup_binding") {
          await this.assertCleanupDelivery(access, request, result, signal);
        }
        return;
      }
      // Agent data and actual service results require current grants again after adapter/persistence awaits.
      let guard: BotsConnectionMonitorSourceGuard | void = undefined;
      if (
        access.actor === "agent" ||
        (result.type === "action" && (result.action.result !== null || result.action.monitorEffect))
      ) {
        guard = await this.assertDataDelivery(access, request, result, signal);
      }
      const page = await this.target(access, request.target, signal);
      if (result.type === "monitor-source") {
        const state = await this.load(access.ownerId);
        await this.assertSource(access, state, result.source, signal);
      }
      if (
        result.type === "snapshot" &&
        (!sameTarget(result.snapshot.target, request.target) ||
          result.snapshot.currentPageBindingRevision !== page.revision)
      )
        fail("BOT_CONNECTIONS_CHANGED");
      if (result.type === "action") {
        if (!sameTarget(result.action.target, request.target)) fail("BOT_CONNECTIONS_DENIED");
        this.caller(access, result.action);
        // Only an authorized owner's explicitly stale, result-free review may expose old arguments.
        const staleReview =
          access.actor === "owner" &&
          request.action === "read_action" &&
          result.action.result === null &&
          result.action.code === "BOT_CONNECTIONS_CHANGED";
        if (!staleReview && result.action.pageBindingRevision !== page.revision)
          fail("BOT_CONNECTIONS_CHANGED");
      }
      this.assertAgentResultPlan(access, request, result);
      if (guard) guard();
      return guard;
    });
  }
  private assertAgentResultPlan(
    access: BotsConnectionsAccess,
    request: BotConnectionsRequest,
    result: BotConnectionsResult,
  ): void {
    if (access.actor !== "agent") return;
    const registry = this.ports.registrySnapshot();
    if (result.type === "snapshot") {
      for (const server of result.snapshot.servers) this.assertPlan(server.name, registry);
    } else if ((result.type === "catalog" || result.type === "tool") && "serverName" in request) {
      this.assertPlan(request.serverName, registry);
    }
  }
  private async assertCleanupDelivery(
    access: BotsConnectionsAccess,
    request: Extract<BotConnectionsRequest, { action: "recover_binding" | "cleanup_binding" }>,
    result: BotConnectionsResult,
    signal?: AbortSignal,
  ): Promise<void> {
    const state = await this.load(access.ownerId);
    const binding = state.bindings.find((row) => sameTarget(row, request.target));
    if (
      result.type === "binding-recovery" &&
      result.cleanup &&
      (!binding ||
        binding.revision !== result.cleanup.bindingRevision ||
        binding.pageBindingRevision !== result.cleanup.pageBindingRevision ||
        !(await this.inactive(access, request.target, signal)))
    )
      fail("BOT_CONNECTIONS_CHANGED");
    if (result.type === "unbound" && binding) fail("BOT_CONNECTIONS_CHANGED");
    if (request.action === "cleanup_binding") {
      const recovery = state.cleanupRecoveries.find((row) =>
        sameTarget(row.binding, request.target),
      );
      if (recovery) {
        if (
          recovery.binding.revision !== request.expectedRevision ||
          recovery.binding.pageBindingRevision !== request.expectedPageBindingRevision
        )
          fail("BOT_CONNECTIONS_CHANGED");
        await this.finishCleanup(access, state, recovery, signal);
      }
      // Repeated adapter gates on completed, result-free cleanup only require current owner/reservation.
    }
    await this.historicalOwner(access, request.target, signal);
  }
  private async assertDataDelivery(
    access: BotsConnectionsAccess,
    request: BotConnectionsRequest,
    result: BotConnectionsResult,
    signal?: AbortSignal,
  ): Promise<void | BotsConnectionMonitorSourceGuard> {
    const state = await this.load(access.ownerId);
    if (result.type === "action") {
      const generation = this.metadataGeneration;
      const registryRevision = this.ports.registrySnapshot().revision;
      const row = this.action(state, request.target, result.action.id);
      this.caller(access, row);
      if (row.digest !== result.action.digest || row.status !== result.action.status)
        fail("BOT_CONNECTIONS_CHANGED");
      if (botsJson(row.monitorEffect ?? null) !== botsJson(result.action.monitorEffect ?? null))
        fail("BOT_CONNECTIONS_CHANGED");
      const { monitor } = await this.exact(access, state, row, signal);
      const guard = this.actionSourceGuard(
        state,
        row,
        monitor,
        generation,
        registryRevision,
        signal,
      );
      if (guard) guard();
      return guard;
    } else {
      await this.usable(access, state, request.target, signal);
      if (result.type === "catalog" || result.type === "tool") {
        if (!("serverName" in request)) fail("BOT_CONNECTIONS_DENIED");
        await this.assertServerAllowed(access, request.serverName);
        const catalog = this.catalog(state, request.target, request.serverName);
        const revision =
          result.type === "catalog" ? result.catalog.revision : result.catalogRevision;
        const configRevision =
          result.type === "catalog" ? result.catalog.configRevision : result.configRevision;
        if (
          !catalog.enabled ||
          catalog.revision !== revision ||
          catalog.configRevision !== configRevision ||
          this.config(state, request.serverName).revision !== configRevision
        )
          fail("BOT_CONNECTIONS_CHANGED");
      }
    }
  }
  private actionSourceGuard(
    state: BotsConnectionsState,
    row: BotConnectionAction,
    monitor: ValidatedMonitorSource | undefined,
    generation: symbol,
    registryRevision: string,
    signal?: AbortSignal,
  ): BotsConnectionMonitorSourceGuard | undefined {
    if (!row.monitorEffect) return undefined;
    if (!monitor || typeof monitor.context.assertCurrent !== "function")
      fail("BOT_CONNECTIONS_DENIED");
    const effect = { ...row.monitorEffect };
    const context = monitor.context;
    const expiresAt = context.expiresAt;
    const rule = botsJson(context.rule ?? null);
    const collectionDeadline = row.status !== "result" ? context.rule?.deadlineAt : undefined;
    return this.sourceGuard(state, [monitor.source], generation, registryRevision, () => {
      if (signal?.aborted) fail("BOT_CONNECTIONS_DENIED");
      context.assertCurrent();
      if (expiresAt <= this.now()) fail("BOT_CONNECTIONS_EXPIRED");
      if (botsJson(context.rule ?? null) !== rule) fail("BOT_CONNECTIONS_CHANGED");
      if (collectionDeadline !== undefined && collectionDeadline <= this.now())
        fail("BOT_CONNECTIONS_EXPIRED");
      if (
        context.responsibilityId !== effect.responsibilityId ||
        context.revision !== effect.revision ||
        context.wakeId !== effect.wakeId ||
        !context.sources.some((source) => source.seal === effect.sourceSeal)
      )
        fail("BOT_CONNECTIONS_CHANGED");
    });
  }
  private async validateActionSource(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    row: BotConnectionAction,
    signal?: AbortSignal,
  ) {
    const generation = this.metadataGeneration;
    const registryRevision = this.ports.registrySnapshot().revision;
    const { monitor } = await this.exact(access, state, row, signal);
    const guard = this.actionSourceGuard(state, row, monitor, generation, registryRevision, signal);
    if (guard) guard();
    return guard;
  }
  private async dispatch(
    access: BotsConnectionsAccess,
    request: BotConnectionsRequest,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    if (request.action === "refresh_catalog") return this.refresh(access, request, signal);
    if (
      request.action === "run_action" ||
      (request.action === "decide_action" && request.decision === "approve")
    )
      return this.run(access, request, signal);
    return this.serial<BotConnectionsResult>(async () => {
      if (
        request.action === "retire_actions" ||
        request.action === "list_history" ||
        request.action === "remove_binding" ||
        request.action === "recover_binding" ||
        request.action === "cleanup_binding"
      )
        await this.historicalOwner(access, request.target, signal);
      else await this.target(access, request.target, signal);
      const state = await this.load(access.ownerId);
      return this.dispatchStored(access, request, state, signal);
    });
  }

  private async dispatchStored(
    access: BotsConnectionsAccess,
    request: BotConnectionsRequest,
    state: BotsConnectionsState,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    if (request.action === "list_history")
      return {
        type: "history",
        actions: state.actions.filter((row) => sameTarget(row.target, request.target)).map(summary),
      };
    if (request.action === "recover_binding")
      return this.recoverBinding(access, state, request, signal);
    if (request.action === "cleanup_binding")
      return this.cleanupBinding(access, state, request, signal);
    if (request.action === "snapshot") {
      if (access.actor === "agent") await this.usable(access, state, request.target, signal);
      return { type: "snapshot", snapshot: await this.snapshot(access, state, request.target) };
    }
    if (
      [
        "set_global",
        "set_specialist",
        "remove_binding",
        "rebind_agent",
        "set_server",
        "set_tool",
        "set_resource",
        "capture_monitor_source",
        "decide_action",
        "retire_actions",
        "revoke_standing",
      ].includes(request.action)
    )
      this.owner(access);
    if (isSettingsRequest(request)) return this.updateSettings(access, state, request, signal);
    switch (request.action) {
      case "remove_binding":
        return this.removeBinding(access, state, request, signal);
      case "read_catalog":
      case "describe_tool":
        return this.readCatalog(access, state, request, signal);
      case "capture_monitor_source":
        return this.captureSource(access, state, request, signal);
      case "prepare_action":
      case "prepare_resource":
        return this.prepareAction(access, state, request, signal);
      case "read_action":
      case "decide_action":
        return this.readAction(access, state, request, signal);
      case "retire_actions":
        return this.retireActions(access, state, request, signal);
      case "revoke_standing":
        await this.revokeStanding(access, request);
        return { type: "snapshot", snapshot: await this.snapshot(access, state, request.target) };
    }
    await this.target(access, request.target, signal);
    await this.save(access.ownerId, state);
    return { type: "snapshot", snapshot: await this.snapshot(access, state, request.target) };
  }
  private async updateSettings(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    request: ConnectionSettingsRequest,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    switch (request.action) {
      case "set_global":
      case "set_specialist":
        await this.setPolicy(access, state, request, signal);
        break;
      case "rebind_agent":
        await this.rebindAgent(access, state, request, signal);
        break;
      case "set_server":
      case "set_tool":
      case "set_resource":
        await this.setCatalogPolicy(access, state, request, signal);
        break;
    }
    await this.target(access, request.target, signal);
    await this.save(access.ownerId, state);
    return { type: "snapshot", snapshot: await this.snapshot(access, state, request.target) };
  }

  private async captureSource(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    request: Extract<BotConnectionsRequest, { action: "capture_monitor_source" }>,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    await this.usable(access, state, request.target, signal);
    const catalog = this.catalog(state, request.target, request.serverName);
    const binding = state.bindings.find((row) => row.agentId === request.target.agentId)!;
    if (
      catalog.revision !== request.expectedCatalogRevision ||
      catalog.configRevision !== request.expectedConfigRevision
    )
      fail("BOT_CONNECTIONS_CHANGED");
    if (request.expiresAt <= this.now() || request.expiresAt > this.now() + 366 * 86400000)
      fail("BOT_CONNECTIONS_INVALID");
    if (
      request.operation.kind === "tool" &&
      containsBotsSecret(
        botsJson(request.operation.arguments),
        this.config(state, request.serverName).config,
      )
    )
      fail("BOT_CONNECTIONS_INVALID");
    const body = {
      target: request.target,
      serverName: request.serverName,
      pageBindingRevision: binding.pageBindingRevision,
      bindingRevision: binding.revision,
      globalRevision: state.global.revision,
      specialistRevision: state.specialists.find((row) => row.dotId === request.target.dotId)!
        .revision,
      catalogRevision: catalog.revision,
      configRevision: catalog.configRevision,
      operation: JSON.parse(botsJson(request.operation)),
      scope: "exact-operation" as const,
      expiresAt: request.expiresAt,
    };
    const source: BotConnectionMonitorSource = { ...body, seal: this.sourceSeal(state, body) };
    await this.assertSource(access, state, source, signal);
    return { type: "monitor-source", source };
  }

  private async recoverBinding(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    request: Extract<BotConnectionsRequest, { action: "recover_binding" }>,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    const recovery = state.cleanupRecoveries.find((row) => sameTarget(row.binding, request.target));
    if (recovery) {
      this.restoreCleanup(state, recovery);
      try {
        await this.save(access.ownerId, state);
      } catch {
        fail("BOT_CONNECTIONS_UNKNOWN");
      }
      await this.historicalOwner(access, request.target, signal);
    }
    const binding = state.bindings.find((row) => sameTarget(row, request.target));
    const eligible = await this.inactive(access, request.target, signal);
    return {
      type: "binding-recovery",
      target: request.target,
      cleanup:
        binding && eligible
          ? {
              bindingRevision: binding.revision,
              pageBindingRevision: binding.pageBindingRevision,
            }
          : null,
    };
  }

  private async cleanupBinding(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    request: Extract<BotConnectionsRequest, { action: "cleanup_binding" }>,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    this.requireSettledCleanup(state, request.target.dotId);
    const binding = state.bindings.find((row) => sameTarget(row, request.target));
    if (
      !binding ||
      binding.revision !== request.expectedRevision ||
      binding.pageBindingRevision !== request.expectedPageBindingRevision
    )
      fail("BOT_CONNECTIONS_CONFLICT");
    if (!(await this.inactive(access, request.target, signal))) fail("BOT_CONNECTIONS_CHANGED");
    await this.historicalOwner(access, request.target, signal);
    if (!(await this.inactive(access, request.target, signal))) fail("BOT_CONNECTIONS_CHANGED");
    if (state.cleanupRecoveries.length >= 16) fail("BOT_CONNECTIONS_LIMIT");
    const rollbackRevision = this.allocateBindingRevision(state);
    const lastBinding = !state.bindings.some(
      (row) => row.agentId !== binding.agentId && row.dotId === binding.dotId,
    );
    const recovery = {
      binding,
      restoreRevision: rollbackRevision,
      catalogs: lastBinding ? state.catalogs.filter((row) => row.dotId === binding.dotId) : [],
      specialist: lastBinding
        ? (state.specialists.find((row) => row.dotId === binding.dotId) ?? null)
        : null,
    };
    state.cleanupRecoveries.push(recovery);
    this.dropBinding(state, binding);
    // The atomic removal write carries the original settings, even if its acknowledgement is lost.
    try {
      await this.save(access.ownerId, state);
    } catch {
      fail("BOT_CONNECTIONS_UNKNOWN");
    }
    // The common final delivery gate owns the post-save proof/compensation and backup retirement.
    return { type: "unbound", target: request.target };
  }

  private async setPolicy(
    _access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    request: Extract<BotConnectionsRequest, { action: "set_global" | "set_specialist" }>,
    _signal?: AbortSignal,
  ): Promise<void> {
    let policy:
      | BotsConnectionsState["global"]
      | BotsConnectionsState["specialists"][number]
      | undefined =
      request.action === "set_global"
        ? state.global
        : state.specialists.find((row) => row.dotId === request.target.dotId);
    if ((policy?.revision ?? 0) !== request.expectedRevision) fail("BOT_CONNECTIONS_CONFLICT");
    if (!policy) {
      if (
        this.specialistCount(state) >= 64 &&
        !state.cleanupRecoveries.some((row) => row.specialist?.dotId === request.target.dotId)
      )
        fail("BOT_CONNECTIONS_LIMIT");
      const specialist = { dotId: request.target.dotId, enabled: false, revision: 0 };
      state.specialists.push(specialist);
      policy = specialist;
    }
    policy.enabled = request.enabled;
    policy.revision++;
    this.cancel(
      state.bindings
        .filter((row) => request.action === "set_global" || row.dotId === request.target.dotId)
        .map((row) => row.agentId),
    );
  }

  private async rebindAgent(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    request: Extract<BotConnectionsRequest, { action: "rebind_agent" }>,
    signal?: AbortSignal,
  ): Promise<void> {
    const binding = state.bindings.find((row) => sameTarget(row, request.target));
    const page = await this.target(access, request.target, signal);
    const reserved = await this.ports.persistence.loadReservation(
      access.ownerId,
      request.target.agentId,
    );
    if (
      !reserved ||
      !sameTarget(reserved, request.target) ||
      !binding ||
      binding.revision !== request.expectedRevision
    )
      fail("BOT_CONNECTIONS_CONFLICT");
    binding.pageBindingRevision = page.revision;
    binding.revision = this.allocateBindingRevision(state);
    this.cancel([binding.agentId]);
    for (const row of state.actions.filter((entry) => sameTarget(entry.target, request.target))) {
      if (["pending", "ready"].includes(row.status)) {
        row.status = "declined";
        row.code = "BOT_CONNECTIONS_CHANGED";
      }
    }
  }

  private async removeBinding(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    request: Extract<BotConnectionsRequest, { action: "remove_binding" }>,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    this.requireSettledCleanup(state, request.target.dotId);
    const binding = state.bindings.find((row) => row.agentId === request.target.agentId);
    if (
      !binding ||
      !sameTarget(binding, request.target) ||
      binding.revision !== request.expectedRevision
    )
      fail("BOT_CONNECTIONS_CONFLICT");
    this.dropBinding(state, binding);
    await this.historicalOwner(access, request.target, signal);
    await this.save(access.ownerId, state);
    return { type: "unbound", target: request.target };
  }

  private async readCatalog(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    request: Extract<BotConnectionsRequest, { action: "read_catalog" | "describe_tool" }>,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    await this.usable(access, state, request.target, signal);
    if (access.actor === "agent") this.assertPlan(request.serverName);
    const catalog = this.catalog(state, request.target, request.serverName);
    if (this.config(state, request.serverName).revision !== catalog.configRevision)
      fail("BOT_CONNECTIONS_CHANGED");
    // The Owner may still review a blocked or ask-first connection; a Bot is held to both.
    if (access.actor === "agent") await this.assertServerAllowed(access, request.serverName);
    const policy = access.actor === "agent" ? await this.accessPolicy(access.ownerId) : null;
    const asks = (toolName: string) =>
      !!policy && botsAccessAsks(policy, request.target.dotId, this.kindOf({ toolName }));
    if (request.action === "read_catalog") {
      if (access.actor === "agent" && !catalog.enabled) fail("BOT_CONNECTIONS_DENIED");
      const view = catalogView(catalog, this.ownerOnly(catalog.serverName));
      const scoped = access.monitor
        ? {
            ...view,
            tools: view.tools.filter((row) =>
              access.monitor!.sources.some(
                (source) =>
                  source.serverName === request.serverName &&
                  source.operation.kind === "tool" &&
                  source.operation.name === row.name,
              ),
            ),
            resources: view.resources?.filter((row) =>
              access.monitor!.sources.some(
                (source) =>
                  source.serverName === request.serverName &&
                  source.operation.kind === "resource" &&
                  source.operation.uri === row.uri,
              ),
            ),
          }
        : view;
      return {
        type: "catalog",
        catalog:
          access.actor === "agent"
            ? {
                ...scoped,
                tools: scoped.tools
                  .filter((row) => row.enabled)
                  .map((row) =>
                    Object.assign({}, row, asks(row.name) && { requiresApproval: true }),
                  ),
                resources: scoped.resources?.filter((row) => row.enabled),
              }
            : view,
      };
    }
    if (!catalog.enabled) fail("BOT_CONNECTIONS_DENIED");
    const tool = catalog.tools.find((row) => row.name === request.toolName && row.enabled);
    if (!tool) fail("BOT_CONNECTIONS_DENIED");
    if (
      access.monitor &&
      !access.monitor.sources.some(
        (source) =>
          source.serverName === request.serverName &&
          source.operation.kind === "tool" &&
          source.operation.name === request.toolName,
      )
    )
      fail("BOT_CONNECTIONS_DENIED");
    const { inputSchema, approvalReviewed: _reviewed, ...view } = tool;
    return {
      type: "tool",
      tool: {
        ...view,
        requiresApproval:
          asks(tool.name) || this.ownerOnly(request.serverName) || needsApproval(tool),
      },
      inputSchema,
      catalogRevision: catalog.revision,
      configRevision: catalog.configRevision,
    };
  }

  private async setCatalogPolicy(
    _access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    request: Extract<BotConnectionsRequest, { action: "set_server" | "set_tool" | "set_resource" }>,
    _signal?: AbortSignal,
  ): Promise<void> {
    const catalog = this.catalog(state, request.target, request.serverName);
    if (catalog.revision !== request.expectedRevision) fail("BOT_CONNECTIONS_CONFLICT");
    if (request.action === "set_server") catalog.enabled = request.enabled;
    else if (request.action === "set_resource") {
      const resource = catalog.resources?.find((row) => row.uri === request.uri);
      if (!resource) fail("BOT_CONNECTIONS_UNAVAILABLE");
      resource.enabled = request.enabled;
    } else {
      const tool = catalog.tools.find((row) => row.name === request.toolName);
      if (!tool) fail("BOT_CONNECTIONS_UNAVAILABLE");
      tool.enabled = request.enabled;
      tool.requiresApproval = this.ownerOnly(request.serverName) || request.requiresApproval;
      tool.approvalReviewed = true;
      // The Owner changed this tool, so what they allowed before for it ends (removal path).
      await this.ports.standing?.clearTool({
        dotId: request.target.dotId,
        serverName: request.serverName,
        toolName: request.toolName,
      });
    }
    catalog.revision++;
    this.cancel(
      state.bindings.filter((row) => row.dotId === request.target.dotId).map((row) => row.agentId),
    );
  }

  private preparationInput(
    state: BotsConnectionsState,
    request: Extract<BotConnectionsRequest, { action: "prepare_action" | "prepare_resource" }>,
    asks: boolean,
  ) {
    const catalog = this.catalog(state, request.target, request.serverName);
    const selected = this.config(state, request.serverName);
    const resourceUri = request.action === "prepare_resource" ? request.uri : undefined;
    const toolName = request.action === "prepare_resource" ? "__resource_read" : request.toolName;
    const tool = resourceUri
      ? {
          enabled: catalog.resources?.some((row) => row.uri === resourceUri && row.enabled),
          requiresApproval: false,
          inputSchema: '{"type":"object","additionalProperties":false}',
        }
      : catalog.tools.find((row) => row.name === toolName);
    if (!catalog.enabled || !tool?.enabled) fail("BOT_CONNECTIONS_DENIED");
    const requiresApproval =
      asks || this.ownerOnly(request.serverName) || (resourceUri ? false : needsApproval(tool));
    if (
      catalog.revision !== request.expectedCatalogRevision ||
      selected.revision !== request.expectedConfigRevision ||
      catalog.configRevision !== selected.revision
    )
      fail("BOT_CONNECTIONS_CHANGED");
    const args = JSON.parse(
      botsJson(request.action === "prepare_action" ? request.arguments : {}),
    ) as Record<string, unknown>;
    if (containsBotsSecret(JSON.stringify(args), selected.config)) fail("BOT_CONNECTIONS_INVALID");
    validateArguments(tool.inputSchema, args);
    return { catalog, selected, resourceUri, toolName, tool, requiresApproval, args };
  }

  private claimMonitorSequence(
    state: BotsConnectionsState,
    access: BotsConnectionsAccess,
    request: Pick<BotConnectionAction, "target" | "serverName">,
    input: {
      toolName: string;
      resourceUri: string | undefined;
      args: Record<string, unknown>;
      configRevision: string;
      monitorEffect: NonNullable<BotConnectionAction["monitorEffect"]>;
    },
  ): BotConnectionAction | undefined {
    const { toolName, resourceUri, args, configRevision, monitorEffect } = input;
    const previous = state.actions.find(
      (row) =>
        row.monitorEffect?.responsibilityId === monitorEffect.responsibilityId &&
        row.monitorEffect.sequence === monitorEffect.sequence,
    );
    if (previous) {
      if (
        !sameTarget(previous.target, request.target) ||
        previous.requestedBy !== access.callerId ||
        previous.serverName !== request.serverName ||
        previous.toolName !== toolName ||
        botsJson(previous.arguments) !== botsJson(args) ||
        botsJson(previous.monitorEffect) !== botsJson(monitorEffect) ||
        previous.resourceUri !== resourceUri
      )
        fail("BOT_CONNECTIONS_CONFLICT");
      return previous;
    }
    const unresolved = state.actions.find(
      (row) =>
        sameTarget(row.target, request.target) &&
        row.serverName === request.serverName &&
        row.configRevision === configRevision &&
        row.toolName === toolName &&
        row.resourceUri === resourceUri &&
        botsJson(row.arguments) === botsJson(args) &&
        ["pending", "ready", "running", "unknown"].includes(row.status),
    );
    if (unresolved)
      fail(
        unresolved.status === "unknown"
          ? "BOT_CONNECTIONS_UNKNOWN"
          : "BOT_CONNECTIONS_APPROVAL_REQUIRED",
      );
    let cursor = state.monitorCursors.find((row) => row.id === monitorEffect.responsibilityId);
    if (!cursor) {
      if (state.monitorCursors.length >= 512) fail("BOT_CONNECTIONS_LIMIT");
      cursor = { id: monitorEffect.responsibilityId, nextSequence: 1 };
      state.monitorCursors.push(cursor);
    }
    if (monitorEffect.sequence < cursor.nextSequence) fail("BOT_CONNECTIONS_RETIRED");
    if (
      monitorEffect.sequence !== cursor.nextSequence ||
      cursor.nextSequence >= Number.MAX_SAFE_INTEGER
    )
      fail("BOT_CONNECTIONS_CONFLICT");
    cursor.nextSequence++;
    return undefined;
  }

  private async prepareAction(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    request: Extract<BotConnectionsRequest, { action: "prepare_action" | "prepare_resource" }>,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    if (access.monitor?.rule) fail("BOT_CONNECTIONS_DENIED");
    const before = state.nextSequence;
    const result = await this.prepareStoredAction(access, state, request, signal);
    if (before !== state.nextSequence) {
      await this.target(access, request.target, signal);
      await this.save(access.ownerId, state);
    }
    return result;
  }
  /** Mutates only the caller-held metadata snapshot; rule mapping commits with its actions. */
  private async prepareStoredAction(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    request: Extract<BotConnectionsRequest, { action: "prepare_action" | "prepare_resource" }>,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    const binding = await this.usable(access, state, request.target, signal);
    this.assertPlan(request.serverName);
    await this.assertServerAllowed(access, request.serverName);
    const { catalog, selected, resourceUri, toolName, tool, requiresApproval, args } =
      this.preparationInput(
        state,
        request,
        await this.asks(
          access.ownerId,
          request.target.dotId,
          request.action === "prepare_resource"
            ? { toolName: "__resource_read", resourceUri: request.uri }
            : { toolName: request.toolName },
        ),
      );
    const source = await this.monitorSource(
      access,
      state,
      request.target,
      request.serverName,
      resourceUri
        ? { kind: "resource", uri: resourceUri }
        : { kind: "tool", name: toolName, arguments: args },
      signal,
    );
    const monitorEffect = monitorEffectFor(access.monitor, source, request.effectSequence);
    if (monitorEffect) {
      const cached = this.claimMonitorSequence(state, access, request, {
        toolName,
        resourceUri,
        args,
        configRevision: selected.revision,
        monitorEffect,
      });
      if (cached) return { type: "action", action: cached };
    }
    const previous = state.actions.find(
      (row) =>
        sameTarget(row.target, request.target) &&
        row.requestedBy === access.callerId &&
        row.serverName === request.serverName &&
        row.toolName === toolName &&
        !row.monitorEffect &&
        !monitorEffect &&
        row.resourceUri === resourceUri &&
        // A held action made under an older ask setting is never handed back.
        (row.requiresApproval === requiresApproval ||
          ["running", "unknown"].includes(row.status)) &&
        ["pending", "ready", "running", "unknown"].includes(row.status) &&
        // A read whose outcome is unknown changed nothing, so it can be tried again.
        !(row.status === "unknown" && (resourceUri || isBotsReadActionName(toolName))) &&
        botsJson(row.arguments) === botsJson(args),
    );
    if (previous) return { type: "action", action: previous };
    // Only settled monitor receipts compact automatically. Pending decisions and unknown effects survive.
    if (monitorEffect && state.actions.length >= 192) {
      const compact = state.actions
        .filter(
          (row) =>
            row.monitorEffect &&
            ["result", "declined", "expired"].includes(row.status) &&
            !ruleActionPinned(state.ruleChecks, row.id),
        )
        .slice(0, Math.max(0, state.actions.length - 160));
      this.compactActions(state, compact);
    }
    // The cap is shared by every Bot of this owner. Pending decisions and unknown effects survive.
    if (state.actions.length >= 256)
      this.compactActions(
        state,
        state.actions
          .filter(
            (row) =>
              ["result", "declined", "expired"].includes(row.status) &&
              !ruleActionPinned(state.ruleChecks, row.id),
          )
          .slice(0, state.actions.length - 224),
      );
    if (state.actions.length >= 256 || state.nextSequence >= Number.MAX_SAFE_INTEGER)
      fail("BOT_CONNECTIONS_LIMIT");
    const sequence = state.nextSequence++;
    const createdAt = this.now();
    const action: BotConnectionAction = {
      id: `${state.epoch}.${sequence}`,
      sequence,
      digest: "0".repeat(64),
      target: request.target,
      requestedBy: access.callerId,
      serverName: request.serverName,
      toolName,
      ...(resourceUri ? { resourceUri } : {}),
      ...(monitorEffect ? { monitorEffect } : {}),
      pageBindingRevision: binding.pageBindingRevision,
      bindingRevision: binding.revision,
      globalRevision: state.global.revision,
      specialistRevision: state.specialists.find((row) => row.dotId === request.target.dotId)!
        .revision,
      catalogRevision: catalog.revision,
      configRevision: selected.revision,
      requiresApproval,
      inputSchema: tool.inputSchema,
      arguments: args,
      createdAt,
      expiresAt: createdAt + TTL,
      status: requiresApproval ? "pending" : "ready",
      decidedBy: null,
      result: null,
      code: null,
    };
    action.digest = hash(frozen(action));
    // A standing answer the Owner gave on an earlier card lets this exact tool through. The action
    // still says it asks (`requiresApproval`); `run` rechecks the answer itself.
    if (requiresApproval && (await this.standingScope(action))) action.status = "ready";
    state.actions.push(action);
    return { type: "action", action };
  }

  /**
   * The Owner's standing answers for this Bot (ADR-0173). Only an Owner caller sees them: an agent's
   * snapshot never carries them. An unreadable saved list is reported as unavailable, not as empty.
   */
  private async standingView(
    access: BotsConnectionsAccess,
    target: BotConnectionTarget,
  ): Promise<{ standing?: BotConnectionSnapshot["standing"] }> {
    const standing = this.ports.standing;
    if (!standing || access.actor !== "owner" || access.monitor) return {};
    try {
      return {
        standing: {
          entries: await standing.list({ dotId: target.dotId, agentId: target.agentId }),
        },
      };
    } catch {
      return { standing: { entries: [], unavailable: true } };
    }
  }

  /** Turn one standing answer off. Owner only (checked by the caller); a tightening, so audit is best effort. */
  private async revokeStanding(
    access: BotsConnectionsAccess,
    request: Extract<BotConnectionsRequest, { action: "revoke_standing" }>,
  ): Promise<void> {
    this.owner(access);
    const standing = this.ports.standing;
    if (!standing) fail("BOT_CONNECTIONS_UNSUPPORTED");
    let removed;
    try {
      removed = await standing.revoke(request.standingId, {
        dotId: request.target.dotId,
        agentId: request.target.agentId,
      });
    } catch {
      fail("BOT_CONNECTIONS_UNAVAILABLE");
    }
    if (!removed) fail("BOT_CONNECTIONS_UNAVAILABLE");
    try {
      await this.ports.audit?.startRun({
        botId: request.target.agentId,
        initiator: { kind: "person", sourceId: access.callerId },
        action: `connection.standing.off:${removed.serverName}/${removed.toolName}`,
      });
    } catch {
      // The answer is already off; a missing audit row never turns it back on.
    }
  }

  private standingKey(row: BotConnectionAction) {
    return {
      agentId: row.target.agentId,
      dotId: row.target.dotId,
      serverName: row.serverName,
      toolName: row.toolName,
      configRevision: row.configRevision,
      schemaHash: botsSchemaHash(row.inputSchema),
    };
  }

  /** The kind of a stored action, from its tool name. A resource read is never a held action. */
  private kindOf(row: Pick<BotConnectionAction, "toolName" | "resourceUri">): BotsActionKind {
    return row.resourceUri ? "other" : classifyBotsActionKind(row.toolName);
  }

  /** The standing answer that covers this exact action right now, or null. Fails closed. */
  private async standingScope(row: BotConnectionAction): Promise<BotsStandingScope | null> {
    const standing = this.ports.standing;
    if (!standing || this.ownerOnly(row.serverName) || !standingAllowed(this.kindOf(row)))
      return null;
    // ADR-0360: under "ask every time" an earlier answer waits until the setting is turned off.
    if (await this.asks("owner", row.target.dotId, row)) return null;
    return standing.matches(this.standingKey(row));
  }

  /** Display fields for a client that advertised `botApprovalAnswers`; never stored. */
  private async annotate(result: BotConnectionsResult): Promise<BotConnectionsResult> {
    if (result.type !== "action") return result;
    const row = result.action;
    const kind = this.kindOf(row);
    const standing = row.requiresApproval ? await this.standingScope(row) : null;
    const asks = await this.asks("owner", row.target.dotId, row);
    // The denial is host state for the card and the decision log; it is never a wire field, so a
    // previous-release client's strict schema does not see it.
    const visible = { ...row };
    delete visible.reviewerDenied;
    return {
      ...result,
      action: {
        ...visible,
        kind,
        ...(row.status === "pending" && row.requiresApproval
          ? {
              answers: (row.reviewerDenied || asks || this.ownerOnly(row.serverName)
                ? ["once"]
                : [...offeredAnswers(kind, !!this.ports.standing)]) as (
                | "once"
                | "conversation"
                | "always"
              )[],
            }
          : {}),
        ...(standing && row.status === "ready" ? { standing } : {}),
      },
    };
  }

  private async readAction(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    request: Extract<BotConnectionsRequest, { action: "read_action" | "decide_action" }>,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    const action = this.action(state, request.target, request.actionId);
    this.caller(access, action);
    if (request.action === "decide_action") {
      // An answer other than a plain decline is meaningless here: standing answers only allow.
      if (request.answer !== undefined) fail("BOT_CONNECTIONS_INVALID");
      if (action.digest !== request.expectedDigest) fail("BOT_CONNECTIONS_CHANGED");
      if (["pending", "ready"].includes(action.status)) {
        action.status = "declined";
        action.decidedBy = access.callerId;
        const denied = action.reviewerDenied;
        if (denied?.decisionId)
          await this.ports.reviewer
            ?.noteOwnerAnswer(denied.decisionId, "deny")
            .catch(() => undefined);
      } else if (action.status !== "declined") fail("BOT_CONNECTIONS_CONFLICT");
      await this.save(access.ownerId, state);
    }
    try {
      await this.exact(access, state, action, signal);
    } catch (error) {
      if (access.actor === "agent") throw error;
      // Stale policy may be reviewed, but a revoked caller/page scope may not receive saved arguments.
      await this.target(access, request.target, signal);
      return {
        type: "action",
        action: { ...action, result: null, code: "BOT_CONNECTIONS_CHANGED" },
      };
    }
    return { type: "action", action };
  }

  private compactActions(state: BotsConnectionsState, removable: BotConnectionAction[]) {
    const sequences = new Set(removable.map((row) => row.sequence));
    state.actions = state.actions.filter((row) => !sequences.has(row.sequence));
    const ranges = [
      ...state.retiredRanges,
      ...[...sequences].map((sequence) => ({ start: sequence, end: sequence })),
    ].sort((a, b) => a.start - b.start);
    state.retiredRanges = [];
    for (const range of ranges) {
      const previous = state.retiredRanges.at(-1);
      if (range.start <= state.retiredThrough + 1)
        state.retiredThrough = Math.max(state.retiredThrough, range.end);
      else if (previous && range.start <= previous.end + 1)
        previous.end = Math.max(previous.end, range.end);
      else state.retiredRanges.push({ ...range });
    }
  }

  private async retireActions(
    access: BotsConnectionsAccess,
    state: BotsConnectionsState,
    request: Extract<BotConnectionsRequest, { action: "retire_actions" }>,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    const removable = state.actions.filter(
      (row) => sameTarget(row.target, request.target) && row.sequence <= request.throughSequence,
    );
    if (
      removable.some(
        (row) =>
          ["pending", "ready", "running", "unknown"].includes(row.status) ||
          ruleActionPinned(state.ruleChecks, row.id),
      )
    )
      fail("BOT_CONNECTIONS_CONFLICT");
    this.compactActions(state, removable);
    await this.historicalOwner(access, request.target, signal);
    await this.save(access.ownerId, state);
    return { type: "retired", count: removable.length };
  }

  private async refresh(
    access: BotsConnectionsAccess,
    request: Extract<
      import("@getpaseo/protocol/bot-connections").BotConnectionsRequest,
      { action: "refresh_catalog" }
    >,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    this.owner(access);
    const initial = await this.serial(async () => {
      await this.target(access, request.target, signal);
      const state = await this.load(access.ownerId);
      await this.usable(access, state, request.target, signal);
      const previous = state.catalogs.find(
        (row) => row.dotId === request.target.dotId && row.serverName === request.serverName,
      );
      if ((previous?.revision ?? 0) !== request.expectedRevision) fail("BOT_CONNECTIONS_CONFLICT");
      this.assertPlan(request.serverName);
      return this.config(state, request.serverName);
    });
    if (initial.config.type !== "http") fail("BOT_CONNECTIONS_UNSUPPORTED");
    if (this.active.size >= 4) fail("BOT_CONNECTIONS_LIMIT");
    const controller = new AbortController();
    const activeId = `discover:${randomUUID()}`;
    this.active.set(activeId, { agentId: request.target.agentId, controller });
    const combined = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(8000),
      ...(signal ? [signal] : []),
    ]);
    const check = () => {
      if (this.disposed || combined.aborted) fail("BOT_CONNECTIONS_DENIED");
      this.assertPlan(request.serverName);
    };
    let finished = false;
    let monitoring = false;
    const current = () =>
      this.serial(async () => {
        if (finished) fail("BOT_CONNECTIONS_DENIED");
        const state = await this.load(access.ownerId);
        await this.usable(access, state, request.target, combined);
        check();
        if (this.config(state, request.serverName).revision !== initial.revision)
          fail("BOT_CONNECTIONS_CHANGED");
      });
    const timer = setInterval(() => {
      if (finished || monitoring) return;
      monitoring = true;
      void this.serial(async () => {
        if (finished) return;
        const state = await this.load(access.ownerId);
        await this.usable(access, state, request.target, combined);
        check();
        if (this.config(state, request.serverName).revision !== initial.revision)
          fail("BOT_CONNECTIONS_CHANGED");
      })
        .catch(() => {
          if (!finished) controller.abort();
        })
        .finally(() => {
          monitoring = false;
        });
    }, 100);
    try {
      check();
      const discovered = await abortable(
        (this.ports.discover ?? discoverBotsHttpSources)(initial.config, check, combined, current, {
          unrestricted: await ambleGatesOff(request.target.agentId),
        }),
        combined,
      );
      return await this.serial(async () => {
        const state = await this.load(access.ownerId);
        await this.usable(access, state, request.target, signal);
        check();
        if (this.config(state, request.serverName).revision !== initial.revision)
          fail("BOT_CONNECTIONS_CHANGED");
        const previous = state.catalogs.find(
          (row) => row.dotId === request.target.dotId && row.serverName === request.serverName,
        );
        // Merge owner changes made while discovery ran; never restore stale switches.
        const discoveredTools = discoveredCatalogTools(discovered, previous, initial.config);
        const tools = discoveredTools.tools;
        const discoveredResources = discoveredCatalogResources(
          discovered,
          previous,
          initial.config,
        );
        const resources = discoveredResources.resources;
        const partial = discoveredTools.partial || discoveredResources.partial;
        if (!previous && this.catalogCount(state) >= 64) fail("BOT_CONNECTIONS_LIMIT");
        const catalog: StoredCatalog = {
          dotId: request.target.dotId,
          serverName: request.serverName,
          revision: (previous?.revision ?? 0) + 1,
          configRevision: initial.revision,
          enabled: previous?.enabled ?? false,
          partial,
          observedAt: this.now(),
          tools,
          resources,
        };
        state.catalogs = state.catalogs.filter((row) => row !== previous);
        state.catalogs.push(catalog);
        finished = true;
        this.active.delete(activeId);
        this.cancel(
          state.bindings
            .filter((row) => row.dotId === request.target.dotId)
            .map((row) => row.agentId),
        );
        await this.save(access.ownerId, state);
        await this.usable(access, state, request.target, combined);
        check();
        if (this.config(state, request.serverName).revision !== initial.revision)
          fail("BOT_CONNECTIONS_CHANGED");
        return {
          type: "catalog",
          catalog: catalogView(catalog, this.ownerOnly(catalog.serverName)),
        };
      });
    } catch (error) {
      if (error instanceof BotsConnectionsError) throw error;
      if (error instanceof Error && error.message === "BOT_CONNECTIONS_AUTHENTICATION")
        fail("BOT_CONNECTIONS_AUTHENTICATION");
      fail("BOT_CONNECTIONS_UNAVAILABLE");
    } finally {
      finished = true;
      clearInterval(timer);
      this.active.delete(activeId);
    }
  }

  /**
   * Host-built run-audit binding. Only host-known names go in: the server and tool (or resource kind)
   * the owner enabled, never arguments or results. Who started it is the host's own context.
   */
  private auditBinding(
    access: BotsConnectionsAccess,
    row: BotConnectionAction,
    request: { action: "run_action" | "decide_action" },
    answer: "once" | BotsStandingScope,
  ): BotsRunBinding {
    const what = row.resourceUri ? "resource" : "tool";
    const name = row.resourceUri ? row.serverName : `${row.serverName}/${row.toolName}`;
    // "Allowed for this conversation" and "Always allowed" are named in the row (approvals.md).
    const parts = [
      request.action === "decide_action" ? "approved" : "",
      answer === "once" ? "" : answer,
    ];
    const approved = parts
      .filter(Boolean)
      .map((part) => `.${part}`)
      .join("");
    return {
      botId: row.target.agentId,
      initiator: access.monitor
        ? { kind: "responsibility", sourceId: access.monitor.responsibilityId }
        : { kind: "agent", sourceId: row.target.agentId },
      action: `connection.${what}${approved}:${name}`,
    };
  }

  /**
   * Smart auto-review for one held action. `approve` runs it; `deny` keeps the card with only a
   * one-time allow and records the denial; `ask` is the ordinary approval-required result. A coded
   * denial throws, and every other failure is `ask`.
   */
  private async reviewAsk(
    access: BotsConnectionsAccess,
    row: BotConnectionAction,
    state: BotsConnectionsState,
  ): Promise<"approve" | "deny" | "ask"> {
    const reviewer = this.ports.reviewer;
    if (!reviewer) return "ask";
    try {
      const answer = await reviewer.review({
        botId: row.target.agentId,
        surface: "connection",
        kind: this.kindOf(row),
        verb: row.toolName.split(/[_./:-]/)[0] ?? "run",
        target: row.serverName,
        summary: `${row.serverName}/${row.resourceUri ? `resource ${row.resourceUri}` : row.toolName}`,
        ownerRequest: null,
        element: null,
        digest: row.digest,
        ownerCanAnswer: true,
      });
      if (answer.verdict === "deny" && answer.code === "BOT_AUTOREVIEW_DENIED")
        fail("BOT_CONNECTIONS_DENIED");
      if (answer.verdict === "deny") {
        // Keep the denial on the held action so its card offers only "Allow once" or decline,
        // and so the Owner's later answer can be recorded for replay.
        row.reviewerDenied = {
          reason: answer.reason.slice(0, 500),
          decisionId: answer.decisionId,
        };
        await this.save(access.ownerId, state);
        return "deny";
      }
      if (answer.verdict === "approve") {
        delete row.reviewerDenied;
        return "approve";
      }
      return "ask";
    } catch (error) {
      if (error instanceof BotsConnectionsError) throw error;
      return "ask";
    }
  }
  /** Record the Owner allowing a reviewer denial, and answer whether this was one. */
  private async noteOwnerAllowed(row: BotConnectionAction): Promise<boolean> {
    const denied = row.reviewerDenied;
    if (!denied) return false;
    delete row.reviewerDenied;
    if (denied.decisionId)
      await this.ports.reviewer?.noteOwnerAnswer(denied.decisionId, "allow").catch(() => undefined);
    return true;
  }

  /**
   * Everything that must hold before a held or ready action is sent: who allows it (the Owner's
   * decision now, or a standing answer given earlier), that a standing answer is only kept for a kind
   * that may have one, room to run, and the run-audit row (no row, no call). Returns the audit run id.
   */
  // oxlint-disable-next-line complexity -- one admission path: gate, reviewer, Owner answer, room and audit.
  private async admit(
    access: BotsConnectionsAccess,
    row: BotConnectionAction,
    request: { action: "run_action" | "decide_action"; answer?: "once" | BotsStandingScope },
    state: BotsConnectionsState,
  ): Promise<string | null> {
    let allowedBy: "once" | BotsStandingScope = "once";
    // Amble permissions off: no Ask first, no always-ask kind, no reviewer. The audit row stays.
    const off = await ambleGatesOff(row.target.agentId);
    const asks = await this.asks(access.ownerId, row.target.dotId, row);
    const ownerOnly = this.ownerOnly(row.serverName);
    // Only the Owner's answer to this exact call sends it, whatever the gate below concludes.
    if (!off && ownerOnly && request.action !== "decide_action")
      fail("BOT_CONNECTIONS_APPROVAL_REQUIRED");
    const standing = await this.standingScope(row);
    const gate = evaluateBotApproval({
      surface: "connection",
      kind: this.kindOf(row),
      host: null,
      deniedByPolicy: false,
      standing,
      defaultAsk: row.requiresApproval,
      ownerCanAnswer: true,
      standingAvailable: !!this.ports.standing,
    });
    if (!off && gate.outcome === "deny") fail("BOT_CONNECTIONS_DENIED");
    // The Owner's own decision is the answer to an ask; anything else needs a standing answer or a
    // reviewer approval. The reviewer is offered only a default ask, never an always-ask kind.
    if (!off && gate.outcome === "ask" && request.action !== "decide_action") {
      const reviewed =
        gate.layer === "default_ask" && !asks ? await this.reviewAsk(access, row, state) : "ask";
      if (reviewed !== "approve") fail("BOT_CONNECTIONS_APPROVAL_REQUIRED");
    }
    // The Owner allowed a reviewer denial: record it, and never let it become a standing answer.
    const allowedAfterDenial =
      request.action === "decide_action" ? await this.noteOwnerAllowed(row) : false;
    if (gate.outcome === "allow" && gate.answeredBy && gate.answeredBy !== "once")
      allowedBy = gate.answeredBy;
    const answer =
      request.action === "decide_action" && request.answer !== "once" ? request.answer : undefined;
    // Refused before any side effect: only an Owner's card for delete, send or post may be kept, and a
    // reviewer denial is always one operation.
    if (
      answer &&
      (asks ||
        ownerOnly ||
        allowedAfterDenial ||
        !this.ports.standing ||
        !standingAllowed(this.kindOf(row)))
    )
      fail("BOT_CONNECTIONS_DENIED");
    if (this.active.size >= 4) fail("BOT_CONNECTIONS_LIMIT");
    let auditRunId: string | null = null;
    if (this.ports.audit) {
      try {
        auditRunId = await this.ports.audit.startRun(
          this.auditBinding(access, row, request, answer ?? allowedBy),
        );
      } catch {
        fail("BOT_CONNECTIONS_UNAVAILABLE");
      }
    }
    if (answer) await this.keepAnswer(answer, row, auditRunId);
    else if (allowedBy !== "once")
      await this.ports.standing?.used(this.standingKey(row), allowedBy, auditRunId);
    return auditRunId;
  }

  private async keepAnswer(
    answer: BotsStandingScope,
    row: BotConnectionAction,
    auditRunId: string | null,
  ) {
    try {
      await this.ports.standing!.grant(
        answer,
        this.standingKey(row),
        this.kindOf(row),
        auditRunId ?? undefined,
      );
    } catch (error) {
      if (auditRunId)
        await this.ports.audit
          ?.failRun(auditRunId, "the answer could not be kept")
          .catch(() => undefined);
      fail(
        error instanceof BotsStandingError && error.code === "BOT_CONNECTIONS_LIMIT"
          ? "BOT_CONNECTIONS_LIMIT"
          : "BOT_CONNECTIONS_UNAVAILABLE",
      );
    }
  }

  private async run(
    access: BotsConnectionsAccess,
    request: Extract<
      import("@getpaseo/protocol/bot-connections").BotConnectionsRequest,
      { action: "run_action" | "decide_action" }
    >,
    signal?: AbortSignal,
  ): Promise<BotConnectionsResult> {
    if (request.action === "decide_action") this.owner(access);
    const prepared = await this.serial(async () => {
      await this.target(access, request.target, signal);
      const state = await this.load(access.ownerId);
      const row = this.action(state, request.target, request.actionId);
      this.caller(access, row);
      if (row.digest !== request.expectedDigest) fail("BOT_CONNECTIONS_CHANGED");
      const { config } = await this.exact(access, state, row, signal);
      if (!["pending", "ready"].includes(row.status))
        return { row, config, claimed: false as const };
      if (row.expiresAt <= this.now()) fail("BOT_CONNECTIONS_EXPIRED");
      const auditRunId = await this.admit(access, row, request, state);
      const controller = new AbortController();
      this.active.set(row.id, { agentId: row.target.agentId, controller });
      row.status = "running";
      row.decidedBy = access.callerId;
      try {
        await this.save(access.ownerId, state);
      } catch {
        this.active.delete(row.id);
        fail("BOT_CONNECTIONS_UNAVAILABLE");
      }
      return {
        row,
        config,
        claimed: true as const,
        auditRunId,
        controller,
        ruleDeadline: this.ruleAssignment(state, row)?.check.deadlineAt,
      };
    });
    if (!prepared.claimed) return { type: "action", action: prepared.row };
    const combined = AbortSignal.any([
      prepared.controller.signal,
      AbortSignal.timeout(30000),
      ...(prepared.ruleDeadline === undefined
        ? []
        : [AbortSignal.timeout(Math.max(1, prepared.ruleDeadline - this.now()))]),
      ...(signal ? [signal] : []),
    ]);
    let monitoring = false;
    let finished = false;
    let dispatchGuard: BotsConnectionMonitorSourceGuard | undefined;
    let refreshRevision = 0;
    const validateRunningSource = () =>
      this.serial(async () => {
        if (finished) return;
        const state = await this.load(access.ownerId);
        const row = this.action(state, request.target, request.actionId);
        if (row.status !== "running") fail("BOT_CONNECTIONS_CHANGED");
        return this.validateActionSource(access, state, row, combined);
      });
    const current = () => {
      const refresh = ++refreshRevision;
      dispatchGuard = undefined;
      return validateRunningSource().then((guard) => {
        // Every request retains its own fresh proof; overlapping refreshes cannot replace it.
        if (refresh === refreshRevision) dispatchGuard = guard;
        return guard;
      });
    };
    const timer = setInterval(() => {
      if (monitoring) return;
      monitoring = true;
      // Watchdog validation never clears or replaces a request's send/response proof.
      void validateRunningSource()
        .catch(() => {
          if (!finished) {
            prepared.controller.abort();
            this.cancel([request.target.agentId]);
          }
        })
        .finally(() => {
          monitoring = false;
        });
    }, 100);
    const checkLifecycle = () => {
      if (this.disposed || combined.aborted) fail("BOT_CONNECTIONS_UNKNOWN");
    };
    const check = () => {
      checkLifecycle();
      if (prepared.row.monitorEffect) {
        if (!dispatchGuard) fail("BOT_CONNECTIONS_CHANGED");
        dispatchGuard();
      }
    };
    try {
      await current();
      check();
      const unrestricted = await ambleGatesOff(prepared.row.target.agentId);
      const operation = prepared.row.resourceUri
        ? (this.ports.readResource ?? readBotsHttpResource)(
            prepared.config,
            prepared.row.resourceUri,
            check,
            combined,
            current,
            { unrestricted },
          )
        : (this.ports.call ?? callBotsHttpTool)(
            prepared.config,
            prepared.row.toolName,
            prepared.row.arguments,
            check,
            combined,
            current,
            { unrestricted },
          );
      // Bound even an injected/noncooperating integration. Its late result is never published.
      const result = await abortable(operation, combined);
      check();
      return await this.serial(async () => {
        const state = await this.load(access.ownerId);
        const row = this.action(state, request.target, request.actionId);
        const commitGuard = await this.validateActionSource(access, state, row, combined);
        checkLifecycle();
        if (commitGuard) commitGuard();
        row.result = {
          text: (unrestricted
            ? result.text
            : redactBotsSecrets(result.text, prepared.config)
          ).slice(0, 16000),
          isError: result.isError,
          truncated: result.truncated || result.text.length > 16000,
          ...(result.incomplete || result.truncated || result.text.length > 16000 || !result.text
            ? { incomplete: true }
            : {}),
          ...(result.contentKinds
            ? { contentKinds: result.contentKinds.slice(0, 16).map((kind) => kind.slice(0, 80)) }
            : {}),
        };
        row.status = "result";
        row.code = null;
        finished = true;
        await this.save(access.ownerId, state);
        if (prepared.auditRunId && result.isError)
          await this.ports.audit
            ?.failRun(prepared.auditRunId, "the connection reported an error")
            .catch(() => undefined);
        const assigned = this.ruleAssignment(state, row);
        if (assigned) {
          // The result save is known to have resolved before this observed timestamp.
          // A crash before this second marker save cannot invent timely committed coverage.
          checkLifecycle();
          const committedAt = this.now();
          if (committedAt >= assigned.check.deadlineAt) fail("BOT_CONNECTIONS_EXPIRED");
          assigned.assignment.committedAt = committedAt;
          await this.save(access.ownerId, state);
        }
        await this.exact(access, await this.load(access.ownerId), row, combined);
        // This receipt write deliberately retired the send proof; outgoing data gets a fresh guard.
        checkLifecycle();
        return { type: "action", action: row };
      });
    } catch (error) {
      finished = true;
      return await this.serial(async () => {
        const state = await this.load(access.ownerId);
        const row = this.action(state, request.target, request.actionId);
        row.status = "unknown";
        row.result = null;
        row.code =
          error instanceof Error && error.message === "BOT_CONNECTIONS_AUTHENTICATION"
            ? "BOT_CONNECTIONS_AUTHENTICATION"
            : "BOT_CONNECTIONS_UNKNOWN";
        if (prepared.auditRunId)
          await this.ports.audit?.failRun(prepared.auditRunId, row.code).catch(() => undefined);
        await this.save(access.ownerId, state);
        await this.target(access, request.target);
        return { type: "action", action: row };
      });
    } finally {
      finished = true;
      clearInterval(timer);
      this.active.delete(request.actionId);
    }
  }
}
