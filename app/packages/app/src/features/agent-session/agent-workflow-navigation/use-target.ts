import { useEffect, useRef } from "react";
import type { AgentWorkflowRegistration, AgentFileDownloadRegistration } from "./registry";
import { registerAgentWorkflowTarget, registerAgentFileDownloadTarget } from "./targets";

export interface AgentWorkflowTargetInput extends Omit<AgentWorkflowRegistration, "current"> {
  active: boolean;
  status: "available" | "unavailable";
  reason?: ReturnType<AgentWorkflowRegistration["current"]>["reason"];
}
/** Register an already mounted feature owner. No state is changed during discovery. */
export function useAgentWorkflowTarget(input: AgentWorkflowTargetInput): void {
  const latest = useRef(input);
  latest.current = input;
  useEffect(
    () =>
      registerAgentWorkflowTarget({
        serverId: input.serverId,
        workspaceId: input.workspaceId,
        kind: input.kind,
        title: input.title,
        agentId: input.agentId,
        current: () => ({
          active:
            latest.current.serverId === input.serverId &&
            latest.current.workspaceId === input.workspaceId &&
            latest.current.agentId === input.agentId &&
            latest.current.kind === input.kind &&
            latest.current.title === input.title &&
            latest.current.active,
          status: latest.current.status,
          reason: latest.current.reason,
        }),
        open: () => latest.current.open(),
      }),
    [input.serverId, input.workspaceId, input.agentId, input.kind, input.title],
  );
}
export interface AgentFileDownloadTargetInput extends Omit<
  AgentFileDownloadRegistration,
  "current"
> {
  active: boolean;
  status: "available" | "unavailable";
  reason?: ReturnType<AgentFileDownloadRegistration["current"]>["reason"];
}
export function useAgentFileDownloadTarget(input: AgentFileDownloadTargetInput): void {
  const latest = useRef(input);
  latest.current = input;
  useEffect(
    () =>
      registerAgentFileDownloadTarget({
        serverId: input.serverId,
        workspaceId: input.workspaceId,
        agentId: input.agentId,
        title: input.title,
        current: () => ({
          active:
            latest.current.serverId === input.serverId &&
            latest.current.workspaceId === input.workspaceId &&
            latest.current.agentId === input.agentId &&
            latest.current.title === input.title &&
            latest.current.active,
          status: latest.current.status,
          reason: latest.current.reason,
        }),
        requestDownload: (request) => latest.current.requestDownload(request),
      }),
    [input.serverId, input.workspaceId, input.agentId, input.title],
  );
}
