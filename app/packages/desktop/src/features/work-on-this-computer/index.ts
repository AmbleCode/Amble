// The laptop's work-on-this-computer authority: switch per paired computer, saved classes,
// in-memory chat grants, native approval, typed runner and Stop. Nothing here trusts another
// computer's idea of what was approved: the prompt is built from the request this service runs.
import type { BrowserWindow } from "electron";
import {
  crossHostComputerClassFor,
  CrossHostComputerOperationSchema,
  type CrossHostComputerClass,
  type CrossHostComputerOperation,
  type CrossHostComputerResult,
} from "@getpaseo/protocol/cross-host-computer";
import { workApprovalPrompt, type WorkApprovalPrompt } from "./approval.js";
import { OperationAbortedError, runWorkOperation } from "./runner.js";
import type {
  WorkComputerAgentRecord,
  WorkComputerClassGrants,
  WorkOnThisComputerStore,
} from "./store.js";

export const WORK_APPROVAL_TIMEOUT_MS = 9 * 60 * 1000;
const COMPLETED_RESULT_TTL_MS = 10 * 60 * 1000;
const MAX_CACHED_OPERATIONS = 200;

export interface WorkActiveOperation {
  operationId: string;
  serverId: string;
  computerId: string;
  computerLabel: string;
  agentId?: string;
  class: CrossHostComputerClass;
  summary: string;
  startedAt: number;
}

export interface WorkComputerStatus {
  serverId: string;
  label?: string;
  enabled: boolean;
  classes: WorkComputerClassGrants;
  /** Agents seen from this computer and their per-agent access under the switch. */
  agents: Array<{
    agentId: string;
    label?: string;
    mode: WorkComputerAgentRecord["mode"];
    updatedAt: number;
  }>;
  computerId: string;
  active: WorkActiveOperation[];
}

export interface WorkApprovalPresenterInput {
  prompt: WorkApprovalPrompt;
  signal: AbortSignal;
  parentWindow: BrowserWindow | null;
}

export interface WorkOnThisComputerServiceOptions {
  store: WorkOnThisComputerStore;
  showApproval(input: WorkApprovalPresenterInput): Promise<number | null>;
  notify?(status: WorkComputerStatus): void;
  runOperation?: typeof runWorkOperation;
  approvalTimeoutMs?: number;
  now?: () => number;
}

interface OperationEntry {
  operationId: string;
  serverId: string;
  class: CrossHostComputerClass;
  controller: AbortController;
  promise: Promise<CrossHostComputerResult>;
  approvedByAgent?: "allow" | "prompt";
  activeInfo: WorkActiveOperation;
  settled: boolean;
  cleanup?: ReturnType<typeof setTimeout>;
}

const summarizeOperation = (operation: CrossHostComputerOperation): string => {
  switch (operation.kind) {
    case "read_file":
      return `Read ${operation.path}`;
    case "write_file":
      return `Write ${operation.path}`;
    case "edit_file":
      return `Edit ${operation.path}`;
    case "list_files":
      return `List ${operation.path}`;
    case "search_files":
      return `Search ${operation.path}`;
    case "run_command":
      return operation.command.length > 80
        ? `Run ${operation.command.slice(0, 77)}…`
        : `Run ${operation.command}`;
  }
};

export class WorkOnThisComputerService {
  private readonly store: WorkOnThisComputerStore;
  private readonly showApproval: WorkOnThisComputerServiceOptions["showApproval"];
  private readonly notify: (status: WorkComputerStatus) => void;
  private readonly runOperation: typeof runWorkOperation;
  private readonly approvalTimeoutMs: number;
  private readonly now: () => number;
  private readonly operations = new Map<string, OperationEntry>();
  /** "Allow for this chat": serverId + agentId + class, in memory only. */
  private readonly sessionGrants = new Map<string, Set<CrossHostComputerClass>>();
  private readonly completedOrder: string[] = [];

  constructor(options: WorkOnThisComputerServiceOptions) {
    this.store = options.store;
    this.showApproval = options.showApproval;
    this.notify = options.notify ?? (() => {});
    this.runOperation = options.runOperation ?? runWorkOperation;
    this.approvalTimeoutMs = options.approvalTimeoutMs ?? WORK_APPROVAL_TIMEOUT_MS;
    this.now = options.now ?? (() => Date.now());
  }

