import type {
  BrowserAutomationExecuteRequest,
  BrowserAutomationExecuteResponse,
} from "@getpaseo/protocol/browser-automation/rpc-schemas";
import type { WorkflowNavigationRegistry } from "./registry";

type Payload = BrowserAutomationExecuteResponse["payload"];
export function createWorkflowNavigationHandler(options: {
  serverId: string;
  registry: WorkflowNavigationRegistry;
  current(): boolean;
}) {
  const disclosed = new Map<string, Set<string>>();
  const failure = (
    requestId: string,
    code: "browser_denied" | "browser_tab_not_found" | "browser_unsupported",
  ): Payload => ({
    requestId,
    ok: false,
    error: {
      code,
      retryable: false,
      message:
        "The Amble workflow is unavailable. Discover current capabilities before opening it.",
    },
  });
  return async (request: BrowserAutomationExecuteRequest): Promise<Payload> => {
    if (!request.agentId || !request.workspaceId || !options.current())
      return failure(request.requestId, "browser_denied");
    const scope = {
      serverId: options.serverId,
      workspaceId: request.workspaceId,
      agentId: request.agentId,
    };
    const key = JSON.stringify([request.agentId, request.workspaceId]);
    if (request.command.command === "list_workflow_targets") {
      const targets = options.registry.list(scope).map((target) => {
        if (target.kind !== "file-download") return target;
        return Object.assign({}, target, {
          status: "unavailable" as const,
          reason: "workflow_download_original_authority_unavailable" as const,
        });
      });
      disclosed.delete(key);
      if (disclosed.size >= 100) disclosed.delete(disclosed.keys().next().value!);
      disclosed.set(key, new Set(targets.map((target) => target.targetId)));
      return {
        requestId: request.requestId,
        ok: true,
        result: { command: "list_workflow_targets", targets },
      };
    }
    if (
      request.command.command !== "open_workflow" &&
      request.command.command !== "request_file_download"
    )
      return failure(request.requestId, "browser_unsupported");
    const { targetId } = request.command.args;
    if (!disclosed.get(key)?.has(targetId))
      return failure(request.requestId, "browser_tab_not_found");
    try {
      if (request.command.command === "request_file_download") {
        return failure(request.requestId, "browser_unsupported");
      }
      const kind = await options.registry.open(scope, targetId, options.current);
      return kind
        ? {
            requestId: request.requestId,
            ok: true,
            result: { command: "open_workflow", targetId, kind },
          }
        : failure(request.requestId, "browser_tab_not_found");
    } catch {
      // Never expose owner exceptions, source paths or secrets, and never retry navigation.
      return failure(request.requestId, "browser_denied");
    }
  };
}
