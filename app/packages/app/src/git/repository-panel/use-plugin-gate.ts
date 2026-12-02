import { useMemo } from "react";
import { useInstalledExtensions } from "@/features/plugin-inventory/extensions";
import { resolveGithubPanelAvailability, type GithubPanelAvailability } from "./plugin-gate";

export function useGithubPanelAvailability(serverId: string): GithubPanelAvailability {
  const { state } = useInstalledExtensions(serverId);
  return useMemo(() => resolveGithubPanelAvailability(state), [state]);
}
