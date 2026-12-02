import { GitHubIcon } from "@/components/icons/github-icon";
import { withUnistyles } from "react-native-unistyles";
import { definePanel } from "@/panels/panel-registry";
import { RepositoryPanel } from "./panel";
export { RepositoryExplorerPanel } from "./explorer";
export { useGithubPanelAvailability } from "./use-plugin-gate";

export const repositoryPanelRegistration = definePanel("repository", {
  component: RepositoryPanel,
  presentation: {
    label: (t) => t("workspaceChrome.panels.repository.label"),
    subtitle: (t) => t("workspaceChrome.panels.repository.subtitle"),
    tooltip: (t) => t("workspaceChrome.panels.repository.subtitle"),
    icon: withUnistyles(GitHubIcon),
  },
});
