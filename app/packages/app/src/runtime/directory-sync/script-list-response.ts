import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";

type ScriptListReply = Awaited<ReturnType<DaemonClient["listWorkspaceScripts"]>>;

/** A denied, missing, or wrong-workspace reply must not replace the current replica. */
export function scriptsFromListReply(reply: ScriptListReply, workspaceId: string) {
  if (reply.workspaceId !== workspaceId || reply.error || !reply.scripts) {
    throw new Error(reply.error ?? "Script list unavailable for this workspace");
  }
  return reply.scripts;
}
