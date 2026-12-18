// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import {
  BrowserAutomationExecuteRequestSchema,
  BrowserAutomationExecuteResponseSchema,
  type BrowserAutomationCommand,
  type BrowserAutomationCommandName,
  type BrowserAutomationExecuteRequest,
  type BrowserAutomationExecuteResponse,
} from "@getpaseo/protocol/browser-automation/rpc-schemas";
import type { GuardedPress } from "../../features/browser-access/press-guard/index.js";
import type { BrowserAccessDecision } from "./access-policy.js";
import { BrowserToolsDiagnostics, type BrowserToolsDiagnosticsSnapshot } from "./diagnostics.js";
import {
  browserToolsFailure,
  type BrowserHostTarget,
  type BrowserToolsResponsePayload,
} from "./errors.js";
import type { AgentWorkflowAccess } from "../../features/agent-session/agent-workflow-discovery/index.js";
import type { WorkflowKind, WorkflowTarget } from "@getpaseo/protocol/browser-automation/workflows";

export interface BrowserHostClient {
  id: string;
  hostKind: string;
  label?: string;
  instanceId?: string;
  /** The Amble client (one person's device) that registered this window. */
  ownerKey?: string;
  supportedCommands: readonly BrowserAutomationCommandName[];
  sendBrowserAutomationRequest(request: BrowserAutomationExecuteRequest): void | Promise<void>;
}

export interface BrowserToolsExecuteInput {
  command: BrowserAutomationCommand;
  agentId?: string;
  cwd?: string;
  workspaceId?: string;
  requestId?: string;
  timeoutMs?: number;
  browserHostId?: string;
  /**
   * "agent-tool" marks a call made by an agent through a `browser_*` tool; only those are checked
   * against the owner's access policy. The Bots, sign-in and preview callers act for the owner's own
   * features and carry their own gates.
   */
  source?: "agent-tool";
}

interface PendingBrowserToolsRequest {
  request: BrowserAutomationExecuteRequest;
  host: RegisteredBrowserHost;
  rememberAffinity: boolean;
  timeout: ReturnType<typeof setTimeout>;
  resolve: (payload: BrowserToolsResponsePayload) => void;
}

interface RegisteredBrowserHost {
  client: BrowserHostClient;
  target: BrowserHostTarget;
  registeredAt: number;
  supportedCommands: ReadonlySet<BrowserAutomationCommandName>;
}

interface WorkflowDiscoveryResponse {
  host: RegisteredBrowserHost;
  payload: BrowserToolsResponsePayload;
}

function workflowResponseMismatch(
  requested: BrowserAutomationCommand,
  received: BrowserAutomationExecuteResponse["payload"],
): boolean {
  if (!received.ok) return false;
  switch (requested.command) {
    case "list_workflow_targets":
      return received.result.command !== "list_workflow_targets";
    case "open_workflow":
      return (
        received.result.command !== "open_workflow" ||
        requested.args.targetId !== received.result.targetId
      );
    case "request_file_download":
      return (
        received.result.command !== "request_file_download" ||
        requested.args.targetId !== received.result.targetId ||
        requested.args.requestId !== received.result.requestId
      );
    default:
      return false;
  }
}

type HostSelection =
  | { ok: true; value: RegisteredBrowserHost }
  | { ok: false; payload: BrowserToolsResponsePayload };

export interface BrowserToolsBrokerOptions {
  defaultTimeoutMs?: number;
  createRequestId?: () => string;
  resolveWorkflowAccess?: (agentId: string) => Promise<AgentWorkflowAccess | null>;
  /** Host kind chosen for new tabs when several hosts are registered (cloud computers prefer
   * their own headless browser over a connected client's browser). */
  preferredHostKind?: string | undefined;
  /** The agent that started this one, so a subagent opens tabs where its person is. */
  resolveParentAgentId?: (agentId: string) => string | null | undefined;
  /**
   * Called when the set of commands the registered browser hosts can serve changes, including the
   * first host registering and the last one leaving. What the daemon advertises follows that set: the
   * Bots live screen needs a host that can capture, so a desktop app registering after a phone or web
   * client must be announced too. A window that reconnects and replaces itself announces nothing.
   */
  onAvailabilityChanged?: (available: boolean) => void;
  /**
   * Most tabs a workspace may have open before an agent is refused another one. The daemon passes
   * `DEFAULT_MAX_TABS_PER_WORKSPACE`; omitted or 0 means no limit. Checked
   * against the host's own list of that workspace's tabs, so tabs a person closed do not count.
   */
  maxTabsPerWorkspace?: number;
  /**
   * Decides whether an agent may use the browser tools at all. Called for every `agent-tool` call
   * before a host is chosen, so a refused agent reaches no host and learns nothing about tabs.
   */
  authorizeAgentTool?: (
    caller: { agentId?: string; workspaceId?: string },
    command: string,
  ) => BrowserAccessDecision;
  /**
   * Holds an `agent-tool` press that would buy, send or delete until the person allows it. Null lets
   * the command through; anything else is returned to the agent and nothing reaches the host.
   */
  guardPress?: (press: GuardedPress) => Promise<BrowserToolsResponsePayload | null>;
}

