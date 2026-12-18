import { randomUUID } from "node:crypto";
import type { Logger } from "pino";
import {
  CrossHostAgentGrantSchema,
  CrossHostAgentRequestSchema,
  CrossHostAgentResultSchema,
  type CrossHostAgentGrant,
  type CrossHostAgentRequest,
  type CrossHostAgentResult,
} from "@getpaseo/protocol/cross-host-agent-bridge";
import type {
  CrossHostAgentCallerAuthority,
  CrossHostAgentCallerRole,
} from "./caller-authority.js";
import { CROSS_HOST_PAID_REQUIRED, type CrossHostToolAccess } from "../cross-host-tools/index.js";

interface Pending {
  request: CrossHostAgentRequest;
  caller?: { agentId: string; workspaceId: string };
  callerRole: CrossHostAgentCallerRole;
  dispatched: boolean;
  resolve(result: CrossHostAgentResult): void;
  timer: ReturnType<typeof setTimeout>;
}
interface Completed {
  request: CrossHostAgentRequest;
  caller: Pending["caller"];
  callerRole: CrossHostAgentCallerRole;
  result: CrossHostAgentResult;
  expiresAt: number;
}

const isRead = (request: CrossHostAgentRequest) =>
  ["inspect", "wait", "discover"].includes(request.operation);

const REQUEST_TIMEOUT_MS = 55_000;
/** Large user files may legitimately take longer than an agent operation. */
const SEND_FILE_TIMEOUT_MS = 30 * 60_000;
const REGISTRATION_IDLE_MS = 30_000;
const COMPLETED_RETENTION_MS = 120_000;
const MAX_PENDING = 16;
const MAX_RETAINED = 256;
type LifecycleReason =
  | "registration_created"
  | "registration_replaced"
  | "registration_unregistered"
  | "registration_idle_expired"
  | "broker_disposed"
  | "request_settled";

/** A local-IPC broker only; target work runs through the app's existing host client. */
export class CrossHostAgentBridge {
  private readonly logger?: Pick<Logger, "info">;
  private registrationGeneration = 0;
  private lastPollAt: number | null = null;
  private registration: { token: string; expiresAt: number } | null = null;
  private grants = new Map<string, CrossHostAgentGrant>();
  private revokedCallers = new Set<string>();
  private pending = new Map<string, Pending>();
  private queue: CrossHostAgentRequest[] = [];
  private completed = new Map<string, Completed>();
  private usedRegistrations = new Set<string>();
  private pollWaiter: ((request: CrossHostAgentRequest | null) => void) | null = null;

  constructor(
    logger?: Pick<Logger, "info">,
    private readonly callerAuthority?: CrossHostAgentCallerAuthority,
    private readonly toolAccess?: CrossHostToolAccess,
    private readonly rememberChild?: (
      callerAgentId: string,
      result: CrossHostAgentResult,
    ) => Promise<void>,
    private readonly sourceServerId?: string,
  ) {
    this.logger = logger;
  }

  private record(
    reason: LifecycleReason,
    fields: { requestId?: string; status?: CrossHostAgentResult["status"] } = {},
  ): void {
    try {
      this.logger?.info(
        {
          reason,
          daemonPid: process.pid,
          registrationGeneration: this.registrationGeneration,
          pendingCount: this.pending.size,
          lastPollAgeMs:
            this.lastPollAt === null ? null : Math.max(0, Date.now() - this.lastPollAt),
          ...fields,
        },
        "Cross-host agent bridge lifecycle",
      );
    } catch {
      // Diagnostics cannot change broker authorization or request outcomes.
    }
  }

  register(token: string): void {
    if (token.length < 32 || token.length > 128) throw new Error("CROSS_HOST_REGISTRATION_DENIED");
    if (this.usedRegistrations.has(token)) throw new Error("CROSS_HOST_REGISTRATION_REPLAY");
    if (this.usedRegistrations.size >= MAX_RETAINED)
      this.usedRegistrations.delete(this.usedRegistrations.values().next().value!);
    this.usedRegistrations.add(token);
    const replaced = this.registration !== null;
    this.failPending("unavailable", "CROSS_HOST_RESPONDER_CHANGED");
    this.registration = { token, expiresAt: Date.now() + REGISTRATION_IDLE_MS };
    this.registrationGeneration++;
    this.lastPollAt = null;
    this.record(replaced ? "registration_replaced" : "registration_created");
  }

  unregister(token: string): void {
    if (this.registration?.token !== token) return;
    this.registration = null;
    this.record("registration_unregistered");
    this.failPending("unavailable", "CROSS_HOST_RESPONDER_CLOSED");
  }

