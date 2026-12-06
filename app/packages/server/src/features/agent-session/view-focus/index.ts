import { FocusViewArgsSchema } from "@getpaseo/protocol/browser-automation/view-focus";
import type { AmbleRegisterTool } from "../../agent-tools/amble-tool-metadata/index.js";
import type { RegisterBrowserToolsOptions } from "../../../server/browser-tools/tools.js";

/** Reuses the existing authenticated, opt-in UI transport and tool policy. */
export function registerViewFocusTools(
  options: Omit<RegisterBrowserToolsOptions, "registerTool"> & { registerTool: AmbleRegisterTool },
): void {
  for (const operation of ["list_view_targets", "focus_view"] as const) {
    options.registerTool(
      operation,
      {
        title: operation === "focus_view" ? "Focus a view" : "List views to focus",
        description:
          operation === "focus_view"
            ? "Move the person's Amble view to an exact target from list_view_targets. For a browser preview, optionally navigate to an http(s) url OR scroll to a ref from a fresh browser_snapshot of its browserId. For desktop, pass a normalized region {x,y,width,height} of the captured screen to zoom/pan the existing viewer. Does not click, type, start capture, or open an app. Omit url/ref/region to reveal a preview. Desktop regions require an already visible live viewer."
            : "List existing browser previews in your workspace and visible live desktop viewers on connected Amble clients. Use an exact targetId with focus_view; browserId can be used with browser_snapshot to identify an element. Does not open viewers or start apps.",
        inputSchema: operation === "focus_view" ? FocusViewArgsSchema : {},
      },
      async (args) => {
        const caller = options.resolveCallerAgent();
        if (
          !caller?.workspaceId ||
          (options.callerAgentId && caller.id !== options.callerAgentId)
        ) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: "browser_denied: View focus requires a current Amble workspace agent.",
              },
            ],
          };
        }
        const payload = await options.broker.execute({
          agentId: caller.id,
          cwd: caller.cwd,
          workspaceId: caller.workspaceId,
          command:
            operation === "focus_view"
              ? { command: operation, args: FocusViewArgsSchema.parse(args) }
              : { command: operation, args: {} },
        });
        return {
          content: [{ type: "text", text: JSON.stringify(payload) }],
          structuredContent: payload,
          ...(!payload.ok ? { isError: true } : {}),
        };
      },
    );
  }
}