  status(serverId: string): WorkComputerStatus {
    const record = this.store.get(serverId);
    const active: WorkActiveOperation[] = [];
    for (const entry of this.operations.values()) {
      if (entry.settled || entry.serverId !== serverId) continue;
      active.push({ ...entry.activeInfo });
    }
    return {
      serverId,
      ...(record.label ? { label: record.label } : {}),
      enabled: record.enabled,
      classes: { ...record.classes },
      agents: this.statusAgents(record),
      computerId: this.store.computerId,
      active,
    };
  }

  private statusAgents(record: ReturnType<WorkOnThisComputerStore["get"]>) {
    const agents: WorkComputerStatus["agents"] = [];
    for (const agent of Object.values(record.agents)) {
      agents.push({
        agentId: agent.agentId,
        ...(agent.label ? { label: agent.label } : {}),
        mode: agent.mode,
        updatedAt: agent.updatedAt,
      });
    }
    return agents.sort((left, right) => right.updatedAt - left.updatedAt);
  }

  private emit(serverId: string): void {
    try {
      this.notify(this.status(serverId));
    } catch {
      // UI notification cannot change the decision.
    }
  }

  private clearSessionGrants(serverId: string): void {
    const prefix = `${serverId}\u0000`;
    for (const key of this.sessionGrants.keys()) {
      if (key.startsWith(prefix)) this.sessionGrants.delete(key);
    }
  }

  setEnabled(serverId: string, label: string | undefined, enabled: boolean): WorkComputerStatus {
    this.store.setEnabled(serverId, label, enabled);
    if (!enabled) {
      this.clearSessionGrants(serverId);
      this.abortWhere((entry) => entry.serverId === serverId);
    }
    this.emit(serverId);
    return this.status(serverId);
  }

  setClass(serverId: string, klass: CrossHostComputerClass, enabled: boolean): WorkComputerStatus {
    this.store.setClass(serverId, klass, enabled);
    if (!enabled) {
      this.abortWhere((entry) => entry.serverId === serverId && entry.class === klass);
    }
    this.emit(serverId);
    return this.status(serverId);
  }

  setAgentMode(
    serverId: string,
    agentId: string,
    mode: WorkComputerAgentRecord["mode"],
    label?: string,
  ): WorkComputerStatus {
    this.store.setAgentMode(serverId, agentId, mode, label);
    if (mode === "deny") {
      const prefix = `${serverId}\u0000${agentId}`;
      this.sessionGrants.delete(prefix);
      this.abortWhere(
        (entry) => entry.serverId === serverId && entry.activeInfo.agentId === agentId,
      );
    }
    this.emit(serverId);
    return this.status(serverId);
  }

  stop(serverId: string): WorkComputerStatus {
    this.clearSessionGrants(serverId);
    this.abortWhere((entry) => entry.serverId === serverId);
    this.emit(serverId);
    return this.status(serverId);
  }

  /** A dropped connection stops its running requests; grants stay. */
  cancelHost(serverId: string): void {
    const aborted = this.abortWhere((entry) => entry.serverId === serverId);
    if (aborted) this.emit(serverId);
  }

  cancelOperation(operationId: string): void {
    const entry = this.operations.get(operationId);
    if (!entry || entry.settled) return;
    const controller = entry.controller;
    controller.abort();
    this.emit(entry.serverId);
  }

  forget(serverId: string): void {
    this.store.forget(serverId);
    this.clearSessionGrants(serverId);
    this.abortWhere((entry) => entry.serverId === serverId);
    this.emit(serverId);
  }

  close(): void {
    this.abortWhere(() => true);
    this.sessionGrants.clear();
  }

  private abortWhere(predicate: (entry: OperationEntry) => boolean): boolean {
    let aborted = false;
    for (const entry of this.operations.values()) {
      if (entry.settled || !predicate(entry)) continue;
      aborted = true;
      if (!entry.controller.signal.aborted) entry.controller.abort();
    }
    return aborted;
  }

  private sessionKey(serverId: string, agentId: string | undefined): string {
    return `${serverId}\u0000${agentId ?? ""}`;
  }

  private hasSessionGrant(
    serverId: string,
    agentId: string | undefined,
    klass: CrossHostComputerClass,
  ): boolean {
    return this.sessionGrants.get(this.sessionKey(serverId, agentId))?.has(klass) === true;
  }