  approve(input: unknown): void {
    const grant = CrossHostAgentGrantSchema.parse(input);
    if (grant.expiresAt <= Date.now() || grant.expiresAt > Date.now() + 24 * 60 * 60_000)
      throw new Error("CROSS_HOST_GRANT_DENIED");
    for (const [id, existing] of this.grants)
      if (existing.expiresAt <= Date.now()) this.grants.delete(id);
    if (!this.grants.has(grant.callerAgentId) && this.grants.size >= MAX_RETAINED)
      throw new Error("CROSS_HOST_GRANT_LIMIT");
    this.grants.set(grant.callerAgentId, grant);
    this.revokedCallers.delete(grant.callerAgentId);
  }

  revoke(callerAgentId: string): void {
    this.grants.delete(callerAgentId);
    this.revokedCallers.add(callerAgentId);
    for (const pending of this.pending.values()) {
      if (pending.caller?.agentId === callerAgentId) this.settle(pending, this.revoked(pending));
    }
  }

  requestOwner(input: unknown): Promise<CrossHostAgentResult> {
    const request = CrossHostAgentRequestSchema.parse(input);
    // An owner request has no creating agent to link to.
    if (request.operation !== "discover") delete request.parent;
    return this.request(request, undefined, "owner");
  }

  async requestAgent(
    input: unknown,
    caller: { agentId: string; workspaceId: string },
  ): Promise<CrossHostAgentResult> {
    const parsed = CrossHostAgentRequestSchema.parse(input);
    // The link is this daemon's own fact; a tool-supplied parent is never trusted.
    let request: CrossHostAgentRequest = parsed;
    if (parsed.operation !== "discover") {
      const { parent: _ignored, ...rest } = parsed;
      request =
        parsed.operation === "create" && this.sourceServerId
          ? { ...rest, parent: { serverId: this.sourceServerId, agentId: caller.agentId } }
          : rest;
    }
    const callerRole = await this.allowed(caller, request);
    if (!callerRole)
      return Promise.resolve(this.failure(request, "denied", "CROSS_HOST_GRANT_DENIED"));
    return this.request(request, caller, callerRole);
  }

  async poll(token: string, timeoutMs = 20_000): Promise<CrossHostAgentRequest | null> {
    if (!this.validRegistration(token)) throw new Error("CROSS_HOST_REGISTRATION_DENIED");
    this.registration!.expiresAt = Date.now() + REGISTRATION_IDLE_MS;
    this.lastPollAt = Date.now();
    if (!this.hasToolAccess()) return null;
    const ready = this.queue.shift();
    if (ready) {
      const pending = this.pending.get(ready.requestId);
      if (pending) pending.dispatched = true;
      return ready;
    }
    if (this.pollWaiter) throw new Error("CROSS_HOST_POLL_CONFLICT");
    let resolvePoll!: (request: CrossHostAgentRequest | null) => void;
    const promise = new Promise<CrossHostAgentRequest | null>((resolve) => {
      resolvePoll = resolve;
    });
    const receive = (request: CrossHostAgentRequest | null) => {
      clearTimeout(timer);
      if (this.pollWaiter !== receive) return;
      this.pollWaiter = null;
      resolvePoll(request);
    };
    const timer = setTimeout(() => receive(null), Math.min(Math.max(timeoutMs, 1), 20_000));
    this.pollWaiter = receive;
    return promise;
  }

  respond(token: string, input: unknown): Promise<void> {
    if (!this.validRegistration(token)) throw new Error("CROSS_HOST_REGISTRATION_DENIED");
    const result = CrossHostAgentResultSchema.parse(input);
    const pending = this.pending.get(result.requestId);
    if (!pending) throw new Error("CROSS_HOST_RESPONSE_STALE");
    if (
      result.serverId !== pending.request.serverId ||
      result.projectId !== pending.request.projectId ||
      result.workspaceId !== pending.request.workspaceId ||
      ("agentId" in pending.request &&
        pending.request.agentId &&
        result.agentId !== pending.request.agentId) ||
      (pending.request.operation === "respond"
        ? result.permissionRequestId !== pending.request.permissionRequestId
        : result.permissionRequestId !== undefined) ||
      (pending.request.operation === "discover") !== (result.operation === "discover")
    )
      throw new Error("CROSS_HOST_RESPONSE_MISMATCH");
    const wantsPendingRequests =
      pending.request.operation === "inspect" && pending.request.includePendingRequests === true;
    if (!wantsPendingRequests && result.pendingRequests !== undefined)
      throw new Error("CROSS_HOST_RESPONSE_MISMATCH");
    if (wantsPendingRequests && result.status === "ok" && result.pendingRequests === undefined)
      return this.respondAuthorized(
        pending,
        this.failure(pending.request, "unavailable", "CROSS_HOST_PENDING_REQUESTS_UNAVAILABLE"),
      );
    return this.respondAuthorized(pending, result);
  }