const DEFAULT_BROWSER_TOOLS_TIMEOUT_MS = 15_000;
export const DEFAULT_MAX_TABS_PER_WORKSPACE = 8;
/** Tabs whose host left, remembered so the agent is told why rather than "not found". */
const MAX_STRANDED_TABS = 512;
/** Agents whose latest sender is remembered. */
const MAX_REQUESTERS = 1024;

function isWorkflowCommand(command: BrowserAutomationCommandName): boolean {
  return (
    command === "list_workflow_targets" ||
    command === "open_workflow" ||
    command === "request_file_download"
  );
}

export class BrowserToolsBroker {
  private readonly defaultTimeoutMs: number;
  private readonly createRequestId: () => string;
  private readonly resolveWorkflowAccess: BrowserToolsBrokerOptions["resolveWorkflowAccess"];
  private readonly preferredHostKind: string | undefined;
  private readonly resolveParentAgentId: BrowserToolsBrokerOptions["resolveParentAgentId"];
  /** agentId -> the client its latest person message came from. Bounded; oldest dropped. */
  private readonly requesterByAgentId = new Map<string, string>();
  private readonly onAvailabilityChanged: ((available: boolean) => void) | undefined;
  private readonly clients = new Map<string, RegisteredBrowserHost>();
  private readonly pending = new Map<string, PendingBrowserToolsRequest>();
  private readonly browserHostByBrowserId = new Map<string, string>();
  /** browserId -> the host that owned it when that host disconnected. Bounded; oldest dropped. */
  private readonly strandedTabs = new Map<string, string>();
  private readonly diagnostics = new BrowserToolsDiagnostics();
  private readonly maxTabsPerWorkspace: number;
  private readonly authorizeAgentTool: BrowserToolsBrokerOptions["authorizeAgentTool"];
  private readonly guardPress: BrowserToolsBrokerOptions["guardPress"];
  private readonly hostIdKey = randomBytes(32);
  // Routing state is keyed by the stable browserHostId, never by a connection's own id.
  private readonly viewHostByTargetId = new Map<string, string>();
  private readonly workflowHostByTargetId = new Map<
    string,
    { browserHostId: string; kind: WorkflowKind; scopeId: string }
  >();
  private readonly workflowScopes = new Map<string, number>();
  private workflowDiscoverySequence = 0;
  private registrationSequence = 0;

  public constructor(options: BrowserToolsBrokerOptions) {
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? DEFAULT_BROWSER_TOOLS_TIMEOUT_MS;
    this.createRequestId = options.createRequestId ?? (() => `browser_${randomUUID()}`);
    this.resolveWorkflowAccess = options.resolveWorkflowAccess;
    this.preferredHostKind = options.preferredHostKind;
    this.resolveParentAgentId = options.resolveParentAgentId;
    this.onAvailabilityChanged = options.onAvailabilityChanged;
    this.maxTabsPerWorkspace = options.maxTabsPerWorkspace ?? 0;
    this.authorizeAgentTool = options.authorizeAgentTool;
    this.guardPress = options.guardPress;
  }

  /** Redacted counts and recent failures: command names, outcome codes and durations only. */
  public getDiagnostics(): BrowserToolsDiagnosticsSnapshot {
    return this.diagnostics.snapshot();
  }

  public registerClient(client: BrowserHostClient): () => void {
    // The discovery ID must not allow another connection to claim this window.
    const browserHostId = createHmac("sha256", this.hostIdKey)
      .update(client.instanceId ? `instance:${client.instanceId}` : `connection:${client.id}`)
      .digest("hex");
    const servedBefore = this.servedCommands();
    this.unregisterHost(browserHostId, undefined, false);
    const registeredAt = ++this.registrationSequence;
    const label = client.label?.trim() || `${client.hostKind} · Connection ${registeredAt}`;
    const supportedCommands = new Set(client.supportedCommands);
    this.clients.set(browserHostId, {
      client,
      target: Object.freeze({
        browserHostId,
        label,
        canOpenTabs: supportedCommands.has("new_tab"),
      }),
      registeredAt,
      supportedCommands,
    });
    // The same window reconnecting still owns the tabs it had; it answers for any it has lost.
    for (const [tabId, owner] of this.strandedTabs) {
      if (owner !== browserHostId) continue;
      this.strandedTabs.delete(tabId);
      this.browserHostByBrowserId.set(tabId, browserHostId);
    }
    this.announceIfServedChanged(servedBefore);
    return () => this.unregisterHost(browserHostId, registeredAt);
  }

  /** The commands at least one registered host serves, as a comparable string. */
  private servedCommands(): string {
    const commands = new Set<string>();
    for (const host of this.clients.values()) {
      for (const command of host.supportedCommands) commands.add(command);
    }
    return [...commands].sort().join(",");
  }

  private announceIfServedChanged(servedBefore: string): void {
    if (this.servedCommands() === servedBefore) return;
    try {
      this.onAvailabilityChanged?.(this.clients.size > 0);
    } catch {
      // A failed announcement must never break registering or releasing a host.
    }
  }

