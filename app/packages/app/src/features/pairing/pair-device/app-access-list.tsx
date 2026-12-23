import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Share2 from "lucide-react-native/icons/share-2";
import Smartphone from "lucide-react-native/icons/smartphone";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { ProjectIconView } from "@/components/project-icon-view";
import { SettingsCard } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { StatusBadge } from "@/components/ui/status-badge";
import { isWeb } from "@/constants/platform";
import { useProjectIcons } from "@/projects/icons";
import { settingsStyles } from "@/styles/settings";
import { ICON_SIZE } from "@/styles/theme";
import { projectIconPlaceholderLabelFromDisplayName } from "@/utils/project-display-name";
import { formatTimeAgo } from "@/utils/time";
import type {
  AppAccessApp,
  AppAccessDevice,
  AppAccessGroups,
  AppAccessProject,
  AppStatus,
} from "./app-access-model";
import { useShareAppSheet } from "./share-app";

const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedShare2 = withUnistyles(Share2);
const ThemedSmartphone = withUnistyles(Smartphone);

const PROJECT_ICON_SIZE = 24;

type Revoke = (deviceId: string, label: string) => Promise<void>;

interface ListProps {
  serverId: string;
  groups: AppAccessGroups;
  busy: boolean;
  onRevoke: Revoke;
}

function plural(count: number, one: string): string {
  return `${count} ${count === 1 ? one : `${one}s`}`;
}

function projectSummary(project: AppAccessProject): string {
  const access = project.deviceCount
    ? plural(project.deviceCount, "access grant")
    : "No devices have access";
  return `${plural(project.appCount, "app")} · ${access}`;
}

const STATUS_BADGES = {
  running: { label: "Running", variant: "success" },
  notResponding: { label: "Not responding", variant: "warning" },
  unavailable: { label: "Unavailable", variant: "warning" },
} as const;

function appDetail(app: AppAccessApp): string {
  const { target } = app;
  const parts: string[] = [];
  if (target.scriptName !== target.title) parts.push(target.scriptName);
  if (target.publishedBuild) {
    const createdAt = target.buildVersion?.createdAt;
    parts.push(
      createdAt ? `Published build, ${formatTimeAgo(new Date(createdAt))}` : "Published build",
    );
  }
  return parts.join(" · ");
}

function deviceSeen(device: AppAccessDevice): string {
  if (device.lastSeenAt) return `Last seen ${formatTimeAgo(new Date(device.lastSeenAt))}`;
  if (device.pairedAt) return `Added ${formatTimeAgo(new Date(device.pairedAt))}`;
  return "";
}

/** One card per project: who has access, to which app, and one action to share another. */
export function AppAccessList({ serverId, groups, busy, onRevoke }: ListProps) {
  const targets = useMemo(
    () =>
      groups.projects
        .filter((project) => project.projectId)
        .map((project) => ({
          serverId,
          projectId: project.projectId,
          iconWorkingDir: project.rootPath,
          projectViewKey: project.colorKey,
        })),
    [groups.projects, serverId],
  );
  const icons = useProjectIcons({ projects: targets });
  return (
    <>
      {groups.projects.map((project) => (
        <ProjectCard
          key={project.key}
          serverId={serverId}
          project={project}
          icon={icons.get(project.colorKey) ?? null}
          busy={busy}
          onRevoke={onRevoke}
        />
      ))}
    </>
  );
}

interface ProjectApp {
  app: AppAccessApp;
  /** Empty when the project has one workspace, where naming it tells nothing apart. */
  workspaceName: string;
}

function projectApps(project: AppAccessProject): ProjectApp[] {
  const named = project.workspaces.length > 1;
  return project.workspaces.flatMap((workspace) =>
    workspace.apps.map((app) => ({ app, workspaceName: named ? workspace.name : "" })),
  );
}

