import { chooseFolder, type FolderCandidate } from "./folder";
import { describeRegisterFailure, sanitizeHostText } from "./errors";
import { buildWorkspaceRoute } from "./route";

export const CONFIRM_BUTTON = "Open in Amble";

export interface RegisteredWorkspace {
  workspaceId?: string;
  name?: string;
}

export interface WorkspaceOpenPorts {
  isTrusted(): boolean;
  folders(): readonly FolderCandidate[] | undefined;
  pickFolder(folders: FolderCandidate[]): Promise<FolderCandidate | undefined>;
  /** Selected host label, or undefined when no host is selected. */
  selectedHostLabel(): string | undefined;
  /** Existing host chooser; resolves once a host is selected or the user cancelled. */
  chooseHost(): Promise<void>;
  /** Modal consent. Must be the only thing shown before registration. */
  confirm(message: string, button: string): Promise<boolean>;
  /** Registers the folder on the selected host. Called only after consent. */
  register(path: string): Promise<RegisteredWorkspace>;
  /**
   * Opens/reveals Amble. With a route builder, navigates once the host identity is known;
   * returns false if no route could be set.
   */
  openAmble(build?: (serverId: string) => string | undefined): boolean;
  info(message: string): void;
  error(message: string): void;
}

export type WorkspaceOpenOutcome =
  | "untrusted"
  | "no-folder"
  | "cancelled"
  | "declined"
  | "failed"
  | "opened"
  | "opened-list";

const UNTRUSTED =
  "Trust this workspace before opening it in Amble (AMBLE_WORKSPACE_OPEN_UNTRUSTED).";

/** Explicit, user-initiated flow. Never registers anything before the modal is accepted. */
export async function openWorkspaceInAmble(
  ports: WorkspaceOpenPorts,
): Promise<WorkspaceOpenOutcome> {
  try {
    if (!ports.isTrusted()) {
      ports.error(UNTRUSTED);
      return "untrusted";
    }
    const choice = chooseFolder(ports.folders());
    if (choice.kind === "none") {
      ports.info(
        "Open a local folder in VS Code first. Amble can open folders on disk, not virtual or untitled workspaces.",
      );
      return "no-folder";
    }
    const folder =
      choice.kind === "single" ? choice.folder : await ports.pickFolder(choice.folders);
    if (!folder) return "cancelled";
    if (!ports.selectedHostLabel()) {
      await ports.chooseHost();
      if (!ports.selectedHostLabel()) return "cancelled";
    }
    const label = ports.selectedHostLabel()!;
    const path = folder.fsPath;
    const ok = await ports.confirm(
      `Open ${path} in Amble on ${label}? Amble agents on that computer will be able to read and edit this folder.`,
      CONFIRM_BUTTON,
    );
    if (!ok) return "declined";
    if (!ports.isTrusted()) {
      ports.error(UNTRUSTED);
      return "untrusted";
    }
    let result: RegisteredWorkspace;
    try {
      result = await ports.register(path);
    } catch (error) {
      ports.error(describeRegisterFailure(error, path, label));
      return "failed";
    }
    const id = typeof result.workspaceId === "string" ? result.workspaceId : undefined;
    const name = sanitizeHostText(result.name, 120);
    if (
      id &&
      buildWorkspaceRoute("probe", id) &&
      ports.openAmble((s) => buildWorkspaceRoute(s, id))
    )
      return "opened";
    ports.openAmble();
    ports.info(`Amble added ${name ?? "this folder"}. Find it in your Amble project list.`);
    return "opened-list";
  } catch {
    ports.error("Amble could not open this folder (AMBLE_WORKSPACE_OPEN_FAILED).");
    return "failed";
  }
}
