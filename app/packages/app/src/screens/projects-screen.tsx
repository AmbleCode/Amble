// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  findNodeHandle,
  Pressable,
  Text,
  View,
  type PressableStateCallbackType,
} from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { ChevronRight, MoreVertical } from "lucide-react-native";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ProjectIconMenuItems } from "@/projects/icon-menu";
import { useTranslation } from "react-i18next";
import { ProjectIconView } from "@/components/project-icon-view";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useProjects, type ProjectHostError } from "@/hooks/use-projects";
import { isBotsHomeHost } from "@/features/agent-session/bots/home-project/index";
import { useProjectIcons } from "@/projects/icons";
import { createProjectIconTarget } from "@/projects/icon-target";
import { settingsStyles } from "@/styles/settings";
import { openProjectSettings } from "@/navigation/settings-navigation";
import type { ProjectHostEntry, ProjectSummary } from "@/utils/projects";
import { isWeb } from "@/constants/platform";
import { WorkspacesSettingsSection } from "./settings/workspaces-section";
import { useSettingsScrollController } from "./settings/settings-scroll";

interface ProjectsScreenProps {
  serverId: string;
  canManageHost?: boolean;
  revealWorkspaces?: boolean;
  revealRequestId?: number;
  onRevealApplied?: (requestId: number) => void;
}

interface HostProject {
  project: ProjectSummary;
  host: ProjectHostEntry;
}

export default function ProjectsScreen({
  serverId,
  canManageHost = false,
  revealWorkspaces = false,
  revealRequestId,
  onRevealApplied,
}: ProjectsScreenProps) {
  const { t } = useTranslation();
  const { projects, hostErrors, isLoading } = useProjects();
  const hostProjects = useMemo<HostProject[]>(
    () =>
      projects.flatMap((project) =>
        project.hosts
          .filter((host) => host.serverId === serverId && !isBotsHomeHost(host))
          .map((host) => ({ project, host })),
      ),
    [projects, serverId],
  );
  const scopedErrors = hostErrors.filter((error) => error.serverId === serverId);
  const iconTargets = useMemo(
    () =>
      hostProjects.flatMap(({ project, host }) => {
        const target = createProjectIconTarget({
          projectViewKey: project.viewKey,
          placement: { ...host, iconWorkingDir: host.repoRoot },
        });
        return target ? [target] : [];
      }),
    [hostProjects],
  );
  const iconDataByProjectViewKey = useProjectIcons({
    projects: iconTargets,
  });

  const workspacesRef = useRef<View>(null);
  const [workspacesOffset, setWorkspacesOffset] = useState<number | null>(null);
  const [workspacesFocused, setWorkspacesFocused] = useState(false);
  const scrollController = useSettingsScrollController();
  const lastRevealedRef = useRef<string | null>(null);
  const handleWorkspacesLayout = useCallback(
    (event: { nativeEvent: { layout: { y: number } } }) =>
      setWorkspacesOffset(event.nativeEvent.layout.y),
    [],
  );
  useEffect(() => {
    if (!revealWorkspaces && revealRequestId === undefined) {
      lastRevealedRef.current = null;
      return;
    }
    if (workspacesOffset === null || !scrollController) return;
    const revealKey =
      revealRequestId === undefined ? `${serverId}:legacy` : `${serverId}:${revealRequestId}`;
    if (lastRevealedRef.current === revealKey) return;
    if (!scrollController.scrollToSection("workspaces", workspacesOffset)) return;
    lastRevealedRef.current = revealKey;
    if (isWeb && workspacesRef.current instanceof HTMLElement) {
      const section = workspacesRef.current;
      section.setAttribute("tabindex", "-1");
      section.focus({ preventScroll: true });
      setWorkspacesFocused(true);
    } else {
      const handle = findNodeHandle(workspacesRef.current);
      if (handle) AccessibilityInfo.setAccessibilityFocus(handle);
    }
    if (revealRequestId !== undefined) onRevealApplied?.(revealRequestId);
  }, [
    onRevealApplied,
    revealRequestId,
    revealWorkspaces,
    scrollController,
    serverId,
    workspacesOffset,
  ]);
  useEffect(() => {
    if (!isWeb || !workspacesFocused) return;
    const clearFocus = () => setWorkspacesFocused(false);
    const clearOnFocusChange = (event: FocusEvent) => {
      const section = workspacesRef.current;
      if (section instanceof HTMLElement && !section.contains(event.target as Node)) clearFocus();
    };
    window.addEventListener("pointerdown", clearFocus, true);
    window.addEventListener("keydown", clearFocus, true);
    window.addEventListener("focusin", clearOnFocusChange, true);
    return () => {
      window.removeEventListener("pointerdown", clearFocus, true);
      window.removeEventListener("keydown", clearFocus, true);
      window.removeEventListener("focusin", clearOnFocusChange, true);
    };
  }, [workspacesFocused]);

  let projectList: React.ReactNode;

  if (isLoading && hostProjects.length === 0) {
    projectList = (
      <View style={styles.centered} testID="projects-list">
        <LoadingSpinner size="large" color={styles.spinnerColor.color} />
      </View>
    );
  } else if (hostProjects.length === 0) {
    projectList = (
      <View style={styles.centered} testID="projects-list">
        <Text style={styles.emptyText}>{t("sidebar.project.empty.title")}</Text>
      </View>
    );
  } else {
    projectList = (
      <View testID="projects-list">
        {scopedErrors.length > 0 ? <HostErrorsBanner errors={scopedErrors} /> : null}
        <View style={settingsStyles.card}>
          {hostProjects.map(({ project, host }, index) => (
            <ProjectRow
              key={host.projectId}
              project={project}
              host={host}
              canManageHost={canManageHost}
              isFirst={index === 0}
              iconDataUri={iconDataByProjectViewKey.get(project.viewKey) ?? null}
            />
          ))}
        </View>
      </View>
    );
  }

  const showWorkspaces = canManageHost && !(isLoading && hostProjects.length === 0);

  return (
    <View>
      {/* Every settings block owns the standard section gap, so the Workspaces
          header never sits against the project card above it. */}
      <View style={showWorkspaces ? settingsStyles.section : undefined}>{projectList}</View>
      {showWorkspaces ? (
        <WorkspacesSettingsSection
          ref={workspacesRef}
          serverId={serverId}
          focused={workspacesFocused}
          onLayout={handleWorkspacesLayout}
        />
      ) : null}
    </View>
  );
}

