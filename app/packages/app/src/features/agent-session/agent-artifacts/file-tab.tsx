import { useMemo } from "react";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useAppActivelyVisible } from "@/hooks/use-app-visible";
import { workspaceFileResourceKey, type WorkspaceFileLocation } from "@/workspace/file-open";
import type { DownloadableArtifact } from "./download";
import { AgentArtifactUploadContent, OpenOnHostAction } from "./upload-viewer";
import { ScreenshotArtifactFilePane } from "./screenshot-tab";
import { SpreadsheetFilePane } from "@/features/file-previews/spreadsheet-preview";
import { useSessionStore } from "@/stores/session-store";

/** Full workspace file tab. Only a reference is persisted, never tokens or workbook bytes. */
export function AgentArtifactFilePane({
  serverId,
  location,
}: {
  serverId: string;
  location: WorkspaceFileLocation;
}) {
  const active = useRetainedPanelActive();
  const supportsEditing = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.workspaceSpreadsheetEditing === true,
  );
  const visible = useAppActivelyVisible();
  const artifact = useMemo<DownloadableArtifact | null>(() => {
    const source = location.artifact;
    if (!source || source.authority === "screenshot") return null;
    const metadata = {
      id: workspaceFileResourceKey(location),
      path: location.path,
      label: source.fileName,
      mimeType: source.mimeType,
    };
    return source.authority === "workspace"
      ? { ...metadata, kind: "generated", tier: "deliverable", cwd: source.workspaceRoot }
      : { ...metadata, kind: "file" };
  }, [location]);
  const actions = useMemo(
    () =>
      artifact ? (
        <OpenOnHostAction serverId={serverId} artifact={artifact} kind="spreadsheet" />
      ) : null,
    [serverId, artifact],
  );
  const source = location.artifact;
  if (source?.authority === "screenshot") {
    return (
      <ScreenshotArtifactFilePane
        serverId={serverId}
        agentId={source.agentId}
        artifactId={source.artifactId}
      />
    );
  }
  if (
    supportsEditing &&
    source?.authority === "workspace" &&
    artifact &&
    /\.xlsx$/i.test(location.path)
  ) {
    return (
      <SpreadsheetFilePane
        key={`${serverId}:${source.workspaceRoot}:${location.path}`}
        serverId={serverId}
        workspaceRoot={source.workspaceRoot}
        location={location}
        actions={actions}
      />
    );
  }
  return artifact ? (
    <AgentArtifactUploadContent
      serverId={serverId}
      artifact={artifact}
      enabled={active && visible}
      showMetadata={false}
    />
  ) : null;
}