  private async respondAuthorized(pending: Pending, result: CrossHostAgentResult): Promise<void> {
    if (!this.hasToolAccess()) return;
    if (
      pending.caller &&
      (await this.allowed(pending.caller, pending.request)) !== pending.callerRole
    ) {
      this.settle(pending, this.revoked(pending));
      return;
    }
    if (!this.hasToolAccess()) return;
    if (this.pending.get(result.requestId) !== pending) return;
    if (
      pending.caller &&
      pending.request.operation === "create" &&
      result.status === "ok" &&
      result.agentId &&
      this.rememberChild
    ) {
      try {
        await this.rememberChild(pending.caller.agentId, result);
      } catch {
        // The target creation already succeeded. Keep its truthful receipt available
        // even if source metadata cannot be persisted; the chat receipt is a fallback.
        this.logger?.info(
          { code: "CROSS_HOST_CHILD_LINK_UNAVAILABLE", requestId: result.requestId },
          "Cross-host child link unavailable",
        );
      }
      if (this.pending.get(result.requestId) !== pending) return;
      if ((await this.allowed(pending.caller, pending.request)) !== pending.callerRole) {
        this.settle(pending, this.revoked(pending));
        return;
      }
      if (!this.hasToolAccess()) return;
    }
    this.settle(pending, result);
  }

  async authorization(
    token: string,
    requestId: string,
  ): Promise<{ allowed: boolean; callerRole?: CrossHostAgentCallerRole }> {
    if (!this.validRegistration(token)) throw new Error("CROSS_HOST_REGISTRATION_DENIED");
    const pending = this.pending.get(requestId);
    if (!pending?.dispatched) return { allowed: false };
    if (!this.hasToolAccess()) return { allowed: false };
    const callerRole = pending.caller
      ? await this.allowed(pending.caller, pending.request)
      : "owner";
    // A revocation, responder replacement or timeout may finish while checking.
    if (
      callerRole !== pending.callerRole ||
      this.pending.get(requestId) !== pending ||
      !this.validRegistration(token)
    )
      return { allowed: false };
    if (!this.hasToolAccess()) return { allowed: false };
    return { allowed: true, callerRole };
  }

  /** Lease changes retire pending output while preserving uncertain writes. */
  reconcileToolAccess(): void {
    this.hasToolAccess();
  }

  private hasToolAccess(): boolean {
    if (!this.toolAccess || this.toolAccess.allows()) return true;
    this.failPending("denied", CROSS_HOST_PAID_REQUIRED);
    return false;
  }

  async authorize(token: string, requestId: string): Promise<boolean> {
    return (await this.authorization(token, requestId)).allowed;
  }

  close(): void {
    this.registration = null;
    this.record("broker_disposed");
    this.failPending("unavailable", "CROSS_HOST_RESPONDER_CLOSED");
    this.grants.clear();
    this.revokedCallers.clear();
    this.completed.clear();
    this.usedRegistrations.clear();
  }

  private async allowed(
    caller: { agentId: string; workspaceId: string },
    request: CrossHostAgentRequest,
  ): Promise<CrossHostAgentCallerRole | null> {
    if (this.revokedCallers.has(caller.agentId)) return null;
    if (this.callerAuthority) {
      try {
        const role = await this.callerAuthority(caller, request);
        return this.revokedCallers.has(caller.agentId) ? null : role;
      } catch {
        return null;
      }
    }
    if (request.operation === "discover") return null;
    const grant = this.grants.get(caller.agentId);
    return !!grant &&
      grant.expiresAt > Date.now() &&
      grant.sourceWorkspaceId === caller.workspaceId &&
      grant.serverId === request.serverId &&
      grant.projectId === request.projectId &&
      grant.workspaceId === request.workspaceId &&
      grant.operations.includes(request.operation)
      ? "granted"
      : null;
  }

  private validRegistration(token: string): boolean {
    if (!this.registration || this.registration.token !== token) return false;
    if (this.registration.expiresAt <= Date.now()) {
      this.registration = null;
      this.record("registration_idle_expired");
      this.failPending("unavailable", "CROSS_HOST_RESPONDER_CLOSED");
      return false;
    }
    return true;
  }