function HostErrorsBanner({ errors }: { errors: ProjectHostError[] }) {
  const { t } = useTranslation();
  return (
    <View style={styles.errorsBanner} testID="projects-host-errors">
      {errors.map((error) => (
        <Text key={error.serverId} style={styles.errorsBannerText}>
          {t("settings.projectList.hostLoadFailed", {
            hostName: error.serverName,
            message: error.message,
          })}
        </Text>
      ))}
    </View>
  );
}

interface ProjectRowProps {
  project: ProjectSummary;
  host: ProjectHostEntry;
  isFirst: boolean;
  iconDataUri: string | null;
  canManageHost: boolean;
}

function ProjectRow({ project, host, isFirst, iconDataUri, canManageHost }: ProjectRowProps) {
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  const { viewKey } = project;
  const { projectName } = host;
  const handleNavigate = useCallback(() => {
    openProjectSettings(host.serverId, host.projectId);
  }, [host.projectId, host.serverId]);

  const rowStyle = useCallback(
    ({ pressed, hovered }: PressableStateCallbackType & { hovered?: boolean }) => [
      settingsStyles.row,
      !isFirst && settingsStyles.rowBorder,
      styles.row,
      hovered && styles.rowHovered,
      pressed && styles.rowPressed,
    ],
    [isFirst],
  );

  return (
    <View style={styles.projectRow}>
      <Pressable
        style={rowStyle}
        onPress={canManageHost ? handleNavigate : undefined}
        disabled={!canManageHost}
        accessibilityRole="button"
        accessibilityLabel={
          canManageHost ? t("settings.projectList.editProject", { projectName }) : projectName
        }
        testID={`project-row-${viewKey}`}
      >
        <View style={styles.rowMain}>
          <View style={styles.leading}>
            <ProjectRowIcon
              iconDataUri={iconDataUri}
              projectName={projectName}
              projectViewKey={viewKey}
            />
          </View>
          <Text style={settingsStyles.rowTitle} numberOfLines={1}>
            {projectName}
          </Text>
        </View>
        {canManageHost ? (
          <ChevronRight size={theme.iconSize.sm} color={theme.colors.foregroundMuted} />
        ) : null}
      </Pressable>
      <DropdownMenu>
        <DropdownMenuTrigger
          accessibilityRole="button"
          accessibilityLabel={`Icon for ${projectName}`}
          style={styles.iconMenu}
        >
          <MoreVertical size={theme.iconSize.sm} color={theme.colors.foregroundMuted} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" testID="project-icon-menu">
          <ProjectIconMenuItems
            serverId={host.serverId}
            projectId={host.projectId}
            localOnly={!canManageHost}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}

function ProjectRowIcon({
  iconDataUri,
  projectName,
  projectViewKey,
}: {
  iconDataUri: string | null;
  projectName: string;
  projectViewKey: string;
}) {
  const initial = projectName.trim().charAt(0).toUpperCase() || "?";
  return (
    <ProjectIconView
      iconDataUri={iconDataUri}
      initial={initial}
      projectViewKey={projectViewKey}
      size={16}
      textStyle={styles.iconFallbackText}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  projectRow: { flexDirection: "row", alignItems: "center" },
  iconMenu: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[6],
  },
  emptyText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  errorsBanner: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
    marginBottom: theme.spacing[3],
    gap: theme.spacing[1],
  },
  errorsBannerText: {
    color: theme.colors.palette.red[300],
    fontSize: theme.fontSize.sm,
  },
  row: {
    flex: 1,
    gap: theme.spacing[3],
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  rowHovered: {
    backgroundColor: theme.colors.surface2,
  },
  rowPressed: {
    backgroundColor: theme.colors.surface3,
  },
  leading: {
    width: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  iconFallbackText: {
    fontSize: theme.fontSize.sm,
  },
  spinnerColor: {
    color: theme.colors.foregroundMuted,
  },
}));
