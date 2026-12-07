import { z } from "zod";
import {
  NativePreviewStateSchema,
  type NativePreviewState,
} from "@getpaseo/protocol/native-preview-control";
import type { AgentWorkflowAccess } from "../../agent-session/agent-workflow-discovery/index.js";
import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";

export interface NativeBuildStatusToolPort {
  resolveAccess(agentId: string): Promise<AgentWorkflowAccess | null>;
  read(input: {
    workspaceId: string;
    projectId: string;
    signal?: AbortSignal;
    authorize(): Promise<boolean>;
  }): Promise<NativePreviewState[]>;
}

interface ToolScope {
  callerAgentId?: string;
  agentSchemas: boolean;
  voiceOnly?: boolean;
}

type Register = (
  name: string,
  config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
  handler: PaseoToolDefinition["handler"],
) => void;

export function registerNativeBuildStatusTool(
  scope: ToolScope,
  port: NativeBuildStatusToolPort | undefined,
  register: Register,
): void {
  if ((!scope.callerAgentId && !scope.agentSchemas) || scope.voiceOnly || !port) return;
  const inputSchema = z.strictObject({
    includeRuntimeConsole: z.boolean().optional(),
    includeBuildTimeline: z.boolean().optional(),
  });
  register(
    "read_native_build_status",
    {
      title: "Native build status",
      description:
        "Read existing native preview build stages and safe compiler issues in your current authorized workspace. Opt in to safe app runtime console summaries or the host-observed build timeline with includeRuntimeConsole/includeBuildTimeline. Returns project-relative source locations when admitted. This starts no build, opens no preview and keeps no app alive. Use existing native preview controls to start or retry, and authorized file tools to inspect source.",
      inputSchema,
    },
    async (input, context) => {
      try {
        const options = inputSchema.parse(input);
        const agentId = scope.callerAgentId;
        if (!agentId || context.signal?.aborted) throw new Error("NATIVE_TARGET_DENIED");
        const access = await port.resolveAccess(agentId);
        if (!access || access.agentId !== agentId || !access.current)
          throw new Error("NATIVE_TARGET_DENIED");
        const current = () => !context.signal?.aborted && access.current?.() === true;
        const authorize = async () =>
          current() && (await access.authorize("native-preview")) && current();
        if (!(await authorize())) throw new Error("NATIVE_TARGET_DENIED");
        const states = z
          .array(NativePreviewStateSchema)
          .max(8)
          .parse(
            await port.read({
              workspaceId: access.workspaceId,
              projectId: access.projectId,
              signal: context.signal,
              authorize,
            }),
          );
        if (
          states.some(
            (state) =>
              state.workspaceId !== access.workspaceId || state.projectId !== access.projectId,
          ) ||
          !(await authorize())
        )
          throw new Error("NATIVE_TARGET_DENIED");
        const projected = states.map((state) => {
          const { runtimeConsole, buildTimeline, ...legacy } = state;
          return Object.assign(
            legacy,
            options.includeRuntimeConsole === true && runtimeConsole ? { runtimeConsole } : {},
            options.includeBuildTimeline === true && buildTimeline ? { buildTimeline } : {},
          );
        });
        const structuredContent = { workspaceId: access.workspaceId, states: projected };
        const result = {
          content: [{ type: "text", text: JSON.stringify(structuredContent) }],
          structuredContent,
        };
        context.retainOutputGuard?.(result, () => {
          if (!current()) throw new Error("NATIVE_TARGET_DENIED");
        });
        return result;
      } catch (error) {
        const code =
          error instanceof Error && error.message === "NATIVE_TARGET_DENIED"
            ? "NATIVE_TARGET_DENIED"
            : "NATIVE_PREVIEW_UNAVAILABLE";
        return {
          content: [{ type: "text", text: code }],
          structuredContent: { code },
          isError: true,
        };
      }
    },
  );
}
