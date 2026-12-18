// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import * as Haptics from "expo-haptics";
import { router, type Href } from "expo-router";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useRecentProjectCombos,
  type RecentProjectComboViewModel,
} from "@/components/sidebar/phone/internal/use-recent-project-combos";
import { ProjectStatusIndicator } from "@/components/sidebar/project-leading-visual";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { supportsTouchHaptics } from "@/constants/touch-timing";
import { HostBadge } from "@/hosts/host-badge";
import { buildNewWorkspaceRoute } from "@/utils/host-routes";

/**
 * Press and hold on the phone sidebar's New row: a sheet of recent projects, so new work starts
 * with its project and computer already chosen. `children` receives the row's long-press
 * handler, which is undefined while there is no project to offer so the row behaves as before.
 */
export function RecentProjectsHold({
  onBeforeNavigate,
  children,
}: {
  onBeforeNavigate?: () => void;
  children: (onLongPress: (() => void) | undefined) => ReactNode;
}) {
  const { t } = useTranslation();
  const combos = useRecentProjectCombos();
  const [open, setOpen] = useState(false);

  const handleLongPress = useCallback(() => {
    if (supportsTouchHaptics) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    setOpen(true);
  }, []);

  return (
    <>
      {children(combos.length > 0 ? handleLongPress : undefined)}
      <DropdownMenu compactMode="sheet" open={open} onOpenChange={setOpen}>
        <DropdownMenuContent
          sheetTitle={t("sidebar.actions.recentProjects")}
          testID="recent-projects-menu"
        >
          {combos.map((combo) => (
            <RecentProjectItem key={combo.key} combo={combo} onBeforeNavigate={onBeforeNavigate} />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function RecentProjectItem({
  combo,
  onBeforeNavigate,
}: {
  combo: RecentProjectComboViewModel;
  onBeforeNavigate?: () => void;
}) {
  const handleSelect = useCallback(() => {
    onBeforeNavigate?.();
    router.navigate(
      buildNewWorkspaceRoute({
        serverId: combo.serverId,
        sourceDirectory: combo.sourceDirectory,
        displayName: combo.projectName,
        projectId: combo.projectId,
      }) as Href,
    );
  }, [combo, onBeforeNavigate]);
  const icon = useMemo(
    () => (
      <ProjectStatusIndicator
        iconDataUri={combo.iconDataUri}
        displayName={combo.projectName}
        projectViewKey={combo.projectViewKey}
        statusBucket={null}
        backdrop="surfaceSidebar"
      />
    ),
    [combo.iconDataUri, combo.projectName, combo.projectViewKey],
  );
  const hostBadge = useMemo(
    () => (combo.hostBadge ? <HostBadge badge={combo.hostBadge} /> : null),
    [combo.hostBadge],
  );

  return (
    <DropdownMenuItem
      leading={icon}
      trailing={hostBadge}
      onSelect={handleSelect}
      testID={`recent-project-${combo.key}`}
    >
      {combo.projectName}
    </DropdownMenuItem>
  );
}
