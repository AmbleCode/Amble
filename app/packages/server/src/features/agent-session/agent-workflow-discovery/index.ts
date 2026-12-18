import { z } from "zod";
import type { AmbleRegisterTool } from "../../agent-tools/amble-tool-metadata/index.js";
import { OpenWorkflowArgsSchema } from "@getpaseo/protocol/browser-automation/workflows";
import type { RegisterBrowserToolsOptions } from "../../../server/browser-tools/tools.js";
import type { BrowserToolsResponsePayload } from "../../../server/browser-tools/errors.js";
import { AGENT_PREVIEW_DESKTOP_GUIDANCE } from "../../remote-desktop/agent-preview-desktop/index.js";
export type { AgentWorkflowAccess, AgentWorkflowOperation } from "./authority.js";
export { createAgentWorkflowAccess } from "./authority.js";

function getCapabilityUi(payload: BrowserToolsResponsePayload) {
  if (payload.ok) {
    return payload.result.command === "list_workflow_targets"
      ? { status: "available", targets: payload.result.targets }
      : { status: "failed", targets: [] };
  }
  const statuses: Record<string, string> = {
    browser_no_host: "disconnected",
    browser_unsupported: "unsupported",
    browser_disabled: "disabled",
    browser_denied: "denied",
  };
  return {
    status: statuses[payload.error.code] ?? "failed",
    targets: [],
    code: payload.error.code,
    ...(payload.error.code === "browser_denied"
      ? {
          handoff:
            "Open the existing Amble controls directly. The originating agent's current authority could not be established.",
        }
      : {}),
  };
}

export function registerAgentWorkflowDiscoveryTools(
  options: Omit<RegisterBrowserToolsOptions, "broker" | "registerTool"> & {
    broker?: RegisterBrowserToolsOptions["broker"];
    registerTool: AmbleRegisterTool;
  },
): void {
  for (const operation of ["get_capabilities", "open_workflow"] as const) {
    if (operation !== "get_capabilities" && !options.broker) continue;
    options.registerTool(
      operation,
      {
        title:
          operation === "get_capabilities"
            ? "Discover Amble capabilities"
            : "Open an Amble workflow",
        description:
          operation === "get_capabilities"
            ? "Read the tools actually admitted to this Amble session and current exact workflow targets on connected clients for your workspace. UI statuses describe mounted owners, not release readiness or permission to execute. Missing/unsupported/failed UI discovery is explicit. Does not enable tools or start work."
            : "Open one exact target from get_capabilities through its existing Amble UI owner. Publish, Share app, Remote Desktop, native preview, Files, Review result and Undo retain their existing inspection, scope and confirmation owners. Opens presentation only: does not publish, create an invitation, capture, start a preview, save a download or restore files.",
        inputSchema:
          operation === "get_capabilities" ? z.object({}).strict() : OpenWorkflowArgsSchema,
      },
      async (args) => {
        const caller = options.resolveCallerAgent();
        if (!caller?.workspaceId || (options.callerAgentId && options.callerAgentId !== caller.id))
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: "browser_denied: Capability discovery requires a current Amble workspace agent.",
              },
            ],
          };
        const payload: BrowserToolsResponsePayload = options.broker
          ? await options.broker.execute({
              agentId: caller.id,
              workspaceId: caller.workspaceId,
              command:
                operation === "get_capabilities"
                  ? { command: "list_workflow_targets", args: {} }
                  : { command: "open_workflow", args: OpenWorkflowArgsSchema.parse(args) },
            })
          : {
              requestId: "workflow-disabled",
              ok: false,
              error: {
                code: "browser_disabled",
                message: "Amble UI tools are disabled for this session.",
                retryable: false,
              },
            };
        const current = options.resolveCallerAgent();
        if (current?.id !== caller.id || current?.workspaceId !== caller.workspaceId)
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: "browser_denied: The current Amble workspace changed during discovery.",
              },
            ],
          };
        if (operation !== "get_capabilities")
          return {
            content: [{ type: "text", text: JSON.stringify(payload) }],
            structuredContent: payload,
            ...(!payload.ok ? { isError: true } : {}),
          };
        const names = await options.getSessionToolNames?.();
        const snapshot = {
          workspaceId: caller.workspaceId,
          downloads: {
            status: "unsupported",
            code: "workflow_download_authority_unavailable",
            handoff:
              "Use the existing Download UI. Original agent authority cannot yet be retained through file token issuance and delivery.",
          },
          tools: {
            status: names ? "available" : "unavailable",
            names: names ? [...new Set(names)].sort() : [],
          },
          ui: getCapabilityUi(payload),
        };
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ ...snapshot, guidance: AGENT_PREVIEW_DESKTOP_GUIDANCE }),
            },
          ],
          structuredContent: { ...snapshot, guidance: AGENT_PREVIEW_DESKTOP_GUIDANCE },
        };
      },
    );
  }
}
