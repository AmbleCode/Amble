import type {
  CrossHostAgentRequest,
  CrossHostTargetAgentRequest,
  CrossHostAgentResult,
} from "@getpaseo/protocol/cross-host-agent-bridge";
import type { DaemonClient, FetchWorkspacesEntry } from "@getpaseo/client/internal/daemon-client";
import { parentAddressLabels } from "@getpaseo/protocol/agent-labels";
import { MAX_FILE_UPLOAD_BYTES } from "@getpaseo/protocol/file-upload";
import { sha256 } from "@noble/hashes/sha2.js";
import { getDesktopHost } from "@/desktop/host";
import { normalizeWorkspacePath } from "@/utils/workspace-identity";
import { stripSecretsFromText } from "../../diagnostics/error-history";
import { inspectPendingRequests } from "./agent-pending-requests";
import {
  CrossHostPermissionResponseError,
  matchesCrossHostPermissionResolution,
  prepareCrossHostPermissionResponse,
} from "./agent-permission-response";

export type ClientLookup = (serverId: string) => DaemonClient | null;
export interface HostIdentity {
  clientGeneration: number;
  activeConnectionId: string | null;
}
export interface ExecutionGuards {
  listHosts?(): Array<{ serverId: string; label: string }>;
  getIdentity(serverId: string): HostIdentity | null;
  authorizeWrite(requestId: string): Promise<boolean>;
  authorizeRequest?(requestId: string): Promise<"owner" | "developer" | "granted" | null>;
}
const INSPECTION_CHARACTER_BUDGET = 12_000;

function boundInspectionContext(result: CrossHostAgentResult): CrossHostAgentResult {
  const bounded = { ...result };
  // Prioritize recent context in oversized opt-in replies. Calls without context
  // retain the full legacy final answer.
  if (JSON.stringify(bounded).length > INSPECTION_CHARACTER_BUDGET) delete bounded.finalText;
  let excerptLimit = 2000;
  while (JSON.stringify(bounded).length > INSPECTION_CHARACTER_BUDGET && excerptLimit > 0) {
    excerptLimit = Math.floor(excerptLimit / 2);
    bounded.recentMessages = bounded.recentMessages?.map((message) => ({
      ...message,
      text: message.text.slice(0, excerptLimit),
    }));
  }
  return bounded;
}

class WaitDeadlineError extends Error {}
class ExecutionFailure extends Error {
  constructor(
    readonly status: CrossHostAgentResult["status"],
    readonly code: string,
  ) {
    super(code);
  }
}
export function crossHostFailure(
  request: CrossHostAgentRequest,
  status: CrossHostAgentResult["status"],
  code: string,
): CrossHostAgentResult {
  return {
    requestId: request.requestId,
    serverId: request.serverId,
    projectId: request.projectId,
    workspaceId: request.workspaceId,
    ...(request.operation === "discover" ? { operation: "discover" as const } : {}),
    ...("agentId" in request && request.agentId ? { agentId: request.agentId } : {}),
    ...(request.operation === "respond"
      ? { permissionRequestId: request.permissionRequestId }
      : {}),
    status,
    code,
  };
}
/**
 * Names why the target refused an agent creation without relaying its message text, which can
 * carry paths or provider details. Only the target's structured error code can make the refusal
 * definite; message text never can, because text after a completed write could imitate it. A
 * leading UPPER_SNAKE code from the target's own error is appended to the stable code.
 */
function classifyCreateRefusal(error: Error): string {
  if ((error as { code?: unknown }).code === "provider_unavailable")
    return "CROSS_HOST_PROVIDER_UNAVAILABLE";
  const code = /^([A-Z][A-Z0-9]{1,15}(?:_[A-Z0-9]{1,24}){1,4})(?=$|[:\s])/.exec(
    error.message.trim(),
  )?.[1];
  return code ? `CROSS_HOST_TARGET_ERROR:${code}` : "CROSS_HOST_TARGET_ERROR";
}

/** The caller gets only a stable code, so keep the real transfer error in the local log. */
function logSendFileFailure(operation: string, error: unknown): void {
  if (operation !== "send_file") return;
  const detail = error instanceof Error ? error.message.slice(0, 200) : "UNKNOWN_ERROR";
  console.warn("CROSS_HOST_FILE_SEND_FAILED", detail);
}