/** One project: a single share action, then the devices that hold access and what each can open. */
function ProjectCard({
  serverId,
  project,
  icon,
  busy,
  onRevoke,
}: {
  serverId: string;
  project: AppAccessProject;
  icon: string | null;
  busy: boolean;
  onRevoke: Revoke;
}) {
  const name = project.name || "Other apps";
  const label = projectIconPlaceholderLabelFromDisplayName(name);
  const apps = useMemo(() => projectApps(project), [project]);
  const devices = apps
    .flatMap((entry) => entry.app.devices.map((device) => ({ device, ...entry })))
    .sort((left, right) => left.device.label.localeCompare(right.device.label));
  return (
    <SettingsCard testID={`remote-app-access-project-${project.key}`}>
      <View style={styles.projectHeader}>
        <View style={styles.leading} aria-hidden>
          <ProjectIconView
            iconDataUri={icon}
            initial={label.charAt(0).toUpperCase()}
            projectViewKey={project.colorKey}
            size={PROJECT_ICON_SIZE}
            textStyle={styles.projectInitial}
          />
        </View>
        <View style={styles.column}>
          <Text accessibilityRole="header" style={styles.projectName}>
            {name}
          </Text>
          <Text style={styles.detail}>{projectSummary(project)}</Text>
        </View>
        <ProjectShare serverId={serverId} projectName={name} apps={apps} />
      </View>
      {devices.map(({ device, app, workspaceName }) => (
        <View key={device.id} style={[styles.deviceItem, settingsStyles.rowBorder]}>
          <DeviceRow
            device={device}
            appName={app.target.title}
            detail={["Can open " + app.target.title, workspaceName].filter(Boolean).join(" · ")}
            status={app.status}
            busy={busy}
            onRevoke={onRevoke}
          />
        </View>
      ))}
    </SettingsCard>
  );
}

function choiceDetail({ app, workspaceName }: ProjectApp): string {
  const status = app.status ? STATUS_BADGES[app.status].label : "";
  return [workspaceName, appDetail(app), status].filter(Boolean).join(" · ");
}

/**
 * One invitation covers one app, so a project's share asks which app first and then runs the
 * ordinary share sheet for it. Nothing is picked until the person picks it.
 */
