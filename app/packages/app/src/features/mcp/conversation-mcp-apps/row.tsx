import type { ReactNode } from "react";
import type { AgentToolCallData } from "@/types/stream";
import { ConversationMcpApp } from "./view";
import { hasNativeCodexMcpOrigin } from "./resolve";
/** Retained text/tool controls are composed unchanged; UI opening is a separate explicit action. */
export function ConversationMcpToolRow({
  children,
  readOnly,
  active = true,
  ...props
}: {
  children: ReactNode;
  readOnly?: boolean;
  active?: boolean;
  serverId: string;
  agentId: string;
  workspaceId?: string | null;
  workspaceRoot?: string | null;
  data: AgentToolCallData;
}) {
  const { data } = props;
  const canOffer =
    !readOnly && active && data.status === "completed" && hasNativeCodexMcpOrigin(data);
  return (
    <>
      {children}
      {canOffer ? <ConversationMcpApp {...props} /> : null}
    </>
  );
}
