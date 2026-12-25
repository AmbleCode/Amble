import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import { CHECKPOINT_CODES, CloudCheckpointError } from "./validation.js";
import type { CloudCheckpointHostPort } from "./host-port.js";
import type { CheckpointRestoreAuthority } from "./types.js";

/**
 * The few Session members the checkpoint request needs. Session builds this once; every member
 * reads live Session state when called, so a handler sees the same values the inline code did.
 */
export interface CloudCheckpointSessionContext {
  /** The signal of the request being dispatched. */
  requestSignal(): AbortSignal;
  /** The currently configured checkpoint port. */
  port(): CloudCheckpointHostPort | undefined;
  /** Live write authority for checkpoints (Session.allowsCloudCheckpoints). */
  allowsCheckpoints(): boolean;
  /** Owner authority (Session.allowsOwnerAccountTransfer). */
  allowsOwner(): boolean;
  workspaceRegistry(): WorkspaceRegistry;
  projectRegistry(): ProjectRegistry;
  /** The grant lifetime signal; replaced when permissions change. */
  harnessSignal(): AbortSignal;
  /** The remote principal, or "local-owner". */
  principalId(): string;
  isCleanedUp(): boolean;
  emit(message: SessionOutboundMessage): void;
}

export function handleCloudCheckpointRequest(
  ctx: CloudCheckpointSessionContext,
  msg: Extract<SessionInboundMessage, { type: "cloud.checkpoint.request" }>,
): Promise<void> {
  const signal = ctx.requestSignal();
  const port = ctx.port();
  const workspaceId = msg.request.workspaceId;
  const restoreAuthorities = new Set<CheckpointRestoreAuthority>();
  return (async () => {
    if (!port || !ctx.allowsCheckpoints())
      throw new CloudCheckpointError(CHECKPOINT_CODES.UNAVAILABLE);
    const initial = await ctx.workspaceRegistry().get(workspaceId);
    const project = initial?.projectId ? await ctx.projectRegistry().get(initial.projectId) : null;
    if (!initial || initial.archivedAt || !project || project.archivedAt)
      throw new CloudCheckpointError(CHECKPOINT_CODES.DENIED);
    const authorize = async () => {
      if (signal.aborted || ctx.port() !== port || !ctx.allowsCheckpoints()) return false;
      const workspace = await ctx.workspaceRegistry().get(workspaceId);
      const currentProject = await ctx.projectRegistry().get(project.projectId);
      if (
        !workspace ||
        workspace.archivedAt ||
        workspace.cwd !== initial.cwd ||
        workspace.projectId !== initial.projectId ||
        !currentProject ||
        currentProject.archivedAt ||
        currentProject.rootPath !== project.rootPath
      )
        return false;
      return !signal.aborted && ctx.port() === port && ctx.allowsCheckpoints();
    };
    const acquireRestoreAuthority = async (): Promise<CheckpointRestoreAuthority | null> => {
      const projects = ctx.projectRegistry(),
        workspaces = ctx.workspaceRegistry();
      // Registries that cannot report mutations cannot prove a captured root stays admitted
      // across the gateway's asynchronous path checks.
      if (!projects.subscribeToMutations || !workspaces.subscribeToMutations) return null;
      const retired = new AbortController();
      const subscriptions: Array<() => void> = [];
      const retire = () => retired.abort();
      // A grant change aborts this lifetime; a replacement must not revive an older restore proof.
      const grant = ctx.harnessSignal();
      const current = () => {
        if (
          retired.signal.aborted ||
          grant.aborted ||
          ctx.harnessSignal() !== grant ||
          signal.aborted ||
          ctx.port() !== port ||
          ctx.projectRegistry() !== projects ||
          ctx.workspaceRegistry() !== workspaces ||
          !ctx.allowsCheckpoints()
        ) {
          retire();
          return false;
        }
        return true;
      };
      const authority: CheckpointRestoreAuthority = {
        signal: retired.signal,
        current,
        dispose: () => {
          retire();
          restoreAuthorities.delete(authority);
          for (const unsubscribe of subscriptions.splice(0)) {
            try {
              unsubscribe();
            } catch {
              /* Withdrawal must not reopen a retired grant. */
            }
          }
          signal.removeEventListener("abort", retire);
          grant.removeEventListener("abort", retire);
        },
      };
      try {
        subscriptions.push(
          projects.subscribeToMutations((mutation) => {
            if (mutation.projectId === initial.projectId) retire();
          }),
        );
        subscriptions.push(
          workspaces.subscribeToMutations((mutation) => {
            if (mutation.workspaceId === workspaceId) retire();
          }),
        );
        signal.addEventListener("abort", retire, { once: true });
        grant.addEventListener("abort", retire, { once: true });
        restoreAuthorities.add(authority);
        if (!(await authorize()) || !current()) {
          authority.dispose();
          return null;
        }
        return authority;
      } catch {
        authority.dispose();
        return null;
      }
    };
    if (!(await authorize())) throw new CloudCheckpointError(CHECKPOINT_CODES.DENIED);
    const result = await port.request(
      {
        principalId: ctx.principalId(),
        authorize,
        acquireRestoreAuthority,
        owner: () => ctx.allowsOwner(),
      },
      msg.request,
    );
    if (!(await authorize())) throw new CloudCheckpointError(CHECKPOINT_CODES.DENIED);
    ctx.emit({
      type: "cloud.checkpoint.response",
      payload: {
        requestId: msg.requestId,
        workspaceId: msg.request.workspaceId,
        cloudComputerId: msg.request.cloudComputerId,
        result,
      },
    });
  })()
    .catch((error: unknown) => {
      if (signal.aborted || ctx.isCleanedUp()) return;
      const code =
        error instanceof CloudCheckpointError ? error.code : CHECKPOINT_CODES.UNAVAILABLE;
      ctx.emit({
        type: "rpc_error",
        payload: { requestId: msg.requestId, requestType: msg.type, code, error: code },
      });
    })
    .finally(() => {
      for (const authority of Array.from(restoreAuthorities)) authority.dispose();
    });
}
