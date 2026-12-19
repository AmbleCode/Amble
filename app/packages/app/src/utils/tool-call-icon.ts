// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ComponentType } from "react";
import {
  Bot,
  Brain,
  Eye,
  MicVocal,
  Pencil,
  Search,
  Sparkles,
  SquareTerminal,
  Wrench,
} from "lucide-react-native";
import type { ToolCallDetail, McpToolIdentity } from "@getpaseo/protocol/agent-types";
import { AmbleLogo } from "@/features/navigation/branding/logo";
import { resolveToolCallIconName, type ToolCallIcon } from "./tool-call-icon-name";
import { connectorToolCallIcon } from "@/features/connections/app-tool-calls";

export type ToolCallIconComponent = ComponentType<{ size?: number; color?: string }>;

const ICON_COMPONENTS: Record<ToolCallIcon, ToolCallIconComponent> = {
  wrench: Wrench,
  square_terminal: SquareTerminal,
  eye: Eye,
  pencil: Pencil,
  search: Search,
  bot: Bot,
  sparkles: Sparkles,
  brain: Brain,
  mic_vocal: MicVocal,
  paseo: AmbleLogo,
};

export function componentForToolCallIcon(name: ToolCallIcon): ToolCallIconComponent {
  return ICON_COMPONENTS[name];
}

export function resolveToolCallIcon(
  toolName: string,
  detail?: ToolCallDetail,
  mcp?: McpToolIdentity,
): ToolCallIconComponent {
  return (
    connectorToolCallIcon(toolName, detail) ??
    componentForToolCallIcon(resolveToolCallIconName(toolName, detail, mcp))
  );
}
