import { useMemo } from "react";
import FileText from "lucide-react-native/icons/file-text";
import { withUnistyles } from "react-native-unistyles";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { collectAllTabs } from "@/stores/workspace-layout-actions";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { revealWorkspaceTab } from "@/workspace-tabs/navigation";
import { selectOpenDocuments } from "./select";

const ThemedFileText = withUnistyles(FileText, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

const fileIcon = <ThemedFileText size={14} />;

/**
 * "All N": every document open in this workspace, across panes, for quick switching. It lists the
 * tabs that already exist and switches to one; it opens and closes nothing.
 */
export function OpenDocumentsButton({
  serverId,
  workspaceId,
}: {
  serverId: string;
  workspaceId: string;
}) {
  const { t } = useTranslation();
  const workspaceKey = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
  const root = useWorkspaceLayoutStore((state) =>
    workspaceKey ? (state.layoutByWorkspace[workspaceKey]?.root ?? null) : null,
  );
  const documents = useMemo(() => (root ? selectOpenDocuments(collectAllTabs(root)) : []), [root]);
  if (!workspaceKey || documents.length < 2) return null;
  const label = t("documentTools.openDocuments.all", { count: documents.length });
  return (
    <DropdownMenu>
      <ToolbarButton
        kind="menu"
        label={t("documentTools.openDocuments.label", { count: documents.length })}
        testID="open-documents-button"
      >
        <Text>{label}</Text>
      </ToolbarButton>
      <DropdownMenuContent
        side="bottom"
        align="end"
        offset={4}
        width={280}
        testID="open-documents-menu"
      >
        {documents.map((document) => (
          <DropdownMenuItem
            key={document.tabId}
            leading={fileIcon}
            description={document.folder || undefined}
            testID={`open-documents-item-${document.tabId}`}
            onSelect={() => revealWorkspaceTab(workspaceKey, document.tabId)}
          >
            {document.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
