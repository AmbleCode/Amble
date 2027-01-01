import { router, type Href } from "expo-router";
import {
  buildInternalLinkRoute,
  type PaseoInternalLinkTarget,
} from "@getpaseo/protocol/internal-link";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { decodeWorkspaceIdFromPathSegment } from "@/utils/host-routes";
import { navigateToAgent, type NavigateToAgentInput } from "@/utils/navigate-to-agent";

export interface InternalLinkNavigatorDeps {
  openAgent: (input: NavigateToAgentInput) => void;
  openWorkspace: (input: { serverId: string; workspaceId: string }) => void;
  navigateRoute: (route: string) => void;
}

const DEFAULT_DEPS: InternalLinkNavigatorDeps = {
  openAgent: (input) => {
    navigateToAgent(input);
  },
  openWorkspace: (input) => {
    navigateToWorkspace(input);
  },
  navigateRoute: (route) => {
    router.navigate(route as Href);
  },
};

/**
 * Navigates to a validated `amble://` internal link target through the app's
 * route owners (`navigateToAgent`, `navigateToWorkspace`, `router.navigate`),
 * preserving Expo Router stack invariants across Desktop, Web, and Mobile.
 */
export function openInternalLink(
  target: PaseoInternalLinkTarget,
  deps: InternalLinkNavigatorDeps = DEFAULT_DEPS,
): void {
  if (target.kind === "agent") {
    // A link names this agent explicitly, so its tab stays open even when the agent is archived.
    deps.openAgent({ serverId: target.serverId, agentId: target.agentId, pin: true });
    return;
  }

  if (target.kind === "workspace") {
    const workspaceId = decodeWorkspaceIdFromPathSegment(target.workspaceId) ?? target.workspaceId;
    deps.openWorkspace({ serverId: target.serverId, workspaceId });
    return;
  }

  if (target.kind === "remote-desktop") {
    // Opens the computer's screen chooser (with the named screen offered). It never starts a
    // session: the route has no `open` parameter.
    deps.navigateRoute(buildInternalLinkRoute(target));
    return;
  }

  deps.navigateRoute(target.route);
}
