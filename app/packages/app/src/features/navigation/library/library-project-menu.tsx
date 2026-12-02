import { useCallback, useMemo, useState } from "react";
import {
  ExternalLink,
  FolderMinus,
  FolderPlus,
  GitBranch,
  MoreVertical,
  Pin,
  PinOff,
  Settings,
  Trash2,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { router, type Href } from "expo-router";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/contexts/toast-context";
import { getIsElectron, isWeb } from "@/constants/platform";
import { getDesktopHost } from "@/desktop/host";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import {
  getCurrentProjectRemoveReadiness,
  removeProjectFromHosts,
} from "@/projects/project-remove";
import { buildNewWorkspaceRoute, buildProjectSettingsRoute } from "@/utils/host-routes";
import { useConfirmProjectRemoval } from "@/features/navigation/project-removal-schedules";
import { useSidebarOrderStore } from "@/stores/sidebar-order-store";
import { resolveProjectGroupName, useProjectGroups } from "@/stores/project-groups-store";
import {
  PROJECT_GROUP_MENU_PAGE_ID,
  useProjectGroupMenuModel,
} from "@/components/sidebar/project-group-menu";
import { OpenInFileManagerMenuItem } from "@/workspace/open-in-file-manager/menu-item";
import type { Theme } from "@/styles/theme";
import type { LibraryProjectView } from "./model";
import { ProjectIconMenuItems } from "@/projects/icon-menu";

const ThemedMoreVertical = withUnistyles(MoreVertical);
const ThemedPin = withUnistyles(Pin);
const ThemedPinOff = withUnistyles(PinOff);
const ThemedFolderPlus = withUnistyles(FolderPlus);
const ThemedFolderMinus = withUnistyles(FolderMinus);
const ThemedGitBranch = withUnistyles(GitBranch);
const ThemedSettings = withUnistyles(Settings);
const ThemedExternalLink = withUnistyles(ExternalLink);
const ThemedTrash2 = withUnistyles(Trash2);

const foregroundMutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});
const foregroundColorMapping = (theme: Theme) => ({ color: theme.colors.foreground });

const pinLeadingIcon = <ThemedPin size={14} uniProps={foregroundMutedColorMapping} />;
const unpinLeadingIcon = <ThemedPinOff size={14} uniProps={foregroundMutedColorMapping} />;
const moveToGroupLeadingIcon = (
  <ThemedFolderPlus size={14} uniProps={foregroundMutedColorMapping} />
);
const removeFromGroupLeadingIcon = (
  <ThemedFolderMinus size={14} uniProps={foregroundMutedColorMapping} />
);
const newWorkspaceLeadingIcon = (
  <ThemedGitBranch size={14} uniProps={foregroundMutedColorMapping} />
);
const settingsLeadingIcon = <ThemedSettings size={14} uniProps={foregroundMutedColorMapping} />;
const openInNewWindowLeadingIcon = (
  <ThemedExternalLink size={14} uniProps={foregroundMutedColorMapping} />
);
const trashLeadingIcon = <ThemedTrash2 size={14} uniProps={foregroundMutedColorMapping} />;

function renderKebabTriggerIcon({ hovered }: { hovered?: boolean }) {
  return (
    <ThemedMoreVertical
      size={14}
      uniProps={hovered ? foregroundColorMapping : foregroundMutedColorMapping}
    />
  );
}

function kebabStyle({ hovered = false }: { hovered?: boolean }) {
  return [styles.kebab, hovered && styles.kebabHovered];
}

/** The first host the project is known on; the settings and new-workspace routes act on it. */
function preferredHost(project: LibraryProjectView) {
  return project.hosts[0] ?? null;
}

/**
 * The Library row's secondary project actions. Every item delegates to the existing owner the
 * sidebar already uses: the shared pin state, the project-groups store and its menu page, the
 * new-workspace route, project settings, the desktop window/file-manager openers, and the
 * confirmed project removal. The Library passes its own pin state in so both surfaces agree.
 */
