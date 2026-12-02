import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { PreviewNavigationPathSchema } from "@getpaseo/protocol/preview-navigation";
import { localWebUrlForHost, resolveLocalWebService } from "./local-url";

export interface LocalWebPreviewPorts {
  listWorkspaceScripts(workspaceId: string): Promise<{
    workspaceId: string;
    scripts?: WorkspaceScriptPayload[];
    error?: string | null;
  }>;
  open(input: {
    workspaceKey: string;
    url: string;
    isCompact: boolean;
    serviceScriptName?: string | null;
    remoteTarget?: {
      serverId: string;
      workspaceId: string;
      scriptName: string;
      initialPath?: string;
    };
  }): void | Promise<void>;
}

/** Resolve existing services and delegate their viewer lifecycle without changing project scripts. */
export async function openLocalWebPreview(
  input: {
    url: URL;
    serverId: string;
    workspaceId: string;
    workspaceKey: string;
    isCompact: boolean;
    isLocalHost: boolean;
    isActive(): boolean;
  },
  ports: LocalWebPreviewPorts,
): Promise<void> {
  const { url } = input;
  const initialPath = `${url.pathname}${url.search}${url.hash}`;
  if (url.username || url.password || !PreviewNavigationPathSchema.safeParse(initialPath).success)
    throw new Error("PREVIEW_URL_UNAVAILABLE");
  if (!input.isActive()) return;
  if (input.isLocalHost) {
    await ports.open({
      workspaceKey: input.workspaceKey,
      url: localWebUrlForHost(url),
      isCompact: input.isCompact,
      serviceScriptName: null,
    });
    return;
  }
  const result = await ports.listWorkspaceScripts(input.workspaceId);
  if (!input.isActive()) return;
  if (result.error || result.workspaceId !== input.workspaceId || !result.scripts)
    throw new Error("PREVIEW_ACCESS_DENIED");
  const script = resolveLocalWebService(url, result.scripts);
  if (!script) throw new Error("PREVIEW_NO_SERVICE");
  // The private service transport speaks HTTP to the pinned app port.
  if (url.protocol !== "http:") throw new Error("PREVIEW_URL_UNAVAILABLE");
  if (script.lifecycle !== "running" && script.backendMode !== "per-client")
    throw new Error("PREVIEW_APP_STOPPED");
  await ports.open({
    workspaceKey: input.workspaceKey,
    url: "about:blank",
    isCompact: input.isCompact,
    serviceScriptName: script.scriptName,
    remoteTarget: {
      serverId: input.serverId,
      workspaceId: input.workspaceId,
      scriptName: script.scriptName,
      ...(initialPath !== "/" ? { initialPath } : {}),
    },
  });
}