  private unregisterHost(browserHostId: string, registeredAt?: number, announce = true): void {
    const current = this.clients.get(browserHostId);
    if (!current || (registeredAt !== undefined && current.registeredAt !== registeredAt)) {
      return;
    }
    const servedBefore = this.servedCommands();
    this.clients.delete(browserHostId);
    for (const [tabId, owner] of this.browserHostByBrowserId) {
      if (owner !== browserHostId) continue;
      this.browserHostByBrowserId.delete(tabId);
      this.rememberStranded(tabId, browserHostId);
    }
    for (const [key, owner] of this.workflowHostByTargetId) {
      if (owner.browserHostId === browserHostId) this.workflowHostByTargetId.delete(key);
    }
    for (const [id, owner] of this.viewHostByTargetId) {
      if (owner === browserHostId) this.viewHostByTargetId.delete(id);
    }

    for (const [requestId, pending] of this.pending) {
      if (pending.host !== current) continue;
      this.pending.delete(requestId);
      clearTimeout(pending.timeout);
      pending.resolve(
        browserToolsFailure({
          requestId,
          code: "browser_no_host",
          message: "The browser automation host disconnected before responding.",
          retryable: true,
        }),
      );
    }
    // A replaced registration is announced once, by the registration that follows it.
    if (announce) this.announceIfServedChanged(servedBefore);
  }

  private rememberStranded(tabId: string, browserHostId: string): void {
    this.strandedTabs.delete(tabId);
    this.strandedTabs.set(tabId, browserHostId);
    while (this.strandedTabs.size > MAX_STRANDED_TABS) {
      const oldest = this.strandedTabs.keys().next().value;
      if (oldest === undefined) break;
      this.strandedTabs.delete(oldest);
    }
  }

  public getPendingRequestCount(): number {
    return this.pending.size;
  }

  /** True while at least one connected browser host advertises this command. */
  public supportsCommand(command: BrowserAutomationCommandName): boolean {
    for (const entry of this.clients.values())
      if (entry.supportedCommands.has(command)) return true;
    return false;
  }

  public getRegisteredClientCount(): number {
    return this.clients.size;
  }

  /** Records which client a person's message to this agent came from. */
  public noteRequester(agentId: string, ownerKey: string): void {
    this.requesterByAgentId.delete(agentId);
    this.requesterByAgentId.set(agentId, ownerKey);
    if (this.requesterByAgentId.size <= MAX_REQUESTERS) return;
    const oldest = this.requesterByAgentId.keys().next().value;
    if (oldest !== undefined) this.requesterByAgentId.delete(oldest);
  }

  /**
   * The browser host on the computer the person asking this agent is using, when that computer can
   * open tabs. A subagent follows the nearest parent a person has written to.
   */
  public requesterHostId(agentId: string | undefined): string | undefined {
    const ownerKey = this.requesterOf(agentId);
    if (ownerKey === undefined) return undefined;
    return this.eligibleTabHosts()
      .filter((host) => host.client.ownerKey === ownerKey)
      .sort((left, right) => right.registeredAt - left.registeredAt)[0]?.target.browserHostId;
  }

  private requesterOf(agentId: string | undefined): string | undefined {
    const visited = new Set<string>();
    let current = agentId;
    while (current && !visited.has(current)) {
      const ownerKey = this.requesterByAgentId.get(current);
      if (ownerKey !== undefined) return ownerKey;
      visited.add(current);
      current = this.resolveParentAgentId?.(current) ?? undefined;
    }
    return undefined;
  }

  private eligibleTabHosts(): RegisteredBrowserHost[] {
    return Array.from(this.clients.values()).filter(
      (host) => host.target.canOpenTabs && !isViewOnlyHost(host),
    );
  }

  public listBrowserHosts(): BrowserHostTarget[] {
    return Array.from(this.clients.values(), ({ target }) => target);
  }

  public async execute(input: BrowserToolsExecuteInput): Promise<BrowserToolsResponsePayload> {
    const startedAt = Date.now();
    const payload = await this.executeCommand(input);
    this.diagnostics.record({
      command: input.command.command,
      outcome: payload.ok ? "ok" : payload.error.code,
      startedAt,
    });
    return payload;
  }

  private refuseUnauthorisedAgent(
    input: BrowserToolsExecuteInput,
    requestId: string,
  ): BrowserToolsResponsePayload | null {
    if (input.source !== "agent-tool" || !this.authorizeAgentTool) return null;
    const decision = this.authorizeAgentTool(
      {
        ...(input.agentId ? { agentId: input.agentId } : {}),
        ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
      },
      input.command.command,
    );
    if (decision.allowed) return null;
    return browserToolsFailure({ requestId, code: "browser_denied", message: decision.message });
  }

  private executeFocusView(
    request: BrowserAutomationExecuteRequest,
    targetId: string,
    timeoutMs: number | undefined,
  ): Promise<BrowserToolsResponsePayload> | BrowserToolsResponsePayload {
    const requestId = request.requestId;
    const browserHostId = this.viewHostByTargetId.get(targetId);
    const host = browserHostId ? this.clients.get(browserHostId) : undefined;
    if (!host)
      return browserToolsFailure({
        requestId,
        code: "browser_tab_not_found",
        message: "This view is no longer available. Call list_view_targets again.",
      });
    const unsupported = this.unsupportedCommandFailure({
      host,
      commandName: "focus_view",
      requestId,
    });
    if (unsupported) return unsupported;
    return this.sendRequest({ host, request, timeoutMs: timeoutMs ?? this.defaultTimeoutMs });
  }

