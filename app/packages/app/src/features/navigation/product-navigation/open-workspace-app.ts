import type { PreviewClient, startProjectPreview } from "@/features/app-development/app-preview";

interface Workspace {
  serverId: string;
  workspaceId: string;
}
type Target = Workspace & { scriptName: string };
export interface WorkspaceAppPorts {
  resume(workspace: Workspace & { scriptName?: string }): Promise<boolean>;
  start(input: Parameters<typeof startProjectPreview>[0]): Promise<{ scriptName: string } | null>;
  open(target: Target): Promise<void>;
  configure(workspace: Workspace): void;
}

export async function openWorkspaceApp(
  input: Workspace & {
    client: PreviewClient;
    scriptName?: string;
    /** Explicit device preference: resume only this service, never another retained viewer. */
    resumeScriptName?: string;
    isActive(): boolean;
    onPreviewTerminalAvailable?(terminalId: string): void;
  },
  ports: WorkspaceAppPorts,
): Promise<void> {
  const { serverId, workspaceId, scriptName, client, isActive } = input;
  if (!isActive()) return;
  if (
    await ports.resume({
      serverId,
      workspaceId,
      ...(input.resumeScriptName ? { scriptName: input.resumeScriptName } : {}),
    })
  )
    return;
  if (!isActive()) return;
  if (!scriptName) {
    ports.configure({ serverId, workspaceId });
    return;
  }
  const preview = await ports.start({
    client,
    workspaceId,
    scriptName,
    isActive,
    onStatus: ignoreStatus,
    onPreviewTerminalAvailable: (terminalId) => {
      if (isActive()) input.onPreviewTerminalAvailable?.(terminalId);
    },
  });
  if (!preview || !isActive()) return;
  // Native presentation already in flight cannot be cancelled; never close a later sibling.
  await ports.open({ serverId, workspaceId, scriptName: preview.scriptName });
}
function ignoreStatus() {}