async function withinWaitDeadline<T>(deadline: number, work: () => Promise<T>): Promise<T> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new WaitDeadlineError();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new WaitDeadlineError()), remaining);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** One execution owns its connection snapshot and never borrows a replacement client. */
export class CrossHostRequestExecution {
  private writeStarted = false;
  constructor(
    private readonly request: CrossHostTargetAgentRequest,
    private readonly client: DaemonClient,
    private readonly identity: HostIdentity,
    private readonly getClient: ClientLookup,
    private readonly guards: ExecutionGuards,
    private readonly waitDeadline: number | null,
  ) {}

  private assertCurrent(status: CrossHostAgentResult["status"] = "unavailable"): void {
    const current = this.guards.getIdentity(this.request.serverId);
    if (
      this.getClient(this.request.serverId) !== this.client ||
      current?.clientGeneration !== this.identity.clientGeneration ||
      current?.activeConnectionId !== this.identity.activeConnectionId ||
      this.client.getConnectionState().status !== "connected" ||
      this.client.getLastServerInfoMessage()?.serverId !== this.request.serverId
    )
      throw new ExecutionFailure(status, "CROSS_HOST_TARGET_CHANGED");
  }
  private async authorize(status: CrossHostAgentResult["status"] = "denied"): Promise<void> {
    let role: "owner" | "developer" | "granted" | null;
    if (this.guards.authorizeRequest)
      role = await this.guards.authorizeRequest(this.request.requestId);
    else role = (await this.guards.authorizeWrite(this.request.requestId)) ? "granted" : null;
    if (!role) throw new ExecutionFailure(status, "CROSS_HOST_GRANT_REVOKED");
    const permissions = this.client.getLastServerInfoMessage()?.permissions;
    const required = ["inspect", "wait"].includes(this.request.operation)
      ? "workspace.read"
      : "workspace.write";
    if (permissions && (!permissions.includes("workspace.read") || !permissions.includes(required)))
      throw new ExecutionFailure(status, "CROSS_HOST_TARGET_DENIED");
    // The Developer level is retired (2026-11-16): a stale "developer" role is denied, never widened.
    if (role === "developer") throw new ExecutionFailure(status, "CROSS_HOST_TARGET_DENIED");
  }
  private async workspace(): Promise<FetchWorkspacesEntry> {
    let cursor: string | undefined;
    for (let pageNumber = 0; pageNumber < 5; pageNumber++) {
      const fetchPage = () =>
        this.client.fetchWorkspaces({
          filter: { projectId: this.request.projectId },
          page: { limit: 200, ...(cursor ? { cursor } : {}) },
        });
      const page =
        this.waitDeadline === null
          ? await fetchPage()
          : await withinWaitDeadline(this.waitDeadline, fetchPage);
      this.assertCurrent();
      const matching = page.entries.find(
        (entry) =>
          entry.id === this.request.workspaceId && entry.projectId === this.request.projectId,
      );
      if (matching) return matching;
      if (!page.pageInfo.hasMore || !page.pageInfo.nextCursor) break;
      cursor = page.pageInfo.nextCursor;
    }
    throw new ExecutionFailure("denied", "CROSS_HOST_PROJECT_MISMATCH");
  }
  private success(): CrossHostAgentResult {
    const { requestId, serverId, projectId, workspaceId, agentId } = this.request;
    return {
      requestId,
      serverId,
      projectId,
      workspaceId,
      ...(agentId ? { agentId } : {}),
      status: "ok",
    };
  }
  private async prepareWrite(): Promise<void> {
    await this.authorize();
    this.assertCurrent();
    this.writeStarted = true;
  }
  private async createWorkspace(): Promise<CrossHostAgentResult> {
    await this.prepareWrite();
    const { requestId, projectId, workspaceOptions } = this.request;
    const created = await this.client.createWorkspace({
      source: {
        kind: "worktree",
        action: "branch-off",
        projectId,
        ...(workspaceOptions?.branchName ? { branchName: workspaceOptions.branchName } : {}),
        ...(workspaceOptions?.baseBranch ? { baseBranch: workspaceOptions.baseBranch } : {}),
      },
      ...(workspaceOptions?.title ? { title: workspaceOptions.title } : {}),
      requestId,
      idempotencyKey: requestId,
    });
    this.assertCurrent("unknown_outcome");
    await this.authorize("unknown_outcome");
    this.assertCurrent("unknown_outcome");
    if (!created.workspace || created.workspace.projectId !== projectId)
      throw new ExecutionFailure("unknown_outcome", "CROSS_HOST_WORKSPACE_MISMATCH");
    return { ...this.success(), createdWorkspaceId: created.workspace.id };
  }
  private async createAgent(workspace: FetchWorkspacesEntry): Promise<CrossHostAgentResult> {
    await this.authorize();
    this.assertCurrent();
    // Only the target descriptor's own directory can select an agent workspace.
    const cwd = normalizeWorkspacePath(workspace.workspaceDirectory);
    if (!cwd) throw new ExecutionFailure("unavailable", "CROSS_HOST_WORKSPACE_ROOT_UNAVAILABLE");
    this.writeStarted = true;
    const agent = await this.client.createAgent({
      provider: this.request.provider!,
      ...this.request.settings,
      ...(this.request.title ? { title: this.request.title } : {}),
      // Same links a same-computer child gets, so it is listed under its creator.
      ...(this.request.parent ? { labels: parentAddressLabels(this.request.parent) } : {}),
      cwd,
      workspaceId: this.request.workspaceId,
      initialPrompt: this.request.prompt!,
      confirmRemoteAgent: true,
      crossHostOrchestration: true,
      idempotencyKey: this.request.requestId,
      clientMessageId: this.request.requestId,
    });
    this.assertCurrent("unknown_outcome");
    if (agent.workspaceId !== this.request.workspaceId)
      throw new ExecutionFailure("denied", "CROSS_HOST_WORKSPACE_MISMATCH");
    return { ...this.success(), agentId: agent.id, agentStatus: agent.status };
  }
  private assertAgent(agent: { id: string; workspaceId?: string | null }): void {
    if (agent.id !== this.request.agentId)
      throw new ExecutionFailure("denied", "CROSS_HOST_AGENT_MISMATCH");
    if (agent.workspaceId !== this.request.workspaceId)
      throw new ExecutionFailure("denied", "CROSS_HOST_WORKSPACE_MISMATCH");
  }
  private async existingAgent(): Promise<CrossHostAgentResult> {
    const timeout =
      this.waitDeadline === null
        ? 15_000
        : Math.min(15_000, Math.max(1, this.waitDeadline - Date.now()));
    const fetch = () => this.client.fetchAgent({ agentId: this.request.agentId!, timeout });
    const found =
      this.waitDeadline === null
        ? await fetch()
        : await withinWaitDeadline(this.waitDeadline, fetch);
    const read = ["inspect", "wait"].includes(this.request.operation);
    this.assertCurrent(
      read || this.request.operation === "respond" ? "unavailable" : "unknown_outcome",
    );
    if (!found) throw new ExecutionFailure("not_found", "CROSS_HOST_AGENT_NOT_FOUND");
    this.assertAgent(found.agent);
    if (read) return this.readAgent(found.agent);
    if (this.request.operation === "respond") return this.respondToPermission(found.agent);
    if (
      this.request.operation === "send" &&
      this.request.activeTurnBehavior === "steer" &&
      this.client.getLastServerInfoMessage()?.features?.crossHostAgentSafeSend !== true
    )
      throw new ExecutionFailure("unavailable", "CROSS_HOST_SAFE_SEND_UNSUPPORTED");
    await this.prepareWrite();
    if (this.request.operation === "send")
      await this.client.sendAgentMessage(this.request.agentId!, this.request.prompt!, {
        messageId: this.request.requestId,
        confirmRemoteAgent: true,
        ...(this.request.activeTurnBehavior
          ? { activeTurnBehavior: this.request.activeTurnBehavior }
          : {}),
        ...(this.request.activeTurnBehavior === "steer" ? { safeFollowup: true as const } : {}),
      });
    else if (this.request.operation === "cancel")
      await this.client.cancelAgent(this.request.agentId!);
    else throw new ExecutionFailure("denied", "CROSS_HOST_INVALID_REQUEST");
    this.assertCurrent("unknown_outcome");
    return this.success();
  }
  private async respondToPermission(
    agent: NonNullable<Awaited<ReturnType<DaemonClient["fetchAgent"]>>>["agent"],
  ): Promise<CrossHostAgentResult> {
    const permissionRequestId = this.request.permissionRequestId!;
    const requested = this.request.response!;
    // A shared chat's changes are for the Owner to answer, never an agent (ADR-0357). This
    // request would otherwise reach the computer on the Owner's own connection.
    const shared = agent.pendingPermissions?.some(
      (pending) => pending.id === permissionRequestId && pending.metadata?.workspaceShare === true,
    );
    if (shared) throw new ExecutionFailure("denied", "WORKSPACE_SHARE_OWNER_APPROVAL_REQUIRED");
    const response = prepareCrossHostPermissionResponse(
      agent.pendingPermissions,
      permissionRequestId,
      requested,
    );
    await this.prepareWrite();
    const resolved = await this.client.respondToPermissionAndWait(
      agent.id,
      permissionRequestId,
      response,
    );
    this.assertCurrent("unknown_outcome");
    await this.authorize("unknown_outcome");
    this.assertCurrent("unknown_outcome");
    if (
      resolved.agentId !== agent.id ||
      resolved.requestId !== permissionRequestId ||
      !matchesCrossHostPermissionResolution(resolved.resolution, requested)
    )
      throw new ExecutionFailure("unknown_outcome", "CROSS_HOST_PERMISSION_RESPONSE_UNCONFIRMED");
    return { ...this.success(), permissionRequestId };
  }
  private async messages(
    agentId: string,
  ): Promise<Pick<CrossHostAgentResult, "recentMessages" | "finalText">> {
    const remaining = this.waitDeadline === null ? 15_000 : this.waitDeadline - Date.now();
    // Optional enrichment must not turn an already completed wait into a timeout.
    if (remaining <= 0) return {};
    const fetch = () =>
      this.client.fetchAgentTimeline(agentId, {
        direction: "tail",
        limit: 40,
        projection: "projected",
        timeout: Math.min(15_000, remaining),
      });
    let timeline: Awaited<ReturnType<typeof fetch>>;
    try {
      timeline =
        this.waitDeadline === null
          ? await fetch()
          : await withinWaitDeadline(this.waitDeadline, fetch);
    } catch (error) {
      if (
        this.waitDeadline === null ||
        (!(error instanceof WaitDeadlineError) && Date.now() < this.waitDeadline)
      )
        throw error;
      return {};
    }
    this.assertCurrent();
    const last = timeline.entries
      .toReversed()
      .find(({ item }) => item.type === "assistant_message");
    const finalText =
      last?.item.type === "assistant_message"
        ? stripSecretsFromText(last.item.text).slice(0, 8192)
        : undefined;
    const recentMessages = timeline.entries
      .flatMap(({ item }) =>
        item.type === "assistant_message" || item.type === "user_message"
          ? [
              {
                role:
                  item.type === "assistant_message" ? ("assistant" as const) : ("user" as const),
                text: stripSecretsFromText(item.text).slice(0, 2000),
              },
            ]
          : [],
      )
      .slice(-6);
    return { recentMessages, ...(finalText ? { finalText } : {}) };
  }
  private async readAgent(
    initial: NonNullable<Awaited<ReturnType<DaemonClient["fetchAgent"]>>>["agent"],
  ): Promise<CrossHostAgentResult> {
    let agent = initial;
    if (this.request.operation === "wait") {
      // The client allows five extra seconds for the correlated wait response.
      const timeout = Math.min(
        this.request.timeoutMs ?? 30_000,
        this.waitDeadline! - Date.now() - 5_000,
      );
      if (timeout < 1) throw new ExecutionFailure("timeout", "CROSS_HOST_WAIT_TIMEOUT");
      const result = await withinWaitDeadline(this.waitDeadline!, () =>
        this.client.waitForFinish(this.request.agentId!, timeout),
      );
      this.assertCurrent();
      if (result.status === "timeout")
        throw new ExecutionFailure("timeout", "CROSS_HOST_WAIT_TIMEOUT");
      if (result.final) agent = result.final;
    }
    this.assertAgent(agent);
    if (this.request.includePendingRequests && !Array.isArray(agent.pendingPermissions))
      throw new ExecutionFailure("unavailable", "CROSS_HOST_PENDING_REQUESTS_UNAVAILABLE");
    const pending = this.request.includePendingRequests
      ? inspectPendingRequests(agent.pendingPermissions)
      : {};
    const context: Pick<CrossHostAgentResult, "recentMessages" | "finalText"> =
      agent.status === "idle" || this.request.includeContext ? await this.messages(agent.id) : {};
    const finalText = agent.status === "idle" ? context.finalText : undefined;
    this.assertCurrent();
    await this.authorize();
    this.assertCurrent();
    const result: CrossHostAgentResult = {
      ...this.success(),
      agentId: agent.id,
      agentStatus: agent.status,
      ...(finalText ? { finalText } : {}),
      ...(this.request.includeContext ? { recentMessages: context.recentMessages ?? [] } : {}),
      ...pending,
    };
    return this.request.includeContext || this.request.includePendingRequests
      ? boundInspectionContext(result)
      : result;
  }
  private async copySourceForTransfer(
    invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>,
    sourcePath: string,
    fileName: string,
    size: number,
  ): Promise<string> {
    const attachmentId = `transfer_${this.request.requestId.replace(/[^A-Za-z0-9_-]/g, "")}`;
    const extension = /\.[A-Za-z0-9]{1,16}$/.exec(fileName)?.[0]?.toLowerCase() ?? ".bin";
    const copied = (await invoke("copy_attachment_file", {
      attachmentId,
      sourcePath,
      extension,
      maxBytes: MAX_FILE_UPLOAD_BYTES,
    })) as { path?: unknown; byteSize?: unknown };
    if (typeof copied?.path !== "string" || copied.path.length === 0)
      throw new ExecutionFailure("unavailable", "CROSS_HOST_FILE_TRANSFER_UNAVAILABLE");
    if (typeof copied.byteSize !== "number" || copied.byteSize !== size)
      throw new ExecutionFailure("unavailable", "CROSS_HOST_FILE_CHANGED");
    return copied.path;
  }