  private async executeCommand(
    input: BrowserToolsExecuteInput,
  ): Promise<BrowserToolsResponsePayload> {
    const requestId = input.requestId ?? this.createRequestId();

    const refused = this.refuseUnauthorisedAgent(input, requestId);
    if (refused) return refused;

    const request = BrowserAutomationExecuteRequestSchema.safeParse({
      type: "browser.automation.execute.request",
      requestId,
      ...(input.agentId ? { agentId: input.agentId } : {}),
      ...(input.cwd ? { cwd: input.cwd } : {}),
      ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
      command: input.command,
    });

    if (!request.success) {
      return browserToolsFailure({
        requestId,
        code: "browser_unknown_error",
        message: formatBrowserAutomationValidationError(request.error.issues[0]?.message),
      });
    }

    if (isWorkflowCommand(request.data.command.command)) {
      return this.executeWorkflowCommand(request.data, input);
    }
    if (request.data.command.command === "list_view_targets") {
      return this.executeListViewTargets(request.data, input.timeoutMs ?? this.defaultTimeoutMs);
    }

    if (request.data.command.command === "focus_view") {
      return this.executeFocusView(
        request.data,
        request.data.command.args.targetId,
        input.timeoutMs,
      );
    }

    if (request.data.command.command === "list_tabs") {
      return this.executeListTabs({
        request: request.data,
        timeoutMs: input.timeoutMs ?? this.defaultTimeoutMs,
      });
    }

    const host = this.selectHostForCommand(request.data.command, requestId, input);
    if (!host.ok) {
      return host.payload;
    }

    const unsupported = this.unsupportedCommandFailure({
      host: host.value,
      commandName: request.data.command.command,
      requestId,
    });
    if (unsupported) {
      return unsupported;
    }

    const timeoutMs = input.timeoutMs ?? this.defaultTimeoutMs;
    if (request.data.command.command === "new_tab" && this.maxTabsPerWorkspace > 0) {
      const overLimit = await this.refuseTabOverLimit(host.value, request.data, timeoutMs);
      if (overLimit) return overLimit;
    }

    return this.sendUnlessHeld(host.value, request.data, input, timeoutMs);
  }

  /** Only a call that can be held waits: every other command is sent in the same tick. */
  private sendUnlessHeld(
    host: RegisteredBrowserHost,
    request: BrowserAutomationExecuteRequest,
    input: BrowserToolsExecuteInput,
    timeoutMs: number,
  ): Promise<BrowserToolsResponsePayload> {
    const send = () => this.sendRequest({ host, request, timeoutMs });
    if (input.source !== "agent-tool" || !this.guardPress) return send();
    const holding = this.holdPress(host, request, input, timeoutMs);
    return (async () => (await holding) ?? send())();
  }

  private async holdPress(
    host: RegisteredBrowserHost,
    request: BrowserAutomationExecuteRequest,
    input: BrowserToolsExecuteInput,
    timeoutMs: number,
  ): Promise<BrowserToolsResponsePayload | null> {
    const { command, requestId } = request;
    if (!this.guardPress || !("browserId" in command.args)) return null;
    const browserId = String(command.args.browserId);
    let looks = 0;
    const held = await this.guardPress({
      ...(input.agentId ? { agentId: input.agentId } : {}),
      requestId,
      command,
      probe: async (pressInput) => {
        const lookId = `${requestId}:press${++looks}`;
        return (
          this.unsupportedCommandFailure({ host, commandName: "probe_press", requestId: lookId }) ??
          this.sendRequest({
            host,
            request: {
              ...request,
              requestId: lookId,
              command: { command: "probe_press", args: { browserId, input: pressInput } },
            },
            rememberAffinity: false,
            timeoutMs,
          })
        );
      },
    });
    if (held) return held;
    // The person may have taken a while: the tab's host has to be the one that was asked about.
    if (this.clients.get(host.target.browserHostId) !== host)
      return this.strandedBrowserTabFailure({ requestId, browserId });
    return null;
  }

  /**
   * Refuses another tab when the workspace already has the limit open. The count comes from the
   * host's own list, so a tab a person closed frees its place at once. An unreadable list does not
   * block the agent: the host enforces its own cap.
   */
  private async refuseTabOverLimit(
    host: RegisteredBrowserHost,
    request: BrowserAutomationExecuteRequest,
    timeoutMs: number,
  ): Promise<BrowserToolsResponsePayload | null> {
    const workspaceId = request.workspaceId;
    if (
      this.maxTabsPerWorkspace <= 0 ||
      !workspaceId ||
      !host.supportedCommands.has("list_tabs") ||
      isViewOnlyHost(host)
    ) {
      return null;
    }
    const listing = await this.sendRequest({
      host,
      request: {
        ...request,
        requestId: `${request.requestId}:limit`,
        command: { command: "list_tabs", args: {} },
      },
      rememberAffinity: false,
      timeoutMs,
    });
    if (!listing.ok || listing.result.command !== "list_tabs") return null;
    // A host that already lists only this workspace's tabs may leave the id off each tab.
    const open = listing.result.tabs.filter(
      (tab) => tab.workspaceId === undefined || tab.workspaceId === workspaceId,
    ).length;
    if (open < this.maxTabsPerWorkspace) return null;
    return browserToolsFailure({
      requestId: request.requestId,
      code: "browser_denied",
      message: `This workspace already has ${open} browser tabs open (limit ${this.maxTabsPerWorkspace}). Close one with browser_close_tab before opening another.`,
    });
  }

