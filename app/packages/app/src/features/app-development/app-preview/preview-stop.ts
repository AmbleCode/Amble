import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";

/**
 * The subset of the daemon client the preview stop uses. `stopWorkspaceScript`
 * is the supervised workspace-script stop lifecycle: the host awaits terminal
 * termination before answering and returns the stopped script snapshot, so a
 * resolved response confirms the service actually stopped. The raw
 * `killTerminal` RPC is not usable here because it resolves as soon as the kill
 * request lands, not when the process is gone.
 */
export interface PreviewStopClient {
  stopWorkspaceScript(
    workspaceId: string,
    scriptName: string,
  ): Promise<{ error?: string | null; script?: WorkspaceScriptPayload | null }>;
}

export const PREVIEW_STOP_FAILED =
  "PREVIEW_STOP_FAILED: The app service could not be stopped. Check the host and retry.";

/**
 * The running app-service scripts this workspace owns. A service without a
 * live terminal can still be stopped by name, so this does not require one.
 */
export function runningPreviewServices(
  scripts: readonly WorkspaceScriptPayload[],
): WorkspaceScriptPayload[] {
  return scripts.filter((script) => script.type === "service" && script.lifecycle === "running");
}

/**
 * Stops a workspace's running app services through the supervised
 * `workspace.script.stop` lifecycle. Only services in the supplied script list
 * are touched, so other workspaces, hosts and non-service commands are never
 * affected. Every running service is attempted before failing, and the number
 * of confirmed-stopped services is returned. A response that reports an error
 * or a non-stopped snapshot is a failure even though the call resolved.
 */
export async function stopPreviewServices(input: {
  client: PreviewStopClient;
  workspaceId: string;
  scripts: readonly WorkspaceScriptPayload[];
}): Promise<number> {
  const running = runningPreviewServices(input.scripts);
  const failed: string[] = [];
  for (const script of running) {
    try {
      const result = await input.client.stopWorkspaceScript(input.workspaceId, script.scriptName);
      if (result.error || result.script?.lifecycle !== "stopped") {
        failed.push(script.scriptName);
      }
    } catch {
      failed.push(script.scriptName);
    }
  }
  if (failed.length) throw new Error(PREVIEW_STOP_FAILED);
  return running.length;
}
