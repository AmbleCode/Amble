import { useCallback, useState } from "react";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { selectPreviewService } from "@/utils/preview-service-selection";

interface Selection {
  scope: string;
  name: string;
}

export function useWorkspaceCommandSelection({
  serverId,
  workspaceId,
  scripts,
}: {
  serverId: string;
  workspaceId: string;
  scripts: readonly WorkspaceScriptPayload[];
}) {
  const scope = JSON.stringify([serverId, workspaceId]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const initial = selectPreviewService(scripts) ?? scripts[0];
  const selectedName = selection?.scope === scope ? selection.name : initial?.scriptName;
  const selected = scripts.find((script) => script.scriptName === selectedName);
  const select = useCallback((name: string) => setSelection({ scope, name }), [scope]);
  return { selected, select };
}