  private async transferManagedFile(
    invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>,
    managedPath: string,
    fileName: string,
    size: number,
  ): Promise<CrossHostAgentResult> {
    const hash = sha256.create();
    const read = async (offset: number, length: number): Promise<Uint8Array> => {
      this.assertCurrent("unknown_outcome");
      const bytes = (await invoke("read_attachment_chunk", {
        path: managedPath,
        offset,
        length,
      })) as unknown;
      if (!(bytes instanceof Uint8Array) || bytes.byteLength !== length)
        throw new ExecutionFailure("unknown_outcome", "CROSS_HOST_FILE_CHANGED");
      hash.update(bytes);
      return bytes;
    };
    this.writeStarted = true;
    const uploaded = await this.client.uploadFile({
      fileName,
      mimeType: "application/octet-stream",
      purpose: "file-transfer",
      source: { size, read },
      requestId: this.request.requestId,
    });
    if (!uploaded.file || uploaded.file.size !== size) {
      const denied = uploaded.error === "FILE_TRANSFER_DENIED";
      // The reason comes from a newer receiver; only its known, stable names are relayed.
      const reason = /^RECEIVER_[A-Z_]{3,40}$/.test(uploaded.reason ?? "") ? uploaded.reason : null;
      let code = "CROSS_HOST_FILE_TRANSFER_FAILED";
      if (denied) code = `CROSS_HOST_FILE_TRANSFER_DENIED${reason ? `:${reason}` : ""}`;
      throw new ExecutionFailure(denied ? "denied" : "unavailable", code);
    }
    const digest = Array.from(hash.digest(), (byte) => byte.toString(16).padStart(2, "0")).join("");
    this.assertCurrent("unknown_outcome");
    await this.authorize("unknown_outcome");
    this.assertCurrent("unknown_outcome");
    const committed = await this.client.commitFileTransfer({
      uploadId: uploaded.file.id,
      fileName: uploaded.file.fileName,
      size: uploaded.file.size,
      sha256: digest,
      requestId: this.request.requestId,
    });
    this.assertCurrent("unknown_outcome");
    if (committed.status !== "saved" || !committed.path) {
      let status: CrossHostAgentResult["status"] = "unavailable";
      if (committed.status === "denied") status = "denied";
      else if (committed.status === "unknown") status = "unknown_outcome";
      throw new ExecutionFailure(status, "CROSS_HOST_FILE_TRANSFER_FAILED");
    }
    return {
      ...this.success(),
      file: {
        fileName: committed.fileName ?? uploaded.file.fileName,
        size: committed.size ?? uploaded.file.size,
        sha256: digest,
        path: committed.path,
      },
    };
  }

