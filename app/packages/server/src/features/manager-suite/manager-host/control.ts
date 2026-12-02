import type { ManagerInput, ManagerResult, ManagerSupport } from "@getpaseo/protocol/manager";
import { captureManagerAuthority, type ManagerAuthorityPorts } from "./authority.js";
import { managerRequest, type ManagerRequestService } from "./request.js";
import { ManagerError } from "../manager/index.js";
import type { PromptTaskMode } from "@getpaseo/protocol/task-mode";

export interface ManagerRequestContext {
  principalId?: string;
  localOwner: boolean;
  signal?: AbortSignal;
  assertCurrent(): void;
}
export interface ManagerHostControl {
  request(
    input: ManagerInput,
    requestId: string,
    context: ManagerRequestContext,
  ): Promise<ManagerResult>;
  support(): ManagerSupport;
  prepareTurn?(
    agentId: string,
    messageId: string,
    managerMode: boolean,
    context: ManagerRequestContext,
  ): Promise<{ assertCurrent(): void }>;
}

/** All human prompt entrances use semantic intent and current host role. */
export async function prepareManagerPrompt(
  host: ManagerHostControl | undefined,
  input: { agentId: string; messageId: string; taskMode?: PromptTaskMode; hasManagerRole: boolean },
  context: ManagerRequestContext,
): Promise<{ assertCurrent(): void } | undefined> {
  const managerMode =
    input.taskMode === "manager" || (input.taskMode === undefined && input.hasManagerRole);
  if (!managerMode && !input.hasManagerRole) return undefined;
  const admission = await host?.prepareTurn?.(input.agentId, input.messageId, managerMode, context);
  if (!admission) throw new ManagerError("MANAGER_UNAVAILABLE");
  admission.assertCurrent();
  return admission;
}

export function createManagerHostControl(ports: {
  service: ManagerRequestService;
  authority: ManagerAuthorityPorts;
  support(): ManagerSupport;
  prepareTurn?: ManagerHostControl["prepareTurn"];
}): ManagerHostControl {
  return {
    support: ports.support,
    prepareTurn:
      ports.prepareTurn &&
      (async (agentId, messageId, managerMode, context) => {
        if (managerMode && !ports.support().coordinatorSupported)
          throw new ManagerError("MANAGER_UNAVAILABLE");
        return ports.prepareTurn!(agentId, messageId, managerMode, context);
      }),
    request: async (input, requestId, context) => {
      try {
        const authority = captureManagerAuthority(ports.authority, {
          requestId,
          origin: "user",
          principalId: context.principalId,
          localOwner: context.localOwner,
          assertRequestCurrent: context.assertCurrent,
          signal: context.signal,
        });
        return await managerRequest(ports.service, input, authority);
      } catch {
        return {
          ok: false,
          code: "MANAGER_ACCESS_DENIED",
          message: "Manager access is unavailable.",
          uncertain: false,
        };
      }
    },
  };
}