  public receiveResponse(
    response: BrowserAutomationExecuteResponse,
    clientIds?: readonly string[],
  ): boolean {
    const parsed = BrowserAutomationExecuteResponseSchema.safeParse(response);
    if (!parsed.success) {
      const requestId = getBrowserAutomationResponseRequestId(response);
      if (!requestId) {
        return false;
      }

      const pending = this.pending.get(requestId);
      if (!pending || (clientIds && !clientIds.includes(pending.host.client.id))) {
        return false;
      }

      this.pending.delete(requestId);
      clearTimeout(pending.timeout);
      pending.resolve(
        browserToolsFailure({
          requestId,
          code: "browser_unknown_error",
          message: formatBrowserAutomationResponseValidationError(parsed.error.issues[0]?.message),
        }),
      );
      return true;
    }

    const pending = this.pending.get(parsed.data.payload.requestId);
    if (!pending || (clientIds && !clientIds.includes(pending.host.client.id))) {
      return false;
    }

    this.pending.delete(parsed.data.payload.requestId);
    clearTimeout(pending.timeout);
    const requested = pending.request.command;
    const received = parsed.data.payload;
    if (workflowResponseMismatch(requested, received)) {
      pending.resolve(
        browserToolsFailure({
          requestId: parsed.data.payload.requestId,
          code: "browser_unknown_error",
          message: "The client did not confirm the requested workflow operation.",
        }),
      );
      return true;
    }
    if (pending.rememberAffinity && parsed.data.payload.ok) {
      this.rememberBrowserHostForPayload(pending.host.target.browserHostId, parsed.data.payload);
    }
    pending.resolve(attachBrowserHost(parsed.data.payload, pending.host.target));
    return true;
  }

  private async executeWorkflowCommand(
    request: BrowserAutomationExecuteRequest,
    input: BrowserToolsExecuteInput,
  ): Promise<BrowserToolsResponsePayload> {
    if (request.command.command === "request_file_download") {
      return browserToolsFailure({
        requestId: request.requestId,
        code: "browser_unsupported",
        message:
          "Agent downloads are unavailable: original caller authority cannot yet be retained through token issuance and delivery. Use the existing Download UI.",
      });
    }
    return this.executeWorkflow(request, input.timeoutMs ?? this.defaultTimeoutMs);
  }

  private async executeWorkflow(
    request: BrowserAutomationExecuteRequest,
    timeoutMs: number,
  ): Promise<BrowserToolsResponsePayload> {
    request = { ...request };
    delete request.cwd;
    const denied = () =>
      browserToolsFailure({
        requestId: request.requestId,
        code: "browser_denied",
        message:
          "Original agent authority is unavailable or changed. Open the existing Amble workflow directly.",
      });
    if (!request.agentId || !request.workspaceId || !this.resolveWorkflowAccess) return denied();
    try {
      const access = await this.resolveWorkflowAccess(request.agentId);
      if (
        !access ||
        access.agentId !== request.agentId ||
        access.workspaceId !== request.workspaceId ||
        !(await access.authorize("discover"))
      )
        return denied();
      let kind: WorkflowKind | "discover" = "discover";
      let receiverCurrent = () => true;
      let payload: BrowserToolsResponsePayload;
      if (request.command.command === "list_workflow_targets") {
        payload = await this.executeListWorkflowTargets(request, timeoutMs, access);
      } else if (request.command.command === "open_workflow") {
        const binding = this.workflowHostByTargetId.get(
          workflowAffinityKey(request, request.command.args.targetId),
        );
        if (!binding || binding.scopeId !== access.scopeId) return denied();
        kind = binding.kind;
        if (kind === "file-download" || !(await access.authorize(kind))) return denied();
        const host = this.clients.get(binding.browserHostId);
        if (!host) return denied();
        receiverCurrent = () => this.clients.get(binding.browserHostId) === host;
        payload =
          this.unsupportedCommandFailure({
            host,
            commandName: "open_workflow",
            requestId: request.requestId,
          }) ?? (await this.sendRequest({ host, request, timeoutMs }));
      } else return denied();
      if (!(await access.authorize(kind)) || !receiverCurrent()) return denied();
      return payload;
    } catch {
      return denied();
    }
  }

