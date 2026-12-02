import type { Agent } from "@/stores/session-store";

/**
 * How long a phantom target (an agent tab whose record never arrives, e.g. a stalled
 * `draft_msg_*` handoff) may stay `loading` before a deterministic fallback takes over.
 */
export const MISSING_AGENT_RECORD_GRACE_MS = 5_000;

export interface WorkspaceAgentTabPresentationInput {
  title: string | null | undefined;
  provider?: Agent["provider"];
  projectPlacement?: Agent["projectPlacement"];
  cwd?: string | null;
  /** False while the agent record itself has not loaded yet. */
  hasAgent: boolean;
  /**
   * Elapsed ms this tab has been without its agent record. Only consulted while `hasAgent`
   * is false; bounds the transient loading window for phantom targets.
   */
  missingElapsedMs?: number | null;
}

export interface WorkspaceAgentTabPresentation {
  label: string;
  subtitle: string;
  tooltip: string;
  titleState: "ready" | "loading";
}

function formatProviderLabel(provider: Agent["provider"] | undefined): string {
  if (!provider) {
    return "Agent";
  }
  return provider
    .split(/[-_\s]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function resolveWorkspaceAgentTabLabel(title: string | null | undefined): string | null {
  if (typeof title !== "string") {
    return null;
  }
  const normalized = title.trim();
  if (!normalized) {
    return null;
  }
  if (normalized.toLowerCase() === "new agent") {
    return null;
  }
  return normalized;
}

function trimOrNull(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

function basenameOrNull(path: string | null | undefined): string | null {
  if (typeof path !== "string") {
    return null;
  }
  const segments = path.split(/[/\\]+/).filter((segment) => segment.length > 0);
  const basename = segments[segments.length - 1];
  return basename ? basename : null;
}

/**
 * Resolve the workspace tab presentation for an agent conversation ("chat").
 *
 * A missing title is a data state, not a pending request: the daemon assigns a
 * provisional title from the first prompt line at create time, and agents
 * created without a prompt never receive one. Treating that as `loading` shows
 * `t("workspace.tabs.loading")` ("Loading...") forever with no timeout, retry,
 * or error surface. Instead the tab falls back deterministically to the
 * workspace/project/branch location and reports `ready` as soon as the agent
 * record exists. `loading` is reserved for the agent record itself missing,
 * and only within a short grace bound: a phantom target (a tab whose record
 * never arrives, e.g. a stalled `draft_msg_*` handoff) flips to a deterministic
 * provider/generic label with a state subtitle once the bound passes, never
 * `Loading...` indefinitely. `AgentPanelBody` still retries via `fetchAgent`
 * when the phantom tab is opened.
 */
export function resolveWorkspaceAgentTabPresentation(
  input: WorkspaceAgentTabPresentationInput,
): WorkspaceAgentTabPresentation {
  const providerLabel = formatProviderLabel(input.provider);
  const providerAgent = `${providerLabel} agent`;
  if (!input.hasAgent) {
    const missingElapsedMs = input.missingElapsedMs ?? 0;
    if (missingElapsedMs < MISSING_AGENT_RECORD_GRACE_MS) {
      return { label: "", subtitle: providerAgent, tooltip: providerAgent, titleState: "loading" };
    }
    const fallbackLabel = input.provider ? providerLabel : "New agent";
    return {
      label: fallbackLabel,
      subtitle: "Agent not found · retrying on open",
      tooltip: fallbackLabel,
      titleState: "ready",
    };
  }
  const explicit = resolveWorkspaceAgentTabLabel(input.title);
  const workspaceName = trimOrNull(input.projectPlacement?.workspaceName);
  const projectName = trimOrNull(input.projectPlacement?.projectName);
  const branch = trimOrNull(input.projectPlacement?.checkout?.currentBranch);
  const cwdBasename = basenameOrNull(input.cwd);
  const fallback = workspaceName ?? projectName ?? branch ?? cwdBasename ?? providerAgent;
  const label = explicit ?? fallback;
  // Additive location line for the subtitle/tooltip surface. Host badges stay
  // with the chat-row work; this never renders a bare truncated agent id.
  const location = workspaceName ?? projectName ?? branch ?? cwdBasename;
  const subtitle = location ? `${providerAgent} · ${location}` : providerAgent;
  return { label, subtitle, tooltip: label, titleState: "ready" };
}
