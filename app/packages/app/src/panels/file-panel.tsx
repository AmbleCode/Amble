// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { Text, View } from "react-native";
import { useMemo } from "react";
import invariant from "tiny-invariant";
import { useTranslation } from "react-i18next";
import { FilePanelLoading } from "@/file-panels/loading";
import { createLazyPanel } from "@/panels/lazy-panel";
import { usePaneContext } from "@/panels/pane-context";
import { definePanel } from "@/panels/panel-registry";
import { fileTabLabel } from "@/panels/tab-labels";
import { useWorkspaceDirectory } from "@/stores/session-store-hooks";
import { createMaterialFileIcon } from "@/components/material-file-icon";
import { AgentArtifactFilePane } from "@/features/agent-session/agent-artifacts";
import { workspaceFileResourceKey, type WorkspaceFileTabTarget } from "@/workspace/file-open";

const LOADING_STYLE = { flex: 1, minHeight: 0 } as const;

// The pane pulls in CodeMirror, so it loads the first time a file tab renders instead of
// shipping in the entry bundle.
const FilePane = createLazyPanel(
  async () => (await import("@/file-pane/pane")).FilePane,
  <View style={LOADING_STYLE}>
    <FilePanelLoading />
  </View>,
);

const CENTERED_PADDED_STYLE = {
  flex: 1,
  alignItems: "center",
  justifyContent: "center",
  padding: 16,
} as const;

function useFilePanelDescriptor(target: WorkspaceFileTabTarget) {
  // An agent artifact carries its display name; an ordinary file tab names the last path segment.
  const fileName = target.artifact?.fileName ?? fileTabLabel(target.path);
  const icon = useMemo(() => createMaterialFileIcon(fileName), [fileName]);
  return {
    label: fileName,
    subtitle: target.path,
    tooltip: target.path,
    titleState: "ready" as const,
    icon,
    statusBucket: null,
  };
}

function FilePanel() {
  const { t } = useTranslation();
  const { workspace, target, panelRevision } = usePaneContext();
  const { serverId, workspaceId } = workspace;
  const workspaceDirectory = useWorkspaceDirectory(serverId, workspaceId);
  invariant(target.kind === "file", "FilePanel requires file target");
  // Agent artifacts carry their own authority (host token, workspace revision or screenshot);
  // they must never fall through to the ordinary workspace file reader.
  if (target.artifact) {
    return (
      <AgentArtifactFilePane
        key={`${serverId}:${workspaceFileResourceKey(target)}`}
        serverId={serverId}
        location={target}
      />
    );
  }
  if (!workspaceDirectory) {
    return (
      <View style={CENTERED_PADDED_STYLE}>
        <Text>{t("panels.file.directoryMissing")}</Text>
      </View>
    );
  }
  return (
    <FilePane
      serverId={serverId}
      workspaceId={workspaceId}
      workspaceRoot={workspaceDirectory}
      location={target}
      navigationRevision={panelRevision ?? 0}
    />
  );
}

export const filePanelRegistration = definePanel("file", {
  component: FilePanel,
  useDescriptor: useFilePanelDescriptor,
});
