import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { isDesktopTarget, targetScript, type PreviewSet } from "../targets/model";

function serviceStatus(script: WorkspaceScriptPayload): LocalAppChoice["status"] {
  if (script.health === "healthy") return "ready";
  return script.health === "unhealthy" ? "not-ready" : "checking";
}

/** What a local app row can truthfully do. Opening never happens on entry. */
export type LocalAppAction =
  /** Reuses or opens the app's Studio view; a running service is not restarted. */
  | "open"
  /** Starts a stopped service or desktop command, only after the person asks. */
  | "start"
  /** Nothing to do from here: a running desktop command or an unavailable target. */
  | "none";

export interface LocalAppChoice {
  /** Stable row key and the Studio `previewTargetId` the preview owner assigns. */
  key: string;
  setId: string;
  targetId: string;
  name: string;
  /** Shown when more than one preview set lists apps, so equal names stay distinct. */
  setName: string | null;
  runtime: "browser" | "desktop";
  status: "unavailable" | "stopped" | "running" | "ready" | "checking" | "not-ready" | "private";
  action: LocalAppAction;
  /** A Studio tab for this exact target is already open in the workspace. */
  open: boolean;
}

/**
 * Every configured app target in this workspace's preview sets, with its actual state.
 * Nothing is chosen for the person: a generated or saved set is a list of candidates,
 * not an app selection, and opening or starting always waits for an explicit action.
 * `openTargetIds` are the Studio tabs' `previewTargetId` values (`setId:targetId`).
 */
export function listLocalAppChoices(input: {
  sets: readonly PreviewSet[];
  scripts: readonly WorkspaceScriptPayload[];
  openTargetIds: ReadonlySet<string>;
  canLaunchDesktop: boolean;
}): LocalAppChoice[] {
  const showSetName = input.sets.length > 1;
  return input.sets.flatMap((set) =>
    set.targets.map((target): LocalAppChoice => {
      const key = `${set.id}:${target.id}`;
      const runtime = isDesktopTarget(target) ? "desktop" : "browser";
      const script = targetScript(target, input.scripts);
      const open = input.openTargetIds.has(key);
      const base = {
        key,
        setId: set.id,
        targetId: target.id,
        name: target.name,
        setName: showSetName ? set.name : null,
        runtime,
        open,
      } as const;
      if (!script || (runtime === "desktop" && !input.canLaunchDesktop))
        return { ...base, status: "unavailable", action: "none" };
      if (runtime === "desktop") {
        // The command runner returns for a running command and offers no focus
        // operation, so a running desktop app has no action here.
        return script.lifecycle === "running"
          ? { ...base, status: "running", action: "none" }
          : { ...base, status: "stopped", action: "start" };
      }
      // A per-client app is served by its authenticated private guest; the host
      // starts this client's instance when the view opens.
      if (script.backendMode === "per-client")
        return { ...base, status: "private", action: "open" };
      if (script.lifecycle !== "running") return { ...base, status: "stopped", action: "start" };
      return { ...base, status: serviceStatus(script), action: "open" };
    }),
  );
}
