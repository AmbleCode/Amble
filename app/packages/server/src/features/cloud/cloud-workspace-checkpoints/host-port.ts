import {
  CloudCheckpointHostRequestSchema,
  type CloudCheckpointHostRequest,
} from "@getpaseo/protocol/cloud-workspace-checkpoints";
import {
  CloudCheckpointSessionResultSchema,
  type CloudCheckpointSessionResult,
} from "@getpaseo/protocol/messages";
import { createProjectCheckpointFilesystem } from "./filesystem.js";
import type { CloudProjectSync } from "./project-sync.js";
import { CloudWorkspaceCheckpointService } from "./service.js";
import type {
  CheckpointOperation,
  CheckpointScope,
  CheckpointStore,
  CheckpointTransport,
  CheckpointRestoreAuthority,
} from "./types.js";
import {
  CHECKPOINT_CODES,
  CloudCheckpointError,
  fail,
  scopeKey,
  scopeOf,
  validId,
} from "./validation.js";

export interface CloudCheckpointHostContext {
  /** Actual admitted host actor; deliberately separate from the stable transfer account. */
  principalId: string;
  /** Current Session principal, workspace/project, source and permission checks. */
  authorize(): Promise<boolean>;
  /** Issued only by the actual Session/project grant owner, never a renderer boolean. */
  acquireRestoreAuthority?(): Promise<CheckpointRestoreAuthority | null>;
  /** Live owner (not Developer or viewer) proof; required for automatic project sync consent. */
  owner?(): boolean;
}

export interface CloudCheckpointHostPort {
  /** Advertise only the new latest/return.sync actions; this is not a background sync grant. */
  readonly safeReturn?: boolean;
  /** Advertise sync.status/sync.control only when durable grants exist. */
  readonly projectSync?: boolean;
  request(
    context: CloudCheckpointHostContext,
    request: CloudCheckpointHostRequest,
  ): Promise<CloudCheckpointSessionResult>;
  close(): Promise<void>;
}

export interface CloudCheckpointTransferBinding {
  bindingId: string;
  hostId: string;
  localWorkspaceId: string;
  localProjectId: string;
  expiresAt: string;
  /** The identical, control-issued scope is used at both ends of the transfer. */
  scope: CheckpointScope;
  transport: CheckpointTransport;
  /** Trusted capability owner checks expiry/revocation and exact operation at the broker. */
  authorize(operation: CheckpointOperation): Promise<boolean>;
  /** Present when the bound token is a durable control-issued automatic sync grant. */
  automaticSync?: {
    grantId: string;
    renewAfter: string;
    credential(): { token: string; grantId: string; expiresAt: string; renewAfter: string };
  };
}

export interface CloudCheckpointHostOptions {
  hostId: string;
  /** This source computer's live, host-owned Web Access permission. */
  webAccessEnabled(): boolean;
  store: CheckpointStore;
  resolveWorkspace(
    id: string,
  ): Promise<{ projectId: string; root: string; revision: string } | null>;
  /** Verifies a scoped control-issued capability. No endpoint/root/account bearer from the renderer. */
  resolveBinding(input: {
    actorPrincipalId: string;
    localWorkspaceId: string;
    localProjectId: string;
    cloudComputerId: string;
    bindingToken: string;
  }): Promise<CloudCheckpointTransferBinding>;
  /** Composition-owned automatic sync engine; this port never starts or closes it. */
  projectSync?: CloudProjectSync;
  now?(): number;
}

interface Entry {
  binding: CloudCheckpointTransferBinding;
  context: CloudCheckpointHostContext;
  workspace: { projectId: string; root: string; revision: string };
  service: CloudWorkspaceCheckpointService;
  /** Explicit return reviews prepared through this binding, for sync resume evidence. */
  returnReviews: Map<string, string>;
}