  private async executeListWorkflowTargets(
    request: BrowserAutomationExecuteRequest,
    timeoutMs: number,
    access: AgentWorkflowAccess,
  ): Promise<BrowserToolsResponsePayload> {
    if (!request.agentId || !request.workspaceId)
      return browserToolsFailure({
        requestId: request.requestId,
        code: "browser_denied",
        message: "Workflow discovery requires a current workspace agent.",
      });
    const prefix = workflowAffinityKey(request, "");
    for (const key of this.workflowHostByTargetId.keys())
      if (key.startsWith(prefix)) this.workflowHostByTargetId.delete(key);
    const sequence = ++this.workflowDiscoverySequence;
    this.workflowScopes.delete(prefix);
    if (this.workflowScopes.size >= 100) {
      const oldest = this.workflowScopes.keys().next().value!;
      this.workflowScopes.delete(oldest);
      for (const key of this.workflowHostByTargetId.keys())
        if (key.startsWith(oldest)) this.workflowHostByTargetId.delete(key);
    }
    this.workflowScopes.set(prefix, sequence);
    const hosts = [...this.clients.values()].filter((host) =>
      host.supportedCommands.has("list_workflow_targets"),
    );
    if (!hosts.length)
      return browserToolsFailure({
        requestId: request.requestId,
        code: "browser_unsupported",
        message:
          "No connected Amble client supports workflow navigation. Connect or update a supported client.",
      });
    const responses = await Promise.all(
      hosts.map(async (host) => ({
        host,
        payload: await this.sendRequest({
          host,
          request: { ...request, requestId: `${request.requestId}:${host.client.id}` },
          rememberAffinity: false,
          timeoutMs,
        }),
      })),
    );
    const failed = responses.find(({ payload }) => !payload.ok);
    if (failed) return withBrowserToolsRequestId(failed.payload, request.requestId);
    if (this.workflowScopes.get(prefix) !== sequence)
      return browserToolsFailure({
        requestId: request.requestId,
        code: "browser_tab_not_found",
        message: "Workflow discovery was replaced. Use the latest capability result.",
      });
    const targets = responses.flatMap(({ payload }) =>
      payload.ok && payload.result.command === "list_workflow_targets"
        ? payload.result.targets
        : [],
    );
    if (
      targets.length > 1000 ||
      new Set(targets.map((target) => target.targetId)).size !== targets.length
    )
      return browserToolsFailure({
        requestId: request.requestId,
        code: "browser_unknown_error",
        message: "Workflow discovery returned an ambiguous or oversized target list.",
      });
    // A fresh complete discovery retires previous disclosures for this exact caller.
    if (responses.some(({ host }) => this.clients.get(host.target.browserHostId) !== host))
      return browserToolsFailure({
        requestId: request.requestId,
        code: "browser_no_host",
        message: "The workflow client disconnected during discovery.",
      });
    this.rememberWorkflowTargets(request, responses, access.scopeId);
    await this.applyWorkflowTargetPermissions(targets, access);
    if (
      this.workflowScopes.get(prefix) !== sequence ||
      responses.some(({ host }) => this.clients.get(host.target.browserHostId) !== host)
    )
      return browserToolsFailure({
        requestId: request.requestId,
        code: "browser_tab_not_found",
        message: "Workflow discovery changed before delivery. Discover current capabilities again.",
      });
    return {
      requestId: request.requestId,
      ok: true,
      result: { command: "list_workflow_targets", targets },
    };
  }

  private rememberWorkflowTargets(
    request: BrowserAutomationExecuteRequest,
    responses: WorkflowDiscoveryResponse[],
    scopeId: string,
  ): void {
    for (const { host, payload } of responses) {
      if (payload.ok && payload.result.command === "list_workflow_targets")
        for (const target of payload.result.targets)
          this.workflowHostByTargetId.set(workflowAffinityKey(request, target.targetId), {
            browserHostId: host.target.browserHostId,
            kind: target.kind,
            scopeId,
          });
    }
  }

  private async applyWorkflowTargetPermissions(
    targets: WorkflowTarget[],
    access: AgentWorkflowAccess,
  ): Promise<void> {
    const permissions = new Map<WorkflowKind, boolean>();
    for (const target of targets)
      if (!permissions.has(target.kind))
        permissions.set(
          target.kind,
          target.kind !== "file-download" && (await access.authorize(target.kind)),
        );
    for (const target of targets)
      if (!permissions.get(target.kind)) {
        target.status = "unavailable";
        target.reason =
          target.kind === "file-download"
            ? "workflow_download_original_authority_unavailable"
            : "workflow_denied";
      }
  }

  private async executeListViewTargets(
    request: BrowserAutomationExecuteRequest,
    timeoutMs: number,
  ): Promise<BrowserToolsResponsePayload> {
    const requestId = request.requestId;
    const hosts = [...this.clients.values()].filter((host) =>
      host.supportedCommands.has("list_view_targets"),
    );
    if (!hosts.length)
      return browserToolsFailure({
        requestId,
        code: "browser_unsupported",
        message:
          "No connected Amble client supports view focus. Update or connect a supported client.",
      });
    const responses = await Promise.all(
      hosts.map((host) =>
        this.sendRequest({
          host,
          request: { ...request, requestId: `${requestId}:${host.client.id}` },
          timeoutMs,
        }),
      ),
    );
    const failed = responses.find((payload) => !payload.ok);
    if (failed) return withBrowserToolsRequestId(failed, requestId);
    return {
      requestId,
      ok: true,
      result: {
        command: "list_view_targets",
        targets: responses.flatMap((payload) =>
          payload.ok && payload.result.command === "list_view_targets"
            ? payload.result.targets
            : [],
        ),
      },
    };
  }

