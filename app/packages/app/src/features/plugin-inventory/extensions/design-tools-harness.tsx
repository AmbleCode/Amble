/**
 * Opens Amble Design's tools the way the Design interface does, for tests. The interface itself is
 * built from upstream at release time, so a plain list stands in for its "your designs" screen.
 */
import { useRpc, useWorkspace, type PluginWorkspacePanelProps } from "@amble/plugin/client";
import React, { useCallback, useEffect, useState } from "react";
import { DesignStudio } from "../../../../../../extensions/amble-design/client/studio/studio";
import { listDesignArtifacts } from "../../../../../../extensions/amble-design/shared/actions";
import {
  designKindLabels,
  type DesignArtifact,
} from "../../../../../../extensions/amble-design/shared/design";

type Props = Omit<PluginWorkspacePanelProps, "params" | "revision" | "tab">;

export function DesignToolsHarness(props: Props) {
  const workspace = useWorkspace(props.workspaceId, (item) => ({
    projectId: item.projectId,
    name: item.name,
  }));
  const projectId = workspace?.projectId ?? "";
  const list = useRpc(listDesignArtifacts);
  const [designs, setDesigns] = useState<readonly DesignArtifact[]>([]);
  const [open, setOpen] = useState<{ id: string | null; create: boolean } | null>(null);

  const refresh = useCallback(async () => {
    const found = await list({ projectId, workspaceId: props.workspaceId });
    setDesigns(found.artifacts);
  }, [list, projectId, props.workspaceId]);
  useEffect(() => {
    if (!open) void refresh().catch(() => {});
    // Reading once per visit; the fake RPC hook hands out a new function every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, projectId]);

  if (open) {
    return (
      <DesignStudio
        {...props}
        projectId={projectId}
        workspaceName={workspace?.name ?? ""}
        designId={open.id}
        startCreate={open.create}
        onClose={() => setOpen(null)}
      />
    );
  }
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8, padding: 8 }}>
      <button type="button" onClick={() => setOpen({ id: null, create: true })}>
        New design
      </button>
      {designs.map((artifact) => (
        <button
          type="button"
          key={artifact.id}
          onClick={() => setOpen({ id: artifact.id, create: false })}
        >
          {`${artifact.title}, ${designKindLabels[artifact.kind]}`}
        </button>
      ))}
    </div>
  );
}
