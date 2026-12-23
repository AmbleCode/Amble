import Folder from "lucide-react-native/icons/folder";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { getHostProjectId, useHostProjects } from "@/projects/host-projects";
import { createProjectIconTarget, type ProjectIconTarget } from "@/projects/icon-target";

export interface StreamAppProjectOption {
  id: string;
  label: string;
  iconTarget?: ProjectIconTarget;
}

/** Projects this client already knows on the host; no lookup beyond existing grants. */
export function useStreamAppProjects(serverId: string): StreamAppProjectOption[] {
  const serverIds = useMemo(() => [serverId], [serverId]);
  const projects = useHostProjects(serverIds);
  return useMemo(
    () =>
      projects.flatMap((project) => {
        const id = getHostProjectId(project, serverId);
        const placement = project.hosts.find((host) => host.serverId === serverId);
        const iconTarget = placement?.iconWorkingDir
          ? createProjectIconTarget({ projectViewKey: project.viewKey, placement })
          : null;
        return id ? [{ id, label: project.projectName, iconTarget: iconTarget ?? undefined }] : [];
      }),
    [projects, serverId],
  );
}

export type StreamAppProjectScope =
  | { kind: "all" }
  | { kind: "hidden" }
  | { kind: "selected"; names: string[]; unavailable: number };

/**
 * Absent ids mean every project (also older hosts); `[]` means the host shared
 * no association this principal may see, which is not "All projects". Ids this
 * client cannot resolve are counted, never printed.
 */
export function streamAppProjectScope(
  projectIds: readonly string[] | undefined,
  projects: readonly StreamAppProjectOption[],
): StreamAppProjectScope {
  if (projectIds === undefined) return { kind: "all" };
  if (projectIds.length === 0) return { kind: "hidden" };
  const names: string[] = [];
  let unavailable = 0;
  for (const id of projectIds) {
    const label = projects.find((project) => project.id === id)?.label;
    if (label) names.push(label);
    else unavailable += 1;
  }
  return { kind: "selected", names, unavailable };
}

const VISIBLE_NAMES = 2;
const MutedFolder = withUnistyles(Folder, (theme) => ({ color: theme.colors.foregroundMuted }));

export interface StreamAppProjectScopeText {
  /** Visible names or scope; may truncate. */
  primary: string;
  /** Never-truncated remainder such as "+2 more". */
  extra: string;
  /** Complete wording for assistive technology. */
  spoken: string;
}

export function useStreamAppProjectScopeText(
  projectIds: readonly string[] | undefined,
  projects: readonly StreamAppProjectOption[],
): StreamAppProjectScopeText {
  const { t } = useTranslation();
  return useMemo(() => {
    const scope = streamAppProjectScope(projectIds, projects);
    if (scope.kind === "all") {
      const all = t("settings.host.remoteDesktop.apps.allProjects");
      return { primary: all, extra: "", spoken: all };
    }
    if (scope.kind === "hidden") {
      const other = t("settings.host.remoteDesktop.apps.scopeOtherProjects");
      return { primary: other, extra: "", spoken: other };
    }
    const unavailable =
      scope.unavailable > 0
        ? t("settings.host.remoteDesktop.apps.scopeUnavailable", { count: scope.unavailable })
        : "";
    if (scope.names.length === 0) return { primary: unavailable, extra: "", spoken: unavailable };
    const more = scope.names.length - VISIBLE_NAMES;
    const parts = [
      more > 0 ? t("settings.host.remoteDesktop.apps.scopeMore", { count: more }) : "",
      unavailable,
    ]
      .filter(Boolean)
      .join(" · ");
    // "+N more" reads as a continuation; an unavailable count needs a separator.
    const extra = more > 0 || !parts ? parts : `· ${parts}`;
    return {
      primary: scope.names.slice(0, VISIBLE_NAMES).join(", "),
      extra,
      spoken: [scope.names.join(", "), unavailable].filter(Boolean).join(", "),
    };
  }, [projectIds, projects, t]);
}

/** One quiet metadata line naming where a saved app appears. */
export function StreamAppProjectScopeLine({
  projectIds,
  projects,
  testID,
}: {
  projectIds: readonly string[] | undefined;
  projects: readonly StreamAppProjectOption[];
  testID?: string;
}) {
  const { t } = useTranslation();
  const { primary, extra, spoken } = useStreamAppProjectScopeText(projectIds, projects);
  return (
    <View
      style={styles.line}
      accessible
      accessibilityLabel={t("settings.host.remoteDesktop.apps.scopeLabel", { scope: spoken })}
      testID={testID}
    >
      <View style={styles.icon}>
        <MutedFolder size={12} />
      </View>
      <Text style={styles.primary} numberOfLines={1} ellipsizeMode="tail">
        {primary}
      </Text>
      {extra ? <Text style={styles.extra}>{extra}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    minWidth: 0,
  },
  icon: { flexShrink: 0 },
  primary: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  extra: {
    flexShrink: 0,
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
}));