/** Maps host-local authorization to a stable cloud scope without inventing transferable grants. */
export function createCloudCheckpointHostPort(
  options: CloudCheckpointHostOptions,
): CloudCheckpointHostPort {
  if (!validId(options.hostId)) fail(CHECKPOINT_CODES.INVALID);
  const entries = new Map<string, Entry>();
  const bindingQueues = new Map<string, Promise<unknown>>();
  const now = () => options.now?.() ?? Date.now();
  let closed = false;
  const keyFor = (actor: string, workspaceId: string, cloudComputerId: string) =>
    JSON.stringify([actor, workspaceId, cloudComputerId]);
  const authorizeEntry = async (
    entry: Entry,
    operation: CheckpointOperation,
    verifyCapability = true,
  ) => {
    try {
      if (
        closed ||
        !options.webAccessEnabled() ||
        Date.parse(entry.binding.expiresAt) <= now() ||
        !(await entry.context.authorize())
      )
        return false;
      const current = await options.resolveWorkspace(entry.binding.localWorkspaceId);
      if (
        !current ||
        current.projectId !== entry.workspace.projectId ||
        current.root !== entry.workspace.root ||
        current.revision !== entry.workspace.revision
      )
        return false;
      if (!options.webAccessEnabled()) return false;
      if (verifyCapability && !(await entry.binding.authorize(operation))) return false;
      return (
        !closed &&
        Date.parse(entry.binding.expiresAt) > now() &&
        (await entry.context.authorize()) &&
        options.webAccessEnabled()
      );
    } catch {
      return false;
    }
  };
  const bind = async (
    context: CloudCheckpointHostContext,
    request: Extract<CloudCheckpointHostRequest, { action: "bind" }>,
  ) => {
    for (const [key, entry] of entries) {
      if (Date.parse(entry.binding.expiresAt) <= now()) {
        entries.delete(key);
        await entry.service.close();
      }
    }
    const selected = await options.resolveWorkspace(request.workspaceId);
    if (
      !selected ||
      !validId(selected.projectId) ||
      !selected.revision ||
      !(await context.authorize())
    )
      fail(CHECKPOINT_CODES.DENIED);
    const workspace = Object.freeze({ ...selected });
    if (!options.webAccessEnabled()) fail(CHECKPOINT_CODES.DENIED);
    const binding = await options.resolveBinding({
      actorPrincipalId: context.principalId,
      localWorkspaceId: request.workspaceId,
      localProjectId: workspace.projectId,
      cloudComputerId: request.cloudComputerId,
      bindingToken: request.input.bindingToken,
    });
    const scope = scopeOf(binding.scope);
    if (
      !validId(binding.bindingId) ||
      binding.hostId !== options.hostId ||
      binding.localWorkspaceId !== request.workspaceId ||
      binding.localProjectId !== workspace.projectId ||
      scope.cloudComputerId !== request.cloudComputerId ||
      !Number.isFinite(Date.parse(binding.expiresAt)) ||
      Date.parse(binding.expiresAt) <= now()
    )
      fail(CHECKPOINT_CODES.DENIED);
    const key = keyFor(context.principalId, request.workspaceId, request.cloudComputerId);
    const old = entries.get(key);
    if (!old && entries.size >= 64) fail(CHECKPOINT_CODES.UNAVAILABLE);
    if (old) {
      entries.delete(key);
      await old.service.close();
    }
    let entry: Entry;
    const filesystem = createProjectCheckpointFilesystem({
      resolveRoot: async () => {
        if (!(await authorizeEntry(entry, "read", false))) fail(CHECKPOINT_CODES.DENIED);
        return workspace.root;
      },
    });
    const service = new CloudWorkspaceCheckpointService({
      filesystem,
      store: options.store,
      transport: binding.transport,
      now,
      // Local capture does not disclose bytes. Broker admission is checked at both RPC boundaries;
      // each egress or restore fence additionally checks the live capability. Local actor/root/expiry
      // checks still run on every read, without a network round trip for each filesystem lookup.
      authorize: async (currentScope, operation) =>
        scopeKey(currentScope) === scopeKey(scope) &&
        authorizeEntry(
          entry,
          operation,
          operation === "upload" || operation === "download" || operation === "restore",
        ),
      acquireRestoreAuthority: async (currentScope) => {
        if (scopeKey(currentScope) !== scopeKey(scope)) fail(CHECKPOINT_CODES.DENIED);
        const issuerContext = entry.context;
        if (typeof issuerContext.acquireRestoreAuthority !== "function")
          fail(CHECKPOINT_CODES.UNAVAILABLE);
        if (!(await authorizeEntry(entry, "restore"))) fail(CHECKPOINT_CODES.DENIED);
        const authority = await issuerContext.acquireRestoreAuthority();
        if (
          !authority ||
          !(authority.signal instanceof AbortSignal) ||
          typeof authority.current !== "function" ||
          typeof authority.dispose !== "function"
        ) {
          try {
            authority?.dispose?.();
          } catch {
            /* Invalid authority stays unavailable. */
          }
          fail(CHECKPOINT_CODES.UNAVAILABLE);
        }
        return {
          signal: authority.signal,
          current: () => {
            try {
              return (
                !closed &&
                options.webAccessEnabled() &&
                entry.context === issuerContext &&
                Date.parse(entry.binding.expiresAt) > now() &&
                !authority.signal.aborted &&
                authority.current() === true
              );
            } catch {
              return false;
            }
          },
          dispose: () => authority.dispose(),
        };
      },
    });
    entry = {
      binding: { ...binding, scope },
      workspace,
      context,
      service,
      returnReviews: new Map(),
    };
    if (!(await authorizeEntry(entry, "read"))) {
      await service.close();
      fail(CHECKPOINT_CODES.DENIED);
    }
    entries.set(key, entry);
    return entry;
  };
  const executeSync = async (
    context: CloudCheckpointHostContext,
    request: Extract<CloudCheckpointHostRequest, { action: "sync.status" | "sync.control" }>,
    entry: Entry | undefined,
  ): Promise<CloudCheckpointSessionResult> => {
    const sync = options.projectSync;
    if (!sync?.available) fail(CHECKPOINT_CODES.UNAVAILABLE);
    if (context.owner?.() !== true) fail(CHECKPOINT_CODES.DENIED);
    if (!(await options.resolveWorkspace(request.workspaceId))) fail(CHECKPOINT_CODES.DENIED);
    const target = { workspaceId: request.workspaceId, cloudComputerId: request.cloudComputerId };
    let data: unknown;
    if (request.action === "sync.status") data = sync.status(target);
    else if (request.input.operation === "enable") {
      // Consent is created only against a live control-issued binding for this computer,
      // so the account captured here is the control service's, never a client claim.
      if (
        !entry ||
        entry.binding.scope.cloudComputerId !== request.cloudComputerId ||
        !(await authorizeEntry(entry, "read"))
      )
        fail(CHECKPOINT_CODES.UNAVAILABLE);
      // Background sync needs the durable grant the app bound; a ten-minute ticket is refused.
      const grant = entry.binding.automaticSync;
      if (sync.requiresGrantCredential && !grant) fail(CHECKPOINT_CODES.UNAVAILABLE);
      data = await sync.enable({
        ...target,
        accountPrincipalId: entry.binding.scope.principalId,
        ...(grant ? { grantCredential: grant.credential() } : {}),
      });
    } else if (request.input.operation === "disable") data = await sync.disable(target);
    else data = await sync.resume(target);
    if (!(await context.authorize()) || context.owner?.() !== true) fail(CHECKPOINT_CODES.DENIED);
    return CloudCheckpointSessionResultSchema.parse({ action: request.action, data });
  };
  const prepareReview = async (
    entry: Entry,
    input: Extract<CloudCheckpointHostRequest, { action: "return.prepare" }>["input"],
  ) => {
    const review = await entry.service.prepareReturn(entry.binding.scope, input);
    if (entry.returnReviews.size >= 32) entry.returnReviews.clear();
    entry.returnReviews.set(review.reviewId, review.returnRevision);
    return review;
  };
  const applyReview = async (
    entry: Entry,
    request: Extract<CloudCheckpointHostRequest, { action: "return.apply" }>,
  ) => {
    const returnRevision = entry.returnReviews.get(request.input.reviewId);
    const result = await entry.service.applyReturn(entry.binding.scope, request.input);
    entry.returnReviews.delete(request.input.reviewId);
    // The owner completed the explicit review for this exact revision.
    if (returnRevision)
      options.projectSync?.noteReturnReviewed({
        workspaceId: request.workspaceId,
        cloudComputerId: request.cloudComputerId,
        returnRevision,
      });
    return result;
  };
  const dispatch = async (
    entry: Entry,
    request: Exclude<CloudCheckpointHostRequest, { action: "sync.status" | "sync.control" }>,
  ): Promise<unknown> => {
    const service = entry.service,
      scope = entry.binding.scope;
    let data: unknown;
    switch (request.action) {
      case "bind":
        data = { scope, status: await service.getStatus(scope) };
        break;
      case "status":
        data = await service.getStatus(scope);
        break;
      case "latest":
        data = await service.getLatest(scope);
        break;
      case "return.sync":
        data = await service.syncReturn(scope, request.input);
        break;
      case "prepare":
        data = await service.prepareCheckpoint(scope, request.input);
        break;
      case "commit":
        data = await service.commitCheckpoint(scope, request.input);
        break;
      case "upload":
        data = await service.uploadCheckpoint(scope, request.input);
        break;
      case "download":
        data = await service.downloadCheckpoint(scope, request.input);
        break;
      case "return.prepare":
        data = await prepareReview(entry, request.input);
        break;
      case "return.apply":
        data = await applyReview(entry, request);
        break;
      case "continuous":
        data = await service.setContinuous(scope, request.input);
        break;
    }
    return data;
  };
  const execute = async (
    context: CloudCheckpointHostContext,
    input: CloudCheckpointHostRequest,
  ): Promise<CloudCheckpointSessionResult> => {
    if (closed || !validId(context.principalId) || !(await context.authorize()))
      fail(CHECKPOINT_CODES.DENIED);
    if (!options.webAccessEnabled()) fail(CHECKPOINT_CODES.DENIED);
    const parsed = CloudCheckpointHostRequestSchema.safeParse(input);
    if (!parsed.success) fail(CHECKPOINT_CODES.INVALID);
    const request = parsed.data;
    const key = keyFor(context.principalId, request.workspaceId, request.cloudComputerId);
    if (request.action === "sync.status" || request.action === "sync.control")
      return executeSync(context, request, entries.get(key));
    const entry = request.action === "bind" ? await bind(context, request) : entries.get(key);
    if (!entry) fail(CHECKPOINT_CODES.UNAVAILABLE);
    entry.context = context;
    if (!(await authorizeEntry(entry, "read"))) {
      entries.delete(key);
      await entry.service.close();
      fail(CHECKPOINT_CODES.DENIED);
    }
    const data = await dispatch(entry, request);
    if (!(await authorizeEntry(entry, "read"))) fail(CHECKPOINT_CODES.DENIED);
    return CloudCheckpointSessionResultSchema.parse({ action: request.action, data });
  };
  return {
    safeReturn: true,
    projectSync: options.projectSync?.available === true,
    request(context, request) {
      // Serialize binding and request dispatch so one source cannot borrow another in-flight context.
      const key = keyFor(context.principalId, request.workspaceId, request.cloudComputerId);
      const previous = bindingQueues.get(key) ?? Promise.resolve();
      const next = previous
        .catch(() => undefined)
        .then(async () => {
          try {
            return await execute(context, request);
          } catch (error) {
            if (error instanceof CloudCheckpointError) throw error;
            return fail(CHECKPOINT_CODES.UNAVAILABLE);
          }
        });
      bindingQueues.set(key, next);
      void next
        .finally(() => {
          if (bindingQueues.get(key) === next) bindingQueues.delete(key);
        })
        .catch(() => undefined);
      return next;
    },
    async close() {
      closed = true;
      await Promise.allSettled([...entries.values()].map((entry) => entry.service.close()));
      await Promise.allSettled(bindingQueues.values());
      entries.clear();
    },
  };
}
