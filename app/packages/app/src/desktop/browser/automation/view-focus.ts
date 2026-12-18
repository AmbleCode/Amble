import type {
  BrowserAutomationExecuteRequest,
  BrowserAutomationExecuteResponse,
} from "@getpaseo/protocol/browser-automation/rpc-schemas";
import type {
  FocusViewArgs,
  ViewFocusTarget,
} from "@getpaseo/protocol/browser-automation/view-focus";
import type { DesktopHostBridge } from "@/desktop/host";
import { focusDesktopView, listDesktopFocusViews } from "@/features/agent-session/view-focus";
import { getBrowserRecord } from "@/desktop/browser/store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";

type Payload = BrowserAutomationExecuteResponse["payload"];
type Execute = NonNullable<NonNullable<DesktopHostBridge["browser"]>["executeAutomationCommand"]>;
interface Options {
  serverId?: string;
  getHost(): DesktopHostBridge | null;
  active(): boolean;
  findTab(input: {
    serverId: string;
    workspaceId: string;
    browserId: string;
  }): { workspaceKey: string; tabId: string } | null;
}
function failure(
  requestId: string,
  code: "browser_denied" | "browser_tab_not_found" | "browser_unsupported",
  message: string,
): Payload {
  return { requestId, ok: false, error: { code, message, retryable: false } };
}

export function createViewFocusHandler(options: Options) {
  const instanceId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const previews = new Map<string, { browserId: string; workspaceId: string }>();

  async function listTargets(
    request: BrowserAutomationExecuteRequest,
    serverId: string,
    workspaceId: string,
    execute?: Execute,
  ): Promise<Payload> {
    const targets: ViewFocusTarget[] = listDesktopFocusViews(serverId, workspaceId);
    if (execute) {
      const listed = await execute(
        { ...request, command: { command: "list_tabs", args: {} } },
        { serverId, uploadRoot: null },
      );
      if (!listed.ok) return listed;
      if (!options.active())
        return failure(request.requestId, "browser_denied", "The view connection ended.");
      if (listed.result.command !== "list_tabs")
        return failure(
          request.requestId,
          "browser_unsupported",
          "The client could not list preview tabs.",
        );
      for (const [id, preview] of previews)
        if (preview.workspaceId === workspaceId) previews.delete(id);
      for (const tab of listed.result.tabs) {
        if (!options.findTab({ serverId, workspaceId, browserId: tab.browserId })) continue;
        const targetId = `preview:${instanceId}:${tab.browserId}`;
        previews.set(targetId, { browserId: tab.browserId, workspaceId });
        targets.push({
          targetId,
          kind: "preview",
          browserId: tab.browserId,
          title: tab.title.slice(0, 1000),
        });
      }
    }
    return {
      requestId: request.requestId,
      ok: true,
      result: { command: "list_view_targets", targets },
    };
  }

  async function focusPreview(
    request: BrowserAutomationExecuteRequest,
    serverId: string,
    workspaceId: string,
    args: FocusViewArgs,
    browserId: string,
    execute: Execute,
  ): Promise<Payload> {
    const find = () => options.findTab({ serverId, workspaceId, browserId });
    const initialTab = find();
    if (!initialTab || !getBrowserRecord(browserId))
      return failure(request.requestId, "browser_tab_not_found", "The preview tab was closed.");
    const location = globalThis.location?.href;
    const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[initialTab.workspaceKey];
    const stillCurrent = () =>
      options.active() &&
      globalThis.location?.href === location &&
      find()?.tabId === initialTab.tabId &&
      useWorkspaceLayoutStore.getState().layoutByWorkspace[initialTab.workspaceKey] === layout;
    const admitted = await execute(
      { ...request, command: { command: "list_tabs", args: {} } },
      { serverId, uploadRoot: null },
    );
    if (!admitted.ok) return admitted;
    if (
      admitted.result.command !== "list_tabs" ||
      !admitted.result.tabs.some((tab) => tab.browserId === browserId)
    )
      return failure(
        request.requestId,
        "browser_denied",
        "The preview is no longer in this workspace.",
      );
    if (!stillCurrent())
      return failure(
        request.requestId,
        "browser_denied",
        "The view changed while the focus request was pending.",
      );
    if (args.url || args.ref) {
      const result = await execute(
        {
          ...request,
          command: args.url
            ? { command: "navigate", args: { browserId, url: args.url } }
            : {
                command: "evaluate",
                args: {
                  browserId,
                  ref: args.ref,
                  function:
                    "(element) => { element.scrollIntoView({block: 'center', inline: 'center', behavior: 'instant'}); return true; }",
                },
              },
        },
        { serverId, uploadRoot: null },
      );
      if (!result.ok) return result;
      const expected = args.url ? "navigate" : "evaluate";
      if (result.result.command !== expected)
        return failure(
          request.requestId,
          "browser_unsupported",
          "The preview did not confirm the requested operation.",
        );
    }
    if (!stillCurrent())
      return failure(
        request.requestId,
        "browser_denied",
        "The view changed while the focus request was pending.",
      );
    useWorkspaceLayoutStore.getState().focusTab(initialTab.workspaceKey, initialTab.tabId);
    navigateToWorkspace({ serverId, workspaceId, preserveFocusedTab: true });
    return {
      requestId: request.requestId,
      ok: true,
      result: { command: "focus_view", targetId: args.targetId, kind: "preview" },
    };
  }

  return async (request: BrowserAutomationExecuteRequest): Promise<Payload> => {
    const serverId = options.serverId,
      workspaceId = request.workspaceId;
    if (!serverId || !workspaceId || !options.active())
      return failure(
        request.requestId,
        "browser_denied",
        "View focus requires an active workspace connection.",
      );
    const execute = options.getHost()?.browser?.executeAutomationCommand;
    if (request.command.command === "list_view_targets")
      return listTargets(request, serverId, workspaceId, execute);
    if (request.command.command !== "focus_view")
      return failure(request.requestId, "browser_unsupported", "Unsupported view operation.");
    const args = request.command.args;
    if (args.targetId.startsWith("desktop:")) {
      const result = await focusDesktopView(serverId, workspaceId, args);
      if (!result || !options.active())
        return failure(
          request.requestId,
          "browser_tab_not_found",
          "The desktop view is hidden, disconnected, or no longer available. List views again.",
        );
      return {
        requestId: request.requestId,
        ok: true,
        result: { command: "focus_view", targetId: args.targetId, kind: "desktop", ...result },
      };
    }
    const preview = previews.get(args.targetId);
    if (!preview || preview.workspaceId !== workspaceId || !execute || args.region)
      return failure(
        request.requestId,
        "browser_tab_not_found",
        "The preview target is unavailable or does not support this operation. List views again.",
      );
    return focusPreview(request, serverId, workspaceId, args, preview.browserId, execute);
  };
}