  private async executeListTabs(params: {
    request: BrowserAutomationExecuteRequest;
    timeoutMs: number;
  }): Promise<BrowserToolsResponsePayload> {
    const hosts = Array.from(this.clients.values()).filter((host) => !isViewOnlyHost(host));
    if (hosts.length === 0) {
      return this.noBrowserHostFailure(params.request.requestId);
    }

    for (const host of hosts) {
      const unsupported = this.unsupportedCommandFailure({
        host,
        commandName: "list_tabs",
        requestId: params.request.requestId,
      });
      if (unsupported) {
        return unsupported;
      }
    }

    if (hosts.length === 1) {
      return this.sendRequest({
        host: hosts[0],
        request: params.request,
        timeoutMs: params.timeoutMs,
      });
    }

    const hostResponses = await Promise.all(
      hosts.map(async (host) => ({
        host,
        payload: await this.sendRequest({
          host,
          request: {
            ...params.request,
            requestId: `${params.request.requestId}:${host.client.id}`,
          },
          rememberAffinity: false,
          timeoutMs: params.timeoutMs,
        }),
      })),
    );

    const failed = hostResponses.find(({ payload }) => !payload.ok);
    if (failed) {
      return withBrowserToolsRequestId(failed.payload, params.request.requestId);
    }

    for (const { host, payload } of hostResponses) {
      if (payload.ok && this.clients.get(host.target.browserHostId) === host) {
        this.rememberBrowserHostForPayload(host.target.browserHostId, payload);
      }
    }

    return {
      requestId: params.request.requestId,
      ok: true,
      result: {
        command: "list_tabs",
        tabs: hostResponses.flatMap(({ payload }) =>
          payload.ok && payload.result.command === "list_tabs" ? payload.result.tabs : [],
        ),
      },
    };
  }

  // View, workflow and list_tabs commands are handled before this point; a command without a tab
  // has no host to select here.
  private selectHostForCommand(
    command: BrowserAutomationCommand,
    requestId: string,
    input: BrowserToolsExecuteInput,
  ): HostSelection {
    if (command.command === "new_tab") {
      // Only an agent's own tool call follows the person; Amble's own features choose their host.
      const asked = input.source === "agent-tool" ? this.requesterHostId(input.agentId) : undefined;
      return this.selectHostForNewTab(requestId, input.browserHostId ?? asked);
    }
    const browserId = "browserId" in command.args ? command.args.browserId : undefined;
    if (browserId === undefined) {
      return { ok: false, payload: this.noBrowserHostFailure(requestId) };
    }
    return this.selectHostForTab(browserId, requestId);
  }

  private selectHostForNewTab(requestId: string, browserHostId: string | undefined): HostSelection {
    if (browserHostId !== undefined) {
      const host = this.clients.get(browserHostId);
      if (host) return { ok: true, value: host };
      return {
        ok: false,
        payload: browserToolsFailure({
          requestId,
          code: "browser_no_host",
          message:
            "The selected browser host is not connected. Call browser_list_hosts to choose a connected host.",
        }),
      };
    }

    if (this.clients.size === 0)
      return { ok: false, payload: this.noBrowserHostFailure(requestId) };
    const eligible = this.eligibleTabHosts();
    const preferred = eligible.filter((host) => host.client.hostKind === this.preferredHostKind);
    if (preferred.length > 0) {
      return {
        ok: true,
        value: preferred.reduce((newest, host) =>
          host.registeredAt > newest.registeredAt ? host : newest,
        ),
      };
    }
    if (eligible.length === 1) return { ok: true, value: eligible[0] };
    if (eligible.length === 0) {
      return {
        ok: false,
        payload: browserToolsFailure({
          requestId,
          code: "browser_unsupported",
          message: "None of the connected browser hosts support opening tabs.",
        }),
      };
    }
    return {
      ok: false,
      payload: browserToolsFailure({
        requestId,
        code: "browser_host_ambiguous",
        message: "Choose a browser host and retry with its browserHostId.",
        browserHosts: eligible.map(({ target }) => target),
      }),
    };
  }

  private selectHostForTab(browserId: string, requestId: string): HostSelection {
    if (this.strandedTabs.has(browserId)) {
      return { ok: false, payload: this.strandedBrowserTabFailure({ requestId, browserId }) };
    }
    const browserHostId = this.browserHostByBrowserId.get(browserId);
    if (browserHostId) {
      const host = this.clients.get(browserHostId);
      return host
        ? { ok: true, value: host }
        : { ok: false, payload: this.strandedBrowserTabFailure({ requestId, browserId }) };
    }

    const firstHost = this.clients.values().next().value;
    if (!firstHost) {
      return { ok: false, payload: this.noBrowserHostFailure(requestId) };
    }
    if (this.clients.size === 1) return { ok: true, value: firstHost };

    return {
      ok: false,
      payload: browserToolsFailure({
        requestId,
        code: "browser_tab_not_found",
        message: `Browser tab ${browserId} is not associated with a connected browser automation host. Call browser_list_tabs and use one of the returned browserId values.`,
      }),
    };
  }

  private unsupportedCommandFailure(params: {
    host: RegisteredBrowserHost;
    commandName: BrowserAutomationCommandName;
    requestId: string;
  }): BrowserToolsResponsePayload | null {
    if (params.host.supportedCommands.has(params.commandName)) {
      return null;
    }
    return browserToolsFailure({
      requestId: params.requestId,
      code: "browser_unsupported",
      message: `Browser automation command "${params.commandName}" is not supported by the ${describeBrowserHost(params.host)}.`,
    });
  }

  private noBrowserHostFailure(requestId: string): BrowserToolsResponsePayload {
    return browserToolsFailure({
      requestId,
      code: "browser_no_host",
      message: "No browser automation host is connected.",
      retryable: true,
    });
  }