  private addSessionGrant(
    serverId: string,
    agentId: string | undefined,
    klass: CrossHostComputerClass,
  ): void {
    const key = this.sessionKey(serverId, agentId);
    const set = this.sessionGrants.get(key) ?? new Set<CrossHostComputerClass>();
    set.add(klass);
    this.sessionGrants.set(key, set);
  }

  private rememberCompleted(entry: OperationEntry): void {
    entry.settled = true;
    this.completedOrder.push(entry.operationId);
    entry.cleanup = setTimeout(() => {
      const current = this.operations.get(entry.operationId);
      if (current === entry) this.operations.delete(entry.operationId);
      const index = this.completedOrder.indexOf(entry.operationId);
      if (index >= 0) this.completedOrder.splice(index, 1);
    }, COMPLETED_RESULT_TTL_MS);
    entry.cleanup.unref?.();
    while (this.completedOrder.length > MAX_CACHED_OPERATIONS) {
      const oldest = this.completedOrder.shift();
      if (!oldest) break;
      const old = this.operations.get(oldest);
      if (old?.settled) {
        if (old.cleanup) clearTimeout(old.cleanup);
        this.operations.delete(oldest);
      }
    }
  }

  /** Executes one request from the paired computer over the app connection. */
  async execute(input: {
    serverId: string;
    computerId: string;
    operationId: string;
    request: unknown;
    agentId?: string;
    agentLabel?: string;
    /** Ignore every saved permission and ask for this one request. */
    askEveryTime?: boolean;
    parentWindow?: BrowserWindow | null;
  }): Promise<CrossHostComputerResult> {
    const existing = this.operations.get(input.operationId);
    if (existing) {
      if (existing.serverId !== input.serverId) {
        return {
          status: "denied",
          message: "That request id was already used for another computer.",
        };
      }
      return await existing.promise;
    }
    const parsed = CrossHostComputerOperationSchema.safeParse(input.request);
    if (!parsed.success) {
      return { status: "failed", message: "The request is not a valid work request." };
    }
    const operation = parsed.data;
    const klass = crossHostComputerClassFor(operation);
    const record = this.store.get(input.serverId);
    const agentRecord = input.agentId ? record.agents[input.agentId] : undefined;
    const firstUse = input.agentId !== undefined && agentRecord === undefined;
    const computerLabel = record.label ?? input.serverId;
    const controller = new AbortController();
    const entry: OperationEntry = {
      operationId: input.operationId,
      serverId: input.serverId,
      class: klass,
      controller,
      promise: Promise.resolve({ status: "failed" }),
      activeInfo: {
        operationId: input.operationId,
        serverId: input.serverId,
        computerId: input.computerId,
        computerLabel,
        ...(input.agentId ? { agentId: input.agentId } : {}),
        class: klass,
        summary: summarizeOperation(operation),
        startedAt: this.now(),
      },
      settled: false,
    };
    entry.promise = this.perform(entry, operation, { ...input, firstUse }).finally(() => {
      this.rememberCompleted(entry);
      this.emit(input.serverId);
    });
    this.operations.set(input.operationId, entry);
    this.emit(input.serverId);
    return await entry.promise;
  }

