// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { GitActionMenuItems, GitActionsSplitButton } from "@/git/actions-split-button";
import { GIT_ACTION_ICONS } from "@/git/action-icons";
import { useGitActions, useGitActionRunner } from "@/git/use-actions";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Shortcut } from "@/components/ui/shortcut";
import { useShortcutKeys } from "@/hooks/use-shortcut-keys";
import { useCallback, useMemo } from "react";

interface WorkspaceActionsProps {
  serverId: string;
  workspaceId: string;
  cwd: string;
}

export function WorkspaceActions({ serverId, workspaceId, cwd }: WorkspaceActionsProps) {
  const { gitActions } = useGitActions({
    serverId,
    workspaceId,
    cwd,
    icons: GIT_ACTION_ICONS,
  });

  return <GitActionsSplitButton gitActions={gitActions} />;
}

/** A compact header has no split button, so its menu lists the Git actions. */
export function WorkspaceGitMenuItems({ serverId, workspaceId, cwd }: WorkspaceActionsProps) {
  const { gitActions } = useGitActions({
    serverId,
    workspaceId,
    cwd,
    icons: GIT_ACTION_ICONS,
  });
  const footer = useMemo(() => <DropdownMenuSeparator />, []);

  return <GitActionMenuItems gitActions={gitActions} footer={footer} />;
}

/** The workspace action stays on its existing Git owner and keyboard shortcut. */
export function WorkspaceArchiveMenuItem({ serverId, workspaceId, cwd }: WorkspaceActionsProps) {
  const { gitActions } = useGitActions({
    serverId,
    workspaceId,
    cwd,
    icons: GIT_ACTION_ICONS,
  });
  const run = useGitActionRunner();
  const shortcutKeys = useShortcutKeys("archive-workspace");
  const archive = useMemo(
    () =>
      [gitActions.primary, ...gitActions.secondary, ...gitActions.menu].find(
        (action) => action?.id === "archive-workspace",
      ),
    [gitActions],
  );
  const handleSelect = useCallback(() => {
    if (archive) run(archive);
  }, [archive, run]);
  const trailing = useMemo(
    () => (shortcutKeys ? <Shortcut chord={shortcutKeys} /> : undefined),
    [shortcutKeys],
  );
  if (!archive) return null;
  return (
    <DropdownMenuItem
      testID="workspace-header-archive"
      leading={archive.icon}
      trailing={trailing}
      disabled={archive.disabled}
      status={archive.status}
      onSelect={handleSelect}
    >
      {archive.label}
    </DropdownMenuItem>
  );
}
