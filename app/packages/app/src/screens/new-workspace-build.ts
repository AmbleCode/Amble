import type { AgentAttachment, WorkspaceScriptPayload } from "@getpaseo/protocol/messages";

export interface BuildWorkspaceInput {
  serverId: string;
  sourceDirectory: string | null;
  /**
   * Creates the workspace when none exists yet, or returns the one already
   * created on this screen. `withInitialAgent: false` is what keeps Build from
   * sending a prompt to an agent: the workspace is created empty and the app
   * preview is opened instead.
   */
  ensureWorkspace: (input: {
    cwd: string;
    prompt: string;
    attachments: AgentAttachment[];
    withInitialAgent: boolean;
  }) => Promise<{ id: string }>;
  listWorkspaceScripts: (workspaceId: string) => Promise<readonly WorkspaceScriptPayload[]>;
  /** Opens the preview chooser on web or launches the existing native app viewer. */
  launchPreview: (input: {
    workspaceId: string;
    scripts: readonly WorkspaceScriptPayload[];
  }) => Promise<void>;
  navigate: (serverId: string, workspaceId: string) => void;
}

export interface BuildWorkspaceOutcome {
  workspaceId: string;
}

/**
 * The New workspace Build action: create or reuse the workspace without an
 * agent or terminal, then open its app preview through the shared preview
 * owner. It never creates an agent session or sends a prompt.
 *
 * Web callers open the chooser even without a service. Native launch errors
 * retain their stable diagnostic and the caller's actionable error surface.
 */
export async function runBuildWorkspace(
  input: BuildWorkspaceInput,
): Promise<BuildWorkspaceOutcome> {
  if (!input.sourceDirectory) {
    throw new Error("PREVIEW_PROJECT_REQUIRED: Choose a project before building.");
  }
  const workspace = await input.ensureWorkspace({
    cwd: input.sourceDirectory,
    prompt: "",
    attachments: [],
    withInitialAgent: false,
  });
  const scripts = await input.listWorkspaceScripts(workspace.id);
  await input.launchPreview({ workspaceId: workspace.id, scripts });
  input.navigate(input.serverId, workspace.id);
  return { workspaceId: workspace.id };
}
