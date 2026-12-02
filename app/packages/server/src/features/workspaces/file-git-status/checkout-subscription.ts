import type { FileGitStatusSnapshot } from "@getpaseo/protocol/file-git-status";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";

import type { SessionDelivery } from "../../../server/session/owned-subscriptions/index.js";
import type { WorkspaceGitService } from "../../../server/workspace-git-service.js";
import { expandTilde } from "../../../utils/path.js";

export interface CheckoutFileStatusPorts {
  host: {
    /** Live authority to read file status for `cwd`; absent admits (permission gates run first). */
    canReadFileGitStatus?(cwd: string): Promise<boolean>;
    emit(msg: SessionOutboundMessage): void;
  };
  workspaceGitService: WorkspaceGitService;
}

/** Serves `checkout.file_status.subscribe.request` for one session. */
export async function subscribeCheckoutFileStatus(
  { host, workspaceGitService }: CheckoutFileStatusPorts,
  msg: Extract<SessionInboundMessage, { type: "checkout.file_status.subscribe.request" }>,
  ownership: SessionDelivery,
): Promise<void> {
  if (!ownership.isModern(ownership.currentSource))
    throw new Error("FILE_GIT_STATUS_UNAVAILABLE");
  const subscribe = workspaceGitService.subscribeCheckoutFileStatus;
  if (!subscribe) throw new Error("FILE_GIT_STATUS_UNAVAILABLE");
  const allowed = async () => {
    try {
      return await (host.canReadFileGitStatus?.(msg.cwd) ?? Promise.resolve(true));
    } catch {
      return false;
    }
  };
  if (!(await allowed())) throw new Error("DEVELOPER_ACCESS_DENIED");
  let bootstrap: Promise<{ snapshot: FileGitStatusSnapshot; unsubscribe(): void }> | undefined;
  const owner = ownership.begin(
    "fileGitStatus",
    msg.subscriptionId,
    async () => {
      await bootstrap?.then(
        (value) => value.unsubscribe(),
        () => undefined,
      );
    },
    `fileGitStatus:${msg.cwd}`,
  );
  let ready = false;
  let pending: FileGitStatusSnapshot | null = null;
  let delivering = false;
  const emit = (snapshot: FileGitStatusSnapshot) => {
    pending = snapshot;
    if (delivering || owner.signal.aborted) return;
    delivering = true;
    const drain = async () => {
      // Backpressure retains only the latest pending revision during slow authorization.
      while (pending && !owner.signal.aborted) {
        const next = pending;
        pending = null;
        if (!(await allowed())) {
          await owner.emitAndWait({
            type: "checkout.file_status.ended",
            payload: { subscriptionId: owner.responseId, code: "PERMISSION_DENIED" },
          });
          await owner.release();
          return;
        }
        if (!owner.signal.aborted)
          await owner.emitAndWait({
            type: "checkout.file_status.update",
            payload: { ...next, cwd: msg.cwd, subscriptionId: owner.responseId },
          });
      }
    };
    void drain()
      .catch(async () => {
        await owner.release();
      })
      .finally(() => {
        delivering = false;
        if (pending && !owner.signal.aborted) emit(pending);
      });
  };
  try {
    bootstrap = subscribe.call(workspaceGitService, expandTilde(msg.cwd), (snapshot) => {
      if (owner.signal.aborted) return;
      if (ready) emit(snapshot);
      else pending = snapshot;
    });
    const subscription = await bootstrap;
    if (owner.signal.aborted) {
      await owner.release();
      return;
    }
    if (!(await allowed())) throw new Error("DEVELOPER_ACCESS_DENIED");
    host.emit({
      type: "checkout.file_status.subscribe.response",
      payload: {
        ...subscription.snapshot,
        cwd: msg.cwd,
        subscriptionId: owner.responseId,
        requestId: msg.requestId,
      },
    });
    ready = true;
    if (pending) emit(pending);
  } catch (error) {
    await owner.release();
    throw error;
  }
}