  private async sendFile(): Promise<CrossHostAgentResult> {
    if (!this.client.supportsFileTransfer())
      throw new ExecutionFailure("unavailable", "CROSS_HOST_FILE_TRANSFER_UNSUPPORTED");
    const invoke = getDesktopHost()?.invoke;
    if (!invoke) throw new ExecutionFailure("unavailable", "CROSS_HOST_FILE_TRANSFER_UNAVAILABLE");
    const { sourcePath, fileName, size } = this.request;
    if (!sourcePath || !fileName || size === undefined || size > MAX_FILE_UPLOAD_BYTES)
      throw new ExecutionFailure("denied", "CROSS_HOST_FILE_TRANSFER_INVALID");
    await this.authorize();
    this.assertCurrent();
    const managedPath = await this.copySourceForTransfer(invoke, sourcePath, fileName, size);
    try {
      return await this.transferManagedFile(invoke, managedPath, fileName, size);
    } finally {
      await invoke("delete_attachment_file", { path: managedPath }).catch(() => undefined);
    }
  }
  /** The result for a remote create the target refused, with the cause named; null otherwise. */
  private createRefusal(
    error: unknown,
    status: CrossHostAgentResult["status"],
  ): CrossHostAgentResult | null {
    if (this.request.operation !== "create" || !(error instanceof Error)) return null;
    const cause = classifyCreateRefusal(error);
    // A provider the target reports as unavailable (structured code) is refused before any agent
    // exists, so the caller gets a definite result instead of an invitation to retry.
    const definite = cause === "CROSS_HOST_PROVIDER_UNAVAILABLE";
    return crossHostFailure(this.request, definite ? "unavailable" : status, cause);
  }
  async run(): Promise<CrossHostAgentResult> {
    try {
      await this.authorize();
      this.assertCurrent();
      const workspace = await this.workspace();
      if (this.request.operation === "create_workspace") return await this.createWorkspace();
      if (this.request.operation === "create") return await this.createAgent(workspace);
      if (this.request.operation === "send_file") return await this.sendFile();
      return await this.existingAgent();
    } catch (error) {
      if (error instanceof ExecutionFailure)
        return crossHostFailure(this.request, error.status, error.code);
      if (error instanceof CrossHostPermissionResponseError)
        return crossHostFailure(this.request, error.status, error.code);
      if (this.request.operation === "respond" && this.writeStarted)
        return crossHostFailure(
          this.request,
          "unknown_outcome",
          "CROSS_HOST_PERMISSION_RESPONSE_UNCONFIRMED",
        );
      if (error instanceof WaitDeadlineError)
        return crossHostFailure(this.request, "timeout", "CROSS_HOST_WAIT_TIMEOUT");
      if (
        this.request.operation === "send" &&
        this.request.activeTurnBehavior === "steer" &&
        error instanceof Error
      ) {
        const refused = error.message.match(
          /\b(AGENT_MULTITASK_(?:STEER_UNAVAILABLE|INPUT_PENDING))\b/,
        );
        if (refused) return crossHostFailure(this.request, "unavailable", refused[1]!);
      }
      logSendFileFailure(this.request.operation, error);
      const denial =
        error instanceof Error && /denied|access|permission|not authorized/i.test(error.message);
      let status: CrossHostAgentResult["status"] = this.writeStarted
        ? "unknown_outcome"
        : "unavailable";
      if (denial) status = "denied";
      const refusal = denial ? null : this.createRefusal(error, status);
      if (refusal) return refusal;
      return crossHostFailure(
        this.request,
        status,
        denial ? "CROSS_HOST_TARGET_DENIED" : "CROSS_HOST_TARGET_ERROR",
      );
    }
  }
}