  private async authorize(
    entry: OperationEntry,
    operation: CrossHostComputerOperation,
    input: {
      serverId: string;
      agentId?: string;
      agentLabel?: string;
      firstUse?: boolean;
      askEveryTime?: boolean;
      parentWindow?: BrowserWindow | null;
      computerLabel: string;
    },
  ): Promise<CrossHostComputerResult | null> {
    const { serverId, agentId, agentLabel, computerLabel } = input;
    const klass = entry.class;
    const prompt = workApprovalPrompt({
      computerLabel,
      ...(agentId ? { agentId } : {}),
      ...(agentLabel ? { agentLabel } : {}),
      ...(input.firstUse ? { firstUse: true } : {}),
      ...(input.askEveryTime ? { askEveryTime: true } : {}),
      operation,
      class: klass,
    });
    const dialogController = new AbortController();
    let timedOut = false;
    const onStop = () => dialogController.abort();
    entry.controller.signal.addEventListener("abort", onStop, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      dialogController.abort();
    }, this.approvalTimeoutMs);
    let response: number | null = null;
    try {
      response = await this.showApproval({
        prompt,
        signal: dialogController.signal,
        parentWindow: input.parentWindow ?? null,
      });
    } catch {
      response = null;
    } finally {
      clearTimeout(timer);
      entry.controller.signal.removeEventListener("abort", onStop);
    }
    if (entry.controller.signal.aborted) {
      return {
        status: "outcome_unknown",
        message: "Stopped before this request ran; it did not start.",
      };
    }
    if (timedOut) {
      return {
        status: "denied",
        message: "No answer was given in time, so this request was denied.",
      };
    }
    if (response === 0) return null;
    // Only "Allow once" lets such a request through; the second button is Deny.
    if (input.askEveryTime) return { status: "denied", message: "The owner denied this request." };
    if (response === 1) {
      this.addSessionGrant(serverId, agentId, klass);
      return null;
    }
    if (response === 2) {
      this.store.setClass(serverId, klass, true);
      this.emit(serverId);
      return null;
    }
    return { status: "denied", message: "The owner denied this request." };
  }

  private agentBlocked(): CrossHostComputerResult {
    return {
      status: "denied",
      message: "The owner blocked this agent from working on this computer.",
    };
  }

  private async preauthorize(
    entry: OperationEntry,
    operation: CrossHostComputerOperation,
    input: {
      serverId: string;
      agentId?: string;
      agentLabel?: string;
      firstUse?: boolean;
      askEveryTime?: boolean;
      parentWindow?: BrowserWindow | null;
    },
  ): Promise<CrossHostComputerResult | null> {
    const { serverId, agentId } = input;
    const klass = entry.class;
    const record = this.store.get(serverId);
    if (!record.enabled) {
      return {
        status: "denied",
        message: "This computer is not switched on to let agents on that computer work here.",
      };
    }
    if (agentId) this.store.touchAgent(serverId, agentId, input.agentLabel);
    const agentMode = agentId ? record.agents[agentId]?.mode : undefined;
    if (agentMode === "deny") return this.agentBlocked();
    const granted =
      !input.askEveryTime &&
      (agentMode === "allow" ||
        record.classes[klass] ||
        this.hasSessionGrant(serverId, agentId, klass));
    if (granted) return null;
    const denied = await this.authorize(entry, operation, {
      serverId,
      ...(agentId ? { agentId } : {}),
      ...(input.agentLabel ? { agentLabel: input.agentLabel } : {}),
      ...(input.firstUse ? { firstUse: true } : {}),
      ...(input.askEveryTime ? { askEveryTime: true } : {}),
      ...(input.parentWindow !== undefined ? { parentWindow: input.parentWindow } : {}),
      computerLabel: record.label ?? serverId,
    });
    if (denied) return denied;
    const modeAfter = agentId ? this.store.get(serverId).agents[agentId]?.mode : undefined;
    return modeAfter === "deny" ? this.agentBlocked() : null;
  }

  private stoppedRun(klass: OperationEntry["class"]): CrossHostComputerResult {
    return {
      status: "outcome_unknown",
      message:
        klass === "command"
          ? "Stopped; the command may have partly run."
          : "Stopped; the request may have partly run.",
    };
  }

  private async perform(
    entry: OperationEntry,
    operation: CrossHostComputerOperation,
    input: {
      serverId: string;
      operationId: string;
      agentId?: string;
      agentLabel?: string;
      firstUse?: boolean;
      askEveryTime?: boolean;
      parentWindow?: BrowserWindow | null;
    },
  ): Promise<CrossHostComputerResult> {
    const klass = entry.class;
    const denied = await this.preauthorize(entry, operation, input);
    if (denied) return denied;
    if (entry.controller.signal.aborted) {
      return {
        status: "outcome_unknown",
        message: "Stopped before this request ran; it did not start.",
      };
    }
    try {
      const output = await this.runOperation(operation, { signal: entry.controller.signal });
      return entry.controller.signal.aborted ? this.stoppedRun(klass) : { status: "ok", output };
    } catch (error) {
      if (error instanceof OperationAbortedError || entry.controller.signal.aborted) {
        return this.stoppedRun(klass);
      }
      const message = error instanceof Error ? error.message : "The request failed.";
      return { status: "failed", message: message.slice(0, 2000) };
    }
  }
}
