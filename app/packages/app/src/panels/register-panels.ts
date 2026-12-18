// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { gitHistoryPanelRegistration } from "@/features/workspaces/git-history";
import { agentPanelRegistration } from "@/panels/agent-panel";
import { browserPanelRegistration } from "@/desktop/browser/panel";
import {
  changesTreePanelRegistration,
  commitDiffPanelRegistration,
  workingDiffPanelRegistration,
} from "@/panels/diff-panel";
import { draftPanelRegistration } from "@/panels/draft-panel";
import { filePanelRegistration } from "@/panels/file-panel";
import { filesPanelRegistration } from "@/panels/files-panel";
import { vscodiumPanelRegistration } from "@/panels/vscodium-panel";
import { registerPanel } from "@/panels/panel-registry";
import { setupPanelRegistration } from "@/panels/setup-panel";
import { terminalPanelRegistration } from "@/panels/terminal-panel";
import { providerSubagentPanelRegistration } from "@/panels/provider-subagent-panel";
import { chatHistoryPanelRegistration } from "@/features/conversations/chat-history-source";
import { pullRequestPanelRegistration } from "@/panels/pull-request-panel";
import { repositoryPanelRegistration } from "@/git/repository-panel";
import { ensurePluginRuntimeModules } from "@/plugins/runtime-modules";
import { pluginPanelRegistration } from "@/plugins/workspace-panels/panel";
import { newTabPanelRegistration } from "@/panels/new-tab-panel";
import { scriptExecutionPanelRegistration } from "@/features/diagnostics/script-diagnostics";
import { nativePreviewPanelRegistration } from "@/features/app-development/app-preview/native/index";
import { storePublishPanelRegistration } from "@/features/store-publishing/store-publish";
import { workspaceAttentionPanelRegistration } from "@/features/navigation/activity";
import { remoteDesktopPanelRegistration } from "@/features/remote-desktop/whole-desktop/panel";

let panelsRegistered = false;

export function ensurePanelsRegistered(): void {
  ensurePluginRuntimeModules();
  if (panelsRegistered) {
    return;
  }
  registerPanel(draftPanelRegistration);
  registerPanel(newTabPanelRegistration);
  registerPanel(agentPanelRegistration);
  registerPanel(providerSubagentPanelRegistration);
  registerPanel(chatHistoryPanelRegistration);
  registerPanel(setupPanelRegistration);
  registerPanel(terminalPanelRegistration);
  registerPanel(scriptExecutionPanelRegistration);
  registerPanel(browserPanelRegistration);
  registerPanel(nativePreviewPanelRegistration);
  registerPanel(remoteDesktopPanelRegistration);
  registerPanel(filePanelRegistration);
  registerPanel(filesPanelRegistration);
  registerPanel(vscodiumPanelRegistration);
  registerPanel(pullRequestPanelRegistration);
  registerPanel(storePublishPanelRegistration);
  registerPanel(repositoryPanelRegistration);
  registerPanel(workspaceAttentionPanelRegistration);
  registerPanel(gitHistoryPanelRegistration);
  registerPanel(commitDiffPanelRegistration);
  registerPanel(workingDiffPanelRegistration);
  registerPanel(changesTreePanelRegistration);
  registerPanel(pluginPanelRegistration);
  panelsRegistered = true;
}
