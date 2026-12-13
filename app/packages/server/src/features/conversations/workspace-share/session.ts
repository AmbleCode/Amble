// Owner RPCs. The session's permission map admits only `daemon.manage`; this also refuses
// connections that act for an agent, a plugin or another computer.
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { CODES, workspaceShareCode } from "./error.js";
import type { WorkspaceShareService } from "./service.js";

export type WorkspaceShareRequest = Extract<
  SessionInboundMessage,
  { type: `workspace.share.${string}` }
>;

export function createWorkspaceShareSessionHandler(input: {
  service: WorkspaceShareService | undefined;
  /** True only for the Owner's own client connection. */
  isOwner: () => boolean;
  emit: (message: SessionOutboundMessage) => void;
}) {
  const { emit } = input;

  function owned(): WorkspaceShareService {
    if (!input.service) throw new Error(CODES.UNAVAILABLE);
    return input.service;
  }

  async function guarded<T>(
    task: (service: WorkspaceShareService) => Promise<T>,
  ): Promise<{ value: T | null; error: string | null }> {
    try {
      if (!input.isOwner()) return { value: null, error: CODES.DENIED };
      return { value: await task(owned()), error: null };
    } catch (error) {
      return { value: null, error: workspaceShareCode(error) };
    }
  }

  async function inspect(
    message: Extract<WorkspaceShareRequest, { type: "workspace.share.inspect.request" }>,
  ): Promise<void> {
    const { requestId, agentId } = message;
    const { value, error } = await guarded((s) => s.inspect(agentId));
    const blank = {
      workspaceLabel: "",
      title: "",
      eligible: false,
      code: null,
      mode: null,
      reachable: { lan: false, relay: false },
    };
    emit({
      type: "workspace.share.inspect.response",
      payload: { requestId, agentId, ...(value ?? blank), error },
    });
  }

  return async function handle(message: WorkspaceShareRequest): Promise<void> {
    const { requestId } = message;
    switch (message.type) {
      case "workspace.share.inspect.request":
        await inspect(message);
        return;
      case "workspace.share.create.request": {
        const { value, error } = await guarded((s) =>
          s.create(message.agentId, message.acceptedRisk, {
            mode: message.mode,
            durationMs: message.durationMs,
          }),
        );
        emit({
          type: "workspace.share.create.response",
          payload: {
            requestId,
            invitation: value?.invitation ?? null,
            share: value?.share ?? null,
            error,
          },
        });
        return;
      }
      case "workspace.share.list_shares.request": {
        const { value, error } = await guarded((s) => s.list());
        emit({
          type: "workspace.share.list_shares.response",
          payload: { requestId, shares: value ?? [], error },
        });
        return;
      }
      case "workspace.share.revoke.request": {
        const { value, error } = await guarded((s) => s.revoke(message.shareId));
        emit({
          type: "workspace.share.revoke.response",
          payload: { requestId, share: value, error },
        });
        return;
      }
      case "workspace.share.renew.request": {
        const { value, error } = await guarded((s) => s.renew(message.shareId));
        emit({
          type: "workspace.share.renew.response",
          payload: { requestId, share: value, error },
        });
        return;
      }
    }
  };
}
