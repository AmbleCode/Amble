import { z } from "zod";
import {
  APP_BUILD_LABEL,
  AppBuildProgressSchema,
  readAppBuildRecord,
  type AppBuildRecord,
} from "@getpaseo/protocol/app-build";
import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";

function result(record: AppBuildRecord | null | undefined) {
  const structuredContent = { record: record ?? null };
  return {
    content: [{ type: "text", text: JSON.stringify(structuredContent) }],
    structuredContent,
  };
}

interface AppBuildToolDependencies {
  registerTool: (
    name: string,
    config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
    handler: PaseoToolDefinition["handler"],
  ) => void;
  resolveCaller: () => { id: string; workspaceId?: string; labels: Record<string, string> } | null;
  updateLabels: (
    agentId: string,
    update: (labels: Readonly<Record<string, string>>) => Record<string, string>,
  ) => Promise<void>;
}

/** Compose the same agent/voice gate without adding feature branches to the catalog owner. */
export function registerAppBuildToolsInScope(
  scope: { agentSchemas: boolean; voiceOnly?: boolean },
  deps: AppBuildToolDependencies,
): void {
  if (scope.agentSchemas && !scope.voiceOnly) registerAppBuildTools(deps);
}

/** Self-scoped bookkeeping over existing agent storage. Never starts or approves an operation. */
export function registerAppBuildTools(deps: AppBuildToolDependencies): void {
  const inputSchema = z.strictObject({
    expectedRevision: z.number().int().nonnegative().optional(),
    state: AppBuildProgressSchema.optional(),
  });
  deps.registerTool(
    "app_build_status",
    {
      title: "App build progress",
      description:
        "Read or save this agent's app build plan and progress. With no arguments, read the current record. To save, provide state and expectedRevision (0 for the first save). Preserve all requested requirements. Verified evidence is your report of checks actually performed, not host certification. Never include credentials, source, raw logs or private paths. In step-by-step builds, set phase review with a unique checkpoint id and nextStep, then end the turn and await the person's response. This tool grants no permissions and starts no work.",
      inputSchema,
    },
    async (input) => {
      const caller = deps.resolveCaller();
      if (!caller?.workspaceId) throw new Error("APP_BUILD_WORKSPACE_REQUIRED");
      const parsed = inputSchema.parse(input);
      const nextState = parsed.state;
      if (!nextState) return result(readAppBuildRecord(caller.labels));
      let record: AppBuildRecord | undefined;
      await deps.updateLabels(caller.id, (labels) => {
        const current = readAppBuildRecord(labels);
        if (parsed.expectedRevision !== (current?.revision ?? 0))
          throw new Error("APP_BUILD_REVISION_CONFLICT: Read the current record before saving.");
        record = { version: 1, revision: (current?.revision ?? 0) + 1, state: nextState };
        const value = JSON.stringify(record);
        if (value.length > 32_768) throw new Error("APP_BUILD_RECORD_TOO_LARGE");
        return { [APP_BUILD_LABEL]: value };
      });
      return result(record);
    },
  );
}
