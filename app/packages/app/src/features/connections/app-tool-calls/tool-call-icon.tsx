import type { ComponentType } from "react";
import type { AgentMessage } from "@getpaseo/protocol/agent-message";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { ServiceBrandMark } from "@/components/icons/service-brand-marks";
import { connectorToolCallLabel } from "./tool-call-label";

type ToolCallIconComponent = ComponentType<{ size?: number; color?: string }>;

/** One stable component per app, so a row's icon identity does not change on every render. */
const ICONS = new Map<string, ToolCallIconComponent>();
const MAX_ICONS = 500;

/**
 * The app's existing brand mark for a connected app's tool call, or the mark's neutral tile when
 * Amble has no mark for that app. Null for any other tool.
 */
export function connectorToolCallIcon(
  toolName: string,
  detail?: ToolCallDetail,
  agentMessage?: AgentMessage,
): ToolCallIconComponent | null {
  const label = connectorToolCallLabel({ toolName, detail, agentMessage });
  if (!label) return null;
  const id = label.connectorId;
  const cached = ICONS.get(id);
  if (cached) return cached;
  if (ICONS.size >= MAX_ICONS) ICONS.clear();
  function ConnectorToolIcon({ size, color }: { size?: number; color?: string }) {
    return <ServiceBrandMark providerId={id} size={size} color={color} />;
  }
  ICONS.set(id, ConnectorToolIcon);
  return ConnectorToolIcon;
}