function ProjectShare({
  serverId,
  projectName,
  apps,
}: {
  serverId: string;
  projectName: string;
  apps: ProjectApp[];
}) {
  const [picked, setPicked] = useState("");
  const [request, setRequest] = useState(0);
  const handled = useRef(0);
  const current =
    apps.find((entry) => entry.app.key === picked) ??
    apps.find((entry) => entry.app.target.available) ??
    apps[0];
  const { canShare, openSheet, sheet } = useShareAppSheet({
    serverId,
    workspaceId: current.app.target.workspaceId,
    scriptName: current.app.target.scriptName,
  });
  const pick = useCallback((key: string) => {
    setPicked(key);
    setRequest((value) => value + 1);
  }, []);
  // Runs after the sheet's own reset for a newly picked app, so the sheet opens on that app.
  useEffect(() => {
    if (request === handled.current) return;
    handled.current = request;
    openSheet();
  }, [openSheet, request]);
  const only = apps.length === 1 ? apps[0] : null;
  const pickOnly = useCallback(() => {
    if (only) pick(only.app.key);
  }, [only, pick]);

  if (!canShare) return null;
  let action = null;
  if (only) {
    action = only.app.target.available ? (
      <Button
        variant="outline"
        size="sm"
        leftIcon={Share2}
        onPress={pickOnly}
        accessibilityLabel={`Share ${only.app.target.title}, ${only.app.context}`}
      >
        Share
      </Button>
    ) : null;
  } else if (apps.some((entry) => entry.app.target.available)) {
    action = (
      <DropdownMenu compactMode={isWeb ? "popover" : "sheet"}>
        <DropdownMenuTrigger
          accessibilityRole="button"
          accessibilityLabel={`Share an app from ${projectName}`}
          style={shareTriggerStyle}
        >
          <ThemedShare2 size={ICON_SIZE.sm} uniProps={mutedIconColorMapping} />
          <Text style={styles.shareText}>Share</Text>
          <ThemedChevronDown size={ICON_SIZE.sm} uniProps={mutedIconColorMapping} />
        </DropdownMenuTrigger>
        <DropdownMenuContent width={320} scrollable sheetTitle="Choose an app to share">
          <DropdownMenuLabel>Choose an app to share</DropdownMenuLabel>
          {apps.map((entry) => (
            <ShareChoice key={entry.app.key} entry={entry} onPick={pick} />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
  return (
    <>
      {action}
      {sheet}
    </>
  );
}

function ShareChoice({ entry, onPick }: { entry: ProjectApp; onPick: (key: string) => void }) {
  const select = useCallback(() => onPick(entry.app.key), [entry.app.key, onPick]);
  return (
    <DropdownMenuItem
      testID={`remote-app-access-share-${entry.app.target.workspaceId}-${entry.app.target.scriptName}`}
      description={choiceDetail(entry) || undefined}
      disabled={!entry.app.target.available}
      onSelect={select}
    >
      {entry.app.target.title}
    </DropdownMenuItem>
  );
}

function DeviceRow({
  device,
  appName,
  detail,
  status = null,
  busy,
  onRevoke,
}: {
  device: AppAccessDevice;
  /** The app's visible title, for the control's accessible name. */
  appName: string;
  /** Which app this device can open. */
  detail: string;
  status?: AppStatus;
  busy: boolean;
  onRevoke: Revoke;
}) {
  const revoke = useCallback(() => {
    void onRevoke(device.id, device.label);
  }, [device, onRevoke]);
  const seen = deviceSeen(device);
  const badge = status && status !== "running" ? STATUS_BADGES[status] : null;
  return (
    <View style={styles.deviceRow} testID={`remote-app-access-device-${device.id}`}>
      <View style={styles.leading} aria-hidden>
        <ThemedSmartphone size={ICON_SIZE.sm} uniProps={mutedIconColorMapping} />
      </View>
      <View style={styles.column}>
        <View style={styles.titleLine}>
          <Text style={settingsStyles.rowTitle}>{device.label}</Text>
          {device.desktopAccess ? (
            <StatusBadge size="xs" label="Desktop access" variant="warning" />
          ) : null}
          {badge ? <StatusBadge size="xs" label={badge.label} variant={badge.variant} /> : null}
        </View>
        <Text style={styles.detail}>{detail}</Text>
        {seen ? <Text style={styles.detail}>{seen}</Text> : null}
      </View>
      <Button
        variant="ghost"
        size="sm"
        onPress={revoke}
        disabled={busy}
        accessibilityLabel={`Revoke app access for ${device.label}, ${appName}`}
      >
        Revoke
      </Button>
    </View>
  );
}

/** Grants for apps the host no longer lists as shareable; revocation must still be reachable. */
export function OtherAppAccess({
  devices,
  busy,
  onRevoke,
}: {
  devices: AppAccessGroups["otherDevices"];
  busy: boolean;
  onRevoke: Revoke;
}) {
  if (!devices.length) return null;
  return (
    <SettingsCard testID="remote-app-access-other-devices">
      <View style={styles.otherHeader}>
        <Text accessibilityRole="header" style={styles.projectName}>
          Access to apps not listed here
        </Text>
      </View>
      {devices.map(({ device, context }) => (
        <View key={device.id} style={[styles.deviceItem, settingsStyles.rowBorder]}>
          <DeviceRow
            device={device}
            appName={context}
            detail={context}
            busy={busy}
            onRevoke={onRevoke}
          />
        </View>
      ))}
    </SettingsCard>
  );
}

const styles = StyleSheet.create((theme) => ({
  projectHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
  // One leading column for the project mark and every app tile, so titles share a rail.
  leading: { width: theme.spacing[8], alignItems: "center" },
  column: { flex: 1, minWidth: 0 },
  projectInitial: { color: theme.colors.palette.white, fontSize: theme.fontSize.sm },
  projectName: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  titleLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: theme.spacing[2],
    rowGap: theme.spacing[1],
  },
  detail: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  shareTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    minHeight: CONTROL_HEIGHTS.sm,
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  shareTriggerActive: { backgroundColor: theme.colors.surface2 },
  shareText: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  deviceItem: { paddingHorizontal: theme.spacing[4], paddingVertical: theme.spacing[2] },
  deviceRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  otherHeader: { paddingHorizontal: theme.spacing[4], paddingVertical: theme.spacing[3] },
}));

const shareTriggerStyle = ({
  pressed,
  hovered = false,
}: PressableStateCallbackType & { hovered?: boolean }) => [
  styles.shareTrigger,
  (hovered || pressed) && styles.shareTriggerActive,
];