export function LibraryProjectMenu({ project }: { project: LibraryProjectView }) {
  const { t } = useTranslation();
  const toast = useToast();
  const localServerId = useLocalDaemonServerId();
  const pinnedProjectKeys = useSidebarOrderStore((state) => state.pinnedProjectKeys);
  const toggleProjectPinned = useSidebarOrderStore((state) => state.toggleProjectPinned);
  const removeFromGroup = useProjectGroups((state) => state.removeFromGroup);
  const groupMenu = useProjectGroupMenuModel(project.viewKey);
  const [isRemoving, setIsRemoving] = useState(false);
  const { confirmRemoval, scheduleSheet } = useConfirmProjectRemoval();

  const isPinned = pinnedProjectKeys.includes(project.viewKey);
  const currentGroup = groupMenu.group;
  const targetHost = preferredHost(project);
  const settingsTarget = useMemo(
    () => (targetHost ? { serverId: targetHost.serverId, projectId: targetHost.projectId } : null),
    [targetHost],
  );

  const handleTogglePin = useCallback(() => {
    toggleProjectPinned(project.viewKey);
  }, [project.viewKey, toggleProjectPinned]);

  const handleRemoveFromGroup = useCallback(() => {
    if (!currentGroup) return;
    removeFromGroup(currentGroup.id, project.viewKey);
  }, [currentGroup, project.viewKey, removeFromGroup]);

  const handleNewWorkspace = useCallback(() => {
    if (!targetHost) return;
    router.navigate(
      buildNewWorkspaceRoute({
        serverId: targetHost.serverId,
        sourceDirectory: targetHost.iconWorkingDir,
        displayName: project.name,
        projectId: targetHost.projectId,
      }) as Href,
    );
  }, [project.name, targetHost]);

  const handleOpenSettings = useCallback(() => {
    if (!settingsTarget) return;
    router.navigate(buildProjectSettingsRoute(settingsTarget.serverId, settingsTarget.projectId));
  }, [settingsTarget]);

  const handleOpenInNewWindow = useCallback(() => {
    const projectPath = project.iconWorkingDir.trim();
    if (projectPath.length === 0) return;
    void getDesktopHost()
      ?.window?.openNew?.({ pendingOpenProjectPath: projectPath })
      ?.catch((error) => {
        console.warn("[library] openNew failed", error);
        toast.error(t("sidebar.project.actions.openNewWindowFailed"));
      });
  }, [project.iconWorkingDir, t, toast]);

  const handleRemoveProject = useCallback(() => {
    if (isRemoving) return;
    void (async () => {
      const confirmed = await confirmRemoval({
        projectName: project.name,
        hosts: project.hosts,
        dialog: {
          title: t("sidebar.project.confirmations.removeTitle"),
          message: t("sidebar.project.confirmations.removeMessage", { projectName: project.name }),
          confirmLabel: t("sidebar.project.confirmations.removeConfirm"),
          cancelLabel: t("sidebar.project.confirmations.cancel"),
          destructive: true,
        },
      });
      if (!confirmed) return;

      setIsRemoving(true);
      const readiness = getCurrentProjectRemoveReadiness({ hosts: project.hosts });
      if (readiness.kind === "needs_host_update") {
        toast.error(t("sidebar.project.toasts.updateHostToRemove"));
        setIsRemoving(false);
        return;
      }

      void removeProjectFromHosts({
        targets: readiness.targets,
        getClient: (serverId) => getHostRuntimeStore().getClient(serverId),
      })
        .then((outcome) => {
          if (outcome.kind === "host_disconnected") {
            toast.error(t("sidebar.project.toasts.hostDisconnected"));
            return null;
          }
          if (outcome.kind === "failed") {
            toast.error(t("sidebar.project.toasts.removeFailed"));
          }
          return null;
        })
        .catch((error) => {
          toast.error(
            error instanceof Error ? error.message : t("sidebar.project.toasts.removeFailed"),
          );
        })
        .finally(() => setIsRemoving(false));
    })();
  }, [confirmRemoval, isRemoving, project.hosts, project.name, t, toast]);

  const canOpenInNewWindow = getIsElectron() && project.iconWorkingDir.trim().length > 0;
  const triggerAccessibilityRole = useMemo(() => (isWeb ? undefined : ("button" as const)), []);

  return (
    <>
      {scheduleSheet}
      <DropdownMenu compactMode="sheet">
        <DropdownMenuTrigger
          hitSlop={8}
          style={kebabStyle}
          accessibilityRole={triggerAccessibilityRole}
          accessibilityLabel={t("sidebar.project.actions.menu")}
          testID={`library-project-menu-${project.viewKey}`}
        >
          {renderKebabTriggerIcon}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          width={220}
          pages={groupMenu.pages}
          sheetTitle={t("sidebar.project.actions.menu")}
        >
          <DropdownMenuItem
            testID={`library-project-menu-pin-${project.viewKey}`}
            leading={isPinned ? unpinLeadingIcon : pinLeadingIcon}
            onSelect={handleTogglePin}
          >
            {t(isPinned ? "sidebar.workspace.actions.unpin" : "sidebar.workspace.actions.pin")}
          </DropdownMenuItem>
          <DropdownMenuSubTrigger
            id={PROJECT_GROUP_MENU_PAGE_ID}
            value={currentGroup ? resolveProjectGroupName(currentGroup) : undefined}
            leading={moveToGroupLeadingIcon}
            testID={`library-project-menu-group-${project.viewKey}`}
          >
            {t("sidebar.projectGroups.moveToGroup")}
          </DropdownMenuSubTrigger>
          {currentGroup ? (
            <DropdownMenuItem
              testID={`library-project-menu-remove-from-group-${project.viewKey}`}
              leading={removeFromGroupLeadingIcon}
              onSelect={handleRemoveFromGroup}
            >
              {t("sidebar.projectGroups.removeFromGroup")}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            testID={`library-project-menu-new-workspace-${project.viewKey}`}
            leading={newWorkspaceLeadingIcon}
            onSelect={handleNewWorkspace}
          >
            {t("sidebar.workspace.actions.newWorkspace")}
          </DropdownMenuItem>
          {settingsTarget ? (
            <DropdownMenuItem
              testID={`library-project-menu-open-settings-${project.viewKey}`}
              leading={settingsLeadingIcon}
              onSelect={handleOpenSettings}
            >
              {t("sidebar.project.actions.openSettings")}
            </DropdownMenuItem>
          ) : null}
          {settingsTarget ? (
            <ProjectIconMenuItems
              serverId={settingsTarget.serverId}
              projectId={settingsTarget.projectId}
            />
          ) : null}
          {canOpenInNewWindow ? (
            <DropdownMenuItem
              testID={`library-project-menu-open-new-window-${project.viewKey}`}
              leading={openInNewWindowLeadingIcon}
              onSelect={handleOpenInNewWindow}
            >
              {t("sidebar.project.actions.openNewWindow")}
            </DropdownMenuItem>
          ) : null}
          <OpenInFileManagerMenuItem
            path={project.iconWorkingDir}
            serverId={localServerId}
            testID={`library-project-menu-open-folder-${project.viewKey}`}
          />
          <DropdownMenuItem
            testID={`library-project-menu-remove-${project.viewKey}`}
            leading={trashLeadingIcon}
            destructive
            status={isRemoving ? "pending" : "idle"}
            pendingLabel={t("sidebar.project.actions.removing")}
            onSelect={handleRemoveProject}
          >
            {t("sidebar.project.actions.remove")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  kebab: {
    width: 32,
    height: 32,
    borderRadius: theme.borderRadius.base,
    alignItems: "center",
    justifyContent: "center",
  },
  kebabHovered: { backgroundColor: theme.colors.surface2 },
}));
