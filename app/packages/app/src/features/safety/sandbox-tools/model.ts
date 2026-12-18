import type {
  SandboxToolsMode,
  SandboxToolsSettings,
  SandboxToolsSnapshot,
} from "@getpaseo/protocol/sandbox-tools";

export interface SandboxToolsForm {
  mode: SandboxToolsMode;
  scope: SandboxToolsSettings["scope"];
  workspaceAccess: SandboxToolsSettings["workspaceAccess"];
  image: string;
  setupCommand: string;
  /** One folder per line; `|rw` after a path allows writes. */
  folders: string;
}

export function formFromSettings(settings: SandboxToolsSettings): SandboxToolsForm {
  return {
    mode: settings.mode,
    scope: settings.scope,
    workspaceAccess: settings.workspaceAccess,
    image: settings.image,
    setupCommand: settings.setupCommand ?? "",
    folders: settings.extraFolders
      .map((folder) => `${folder.hostPath}${folder.readOnly ? "" : "|rw"}`)
      .join("\n"),
  };
}

/** Keeps the fields this screen does not edit (backend, network, container paths) as saved. */
export function settingsFromForm(
  form: SandboxToolsForm,
  saved: SandboxToolsSettings,
): SandboxToolsSettings {
  const extraFolders: SandboxToolsSettings["extraFolders"] = [];
  for (const rawLine of form.folders.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    const writable = /\|rw$/i.test(line);
    const hostPath = writable ? line.replace(/\|rw$/i, "").trim() : line;
    const containerPath = saved.extraFolders.find(
      (folder) => folder.hostPath === hostPath,
    )?.containerPath;
    const entry: SandboxToolsSettings["extraFolders"][number] = { hostPath, readOnly: !writable };
    if (containerPath) entry.containerPath = containerPath;
    extraFolders.push(entry);
  }
  const setupCommand = form.setupCommand.trim();
  return {
    enabled: saved.enabled,
    mode: form.mode,
    scope: form.scope,
    backend: saved.backend,
    workspaceAccess: form.workspaceAccess,
    extraFolders,
    image: form.image.trim() || saved.image,
    ...(setupCommand ? { setupCommand } : {}),
    network: saved.network,
  };
}

export type SandboxToolsStatusKey =
  | "loading"
  | "failed"
  | "invalid"
  | "engineDocker"
  | "enginePodman"
  | "engineNone";

export function sandboxToolsStatus(
  snapshot: SandboxToolsSnapshot | null,
  failed: boolean,
): SandboxToolsStatusKey {
  if (failed) return "failed";
  if (!snapshot) return "loading";
  if (snapshot.fileState === "invalid" || snapshot.fileState === "unreadable") return "invalid";
  if (snapshot.engine === "docker") return "engineDocker";
  if (snapshot.engine === "podman") return "enginePodman";
  return "engineNone";
}