  private request(
    request: CrossHostAgentRequest,
    caller: Pending["caller"],
    callerRole: CrossHostAgentCallerRole,
  ): Promise<CrossHostAgentResult> {
    if (!this.hasToolAccess())
      return Promise.resolve(this.failure(request, "denied", CROSS_HOST_PAID_REQUIRED));
    for (const [id, entry] of this.completed)
      if (entry.expiresAt <= Date.now()) this.completed.delete(id);
    const old = this.completed.get(request.requestId);
    if (old && old.expiresAt > Date.now())
      return Promise.resolve(this.completedReplay(request, caller, callerRole, old));
    const inFlight = this.pending.get(request.requestId);
    if (inFlight) {
      if (
        !this.sameCaller(inFlight.caller, caller) ||
        JSON.stringify(inFlight.request) !== JSON.stringify(request)
      )
        return Promise.resolve(this.failure(request, "denied", "CROSS_HOST_REPLAY_MISMATCH"));
      const status = ["inspect", "wait", "discover"].includes(request.operation)
        ? "unavailable"
        : "unknown_outcome";
      return Promise.resolve(this.failure(request, status, "CROSS_HOST_DUPLICATE_REQUEST"));
    }
    if (!this.registration || this.registration.expiresAt <= Date.now())
      return Promise.resolve(
        this.failure(request, "unavailable", "CROSS_HOST_RESPONDER_UNAVAILABLE"),
      );
    if (this.pending.size >= MAX_PENDING)
      return Promise.resolve(this.failure(request, "unavailable", "CROSS_HOST_BUSY"));
    return new Promise((resolve) => {
      const pending: Pending = {
        request,
        caller: caller ? { ...caller } : undefined,
        callerRole,
        dispatched: false,
        resolve,
        timer: setTimeout(
          () =>
            this.settle(
              pending,
              this.failure(
                request,
                ["inspect", "wait", "discover"].includes(request.operation)
                  ? "timeout"
                  : "unknown_outcome",
                "CROSS_HOST_TIMEOUT",
              ),
            ),
          request.operation === "send_file" ? SEND_FILE_TIMEOUT_MS : REQUEST_TIMEOUT_MS,
        ),
      };
      this.pending.set(request.requestId, pending);
      if (this.pollWaiter) {
        pending.dispatched = true;
        this.pollWaiter(request);
      } else this.queue.push(request);
    });
  }

  private completedReplay(
    request: CrossHostAgentRequest,
    caller: Pending["caller"],
    callerRole: CrossHostAgentCallerRole,
    old: Completed,
  ): CrossHostAgentResult {
    if (
      !this.sameCaller(old.caller, caller) ||
      JSON.stringify(old.request) !== JSON.stringify(request)
    )
      return this.failure(request, "denied", "CROSS_HOST_REPLAY_MISMATCH");
    // A fresh ID re-enters both authority boundaries. Reopening this ID could
    // accept a delayed original response without fresh target authorization.
    if (isRead(request))
      return this.failure(request, "unavailable", "CROSS_HOST_READ_REFRESH_REQUIRED");
    if (callerRole !== old.callerRole)
      return this.failure(request, "unknown_outcome", "CROSS_HOST_GRANT_REVOKED");
    return old.result;
  }

  private settle(pending: Pending, result: CrossHostAgentResult): void {
    if (this.pending.get(pending.request.requestId) !== pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(pending.request.requestId);
    this.queue = this.queue.filter((item) => item.requestId !== pending.request.requestId);
    this.completed.set(result.requestId, {
      request: pending.request,
      caller: pending.caller,
      callerRole: pending.callerRole,
      result: isRead(pending.request)
        ? this.failure(pending.request, "unavailable", "CROSS_HOST_READ_REFRESH_REQUIRED")
        : result,
      expiresAt: Date.now() + COMPLETED_RETENTION_MS,
    });
    if (this.completed.size > MAX_RETAINED)
      this.completed.delete(this.completed.keys().next().value!);
    this.record("request_settled", { requestId: result.requestId, status: result.status });
    pending.resolve(result);
  }

  private sameCaller(left: Pending["caller"], right: Pending["caller"]): boolean {
    return left?.agentId === right?.agentId && left?.workspaceId === right?.workspaceId;
  }

  private failPending(status: CrossHostAgentResult["status"], code: string): void {
    for (const pending of this.pending.values())
      this.settle(
        pending,
        this.failure(
          pending.request,
          pending.dispatched && !isRead(pending.request) ? "unknown_outcome" : status,
          code,
        ),
      );
    this.pollWaiter?.(null);
  }

  private failure(
    request: CrossHostAgentRequest,
    status: CrossHostAgentResult["status"],
    code: string,
  ): CrossHostAgentResult {
    return {
      requestId: request.requestId,
      status,
      serverId: request.serverId,
      projectId: request.projectId,
      workspaceId: request.workspaceId,
      ...(request.operation === "discover" ? { operation: "discover" as const } : {}),
      ...("agentId" in request && request.agentId ? { agentId: request.agentId } : {}),
      ...(request.operation === "respond"
        ? { permissionRequestId: request.permissionRequestId }
        : {}),
      code,
    };
  }

  private revoked(pending: Pending): CrossHostAgentResult {
    const write = !isRead(pending.request);
    return this.failure(
      pending.request,
      write && pending.dispatched ? "unknown_outcome" : "denied",
      "CROSS_HOST_GRANT_REVOKED",
    );
  }
}

export function newCrossHostRequestId(): string {
  return randomUUID();
}