  private strandedBrowserTabFailure(params: {
    requestId: string;
    browserId: string;
  }): BrowserToolsResponsePayload {
    return browserToolsFailure({
      requestId: params.requestId,
      code: "browser_no_host",
      message: `The app hosting browser tab ${params.browserId} disconnected.`,
      retryable: true,
    });
  }

  private rememberBrowserHostForPayload(
    browserHostId: string,
    payload: Extract<BrowserAutomationExecuteResponse["payload"], { ok: true }>,
  ): void {
    if (payload.result.command === "list_view_targets") {
      // Another workspace may discover views concurrently on this same client.
      // The client rechecks target lifetime; disconnect removes its affinities.
      for (const target of payload.result.targets)
        this.viewHostByTargetId.set(target.targetId, browserHostId);
      return;
    }
    if (payload.result.command === "list_tabs") {
      for (const tab of payload.result.tabs) {
        this.browserHostByBrowserId.set(tab.browserId, browserHostId);
      }
      return;
    }

    if (payload.result.command === "close_tab") {
      this.browserHostByBrowserId.delete(payload.result.browserId);
      return;
    }

    if ("browserId" in payload.result) {
      this.browserHostByBrowserId.set(payload.result.browserId, browserHostId);
    }
  }

  private sendRequest(params: {
    host: RegisteredBrowserHost;
    request: BrowserAutomationExecuteRequest;
    rememberAffinity?: boolean;
    timeoutMs: number;
  }): Promise<BrowserToolsResponsePayload> {
    const { host, request, timeoutMs } = params;
    const client = host.client;

    return new Promise<BrowserToolsResponsePayload>((resolve) => {
      const timeout = setTimeout(() => {
        if (!this.pending.delete(request.requestId)) {
          return;
        }
        resolve(
          browserToolsFailure({
            requestId: request.requestId,
            code: "browser_timeout",
            message: `The browser host did not respond within ${timeoutMs}ms. Try again or check the browser host.`,
            retryable: true,
          }),
        );
      }, timeoutMs);

      this.pending.set(request.requestId, {
        request,
        host,
        rememberAffinity: params.rememberAffinity ?? true,
        timeout,
        resolve,
      });

      try {
        Promise.resolve(client.sendBrowserAutomationRequest(request)).catch((error: unknown) => {
          resolveSendFailure({
            requestId: request.requestId,
            pending: this.pending,
            timeout,
            resolve,
            error,
          });
        });
      } catch (error) {
        resolveSendFailure({
          requestId: request.requestId,
          pending: this.pending,
          timeout,
          resolve,
          error,
        });
      }
    });
  }
}

function attachBrowserHost(
  payload: BrowserAutomationExecuteResponse["payload"],
  target: BrowserHostTarget,
): BrowserToolsResponsePayload {
  if (!payload.ok) return payload;
  const result = payload.result;
  if (result.command === "new_tab") {
    return { ...payload, result: { ...result, browserHost: target } };
  }
  if (result.command === "list_tabs") {
    const tabs = result.tabs.map((tab) => ({ ...tab, browserHost: target }));
    return { ...payload, result: { ...result, tabs } };
  }
  return { ...payload, result };
}

function describeBrowserHost(host: RegisteredBrowserHost): string {
  const hostKind = host.client.hostKind.trim();
  return hostKind || "browser host";
}

function isViewOnlyHost(host: RegisteredBrowserHost): boolean {
  return (
    (host.supportedCommands.has("list_view_targets") ||
      host.supportedCommands.has("list_workflow_targets")) &&
    !host.supportedCommands.has("list_tabs")
  );
}

function workflowAffinityKey(request: BrowserAutomationExecuteRequest, targetId: string): string {
  return `${JSON.stringify([request.agentId, request.workspaceId])}:${targetId}`;
}

function withBrowserToolsRequestId(
  payload: BrowserToolsResponsePayload,
  requestId: string,
): BrowserToolsResponsePayload {
  return { ...payload, requestId } as BrowserToolsResponsePayload;
}

function resolveSendFailure(params: {
  requestId: string;
  pending: Map<string, PendingBrowserToolsRequest>;
  timeout: ReturnType<typeof setTimeout>;
  resolve: (payload: BrowserToolsResponsePayload) => void;
  error: unknown;
}): void {
  if (!params.pending.delete(params.requestId)) {
    return;
  }
  clearTimeout(params.timeout);
  params.resolve(
    browserToolsFailure({
      requestId: params.requestId,
      code: "browser_unknown_error",
      message: formatBrowserAutomationSendError(params.error),
    }),
  );
}

function formatBrowserAutomationValidationError(message: string | undefined): string {
  if (!message) {
    return "Browser automation request is invalid.";
  }
  return `Browser automation request is invalid: ${message}.`;
}

function formatBrowserAutomationResponseValidationError(message: string | undefined): string {
  if (!message) {
    return "Browser automation response is invalid.";
  }
  return `Browser automation response is invalid: ${message}.`;
}

function formatBrowserAutomationSendError(error: unknown): string {
  if (error instanceof Error && error.message) {
    return `Browser automation request failed to send: ${error.message}`;
  }
  return `Browser automation request failed to send: ${String(error)}`;
}

function getBrowserAutomationResponseRequestId(response: unknown): string | null {
  if (!isRecord(response)) {
    return null;
  }
  const payload = response.payload;
  if (!isRecord(payload) || typeof payload.requestId !== "string") {
    return null;
  }
  return payload.requestId;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
