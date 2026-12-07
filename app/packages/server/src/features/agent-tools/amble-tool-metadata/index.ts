import {
  BUILTIN_TOOL_METADATA,
  type PaseoToolMetadata,
} from "../../../server/agent/tools/tool-metadata.js";
import type {
  PaseoToolConfig,
  PaseoToolExecutionContext,
  PaseoToolResult,
} from "../../../server/agent/tools/types.js";

/**
 * Metadata for Amble's own agent tools, which are not in Amble's built-in table.
 *
 * Amble added tool groups and per-tool permissions in its 20261202 snapshot. Amble's tools keep
 * the behavior they had before that: offered in both catalogs, outside Amble's group switches
 * (the `amble` group is not a built-in group), and still off when agent tools are turned off.
 * Folding them into Amble's groups is the "One Enable-tools switch" follow-up, not this module.
 * A restricted caller needs workspace write authority, the same bar Amble sets for plugin tools.
 */
export const AMBLE_TOOL_METADATA: PaseoToolMetadata = {
  group: "amble",
  scope: "both",
  permission: "workspace.write",
};

export function resolveToolMetadata(name: string): PaseoToolMetadata {
  return Object.hasOwn(BUILTIN_TOOL_METADATA, name)
    ? BUILTIN_TOOL_METADATA[name as keyof typeof BUILTIN_TOOL_METADATA]
    : AMBLE_TOOL_METADATA;
}

/**
 * The catalog's registration callback as Amble's tools see it: any name, metadata resolved by
 * {@link resolveToolMetadata}. Amble's own option types name only its built-in tools.
 */
export type AmbleRegisterTool = (
  name: string,
  config: PaseoToolConfig,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Tool inputs are validated by the catalog before execution.
  handler: (input: any, context: PaseoToolExecutionContext) => Promise<PaseoToolResult>,
) => void;
