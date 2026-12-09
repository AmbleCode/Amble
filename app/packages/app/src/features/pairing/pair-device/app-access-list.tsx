import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { AppWindow, Package, Smartphone } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { ProjectIconView } from "@/components/project-icon-view";
import { SettingsCard } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { StatusBadge } from "@/components/ui/status-badge";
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
import { ShareAppButton } from "./share-app";

const ThemedAppWindow = withUnistyles(AppWindow);
const ThemedPackage = withUnistyles(Package);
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

/** Every shareable app, grouped by project and workspace, with who has access shown on the app. */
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
      </View>
      {project.workspaces.map((workspace) => (
        <View key={workspace.key}>
          {workspace.name ? (
            <Text accessibilityRole="header" style={styles.workspaceName}>
              {workspace.name}
            </Text>
          ) : null}
          {workspace.apps.map((app) => (
            <AppRow key={app.key} serverId={serverId} app={app} busy={busy} onRevoke={onRevoke} />
          ))}
        </View>
      ))}
    </SettingsCard>
  );
}

function StatusPill({ status }: { status: AppStatus }) {
  if (!status) return null;
  const badge = STATUS_BADGES[status];
  return <StatusBadge size="xs" label={badge.label} variant={badge.variant} />;
}

function AppRow({
  serverId,
  app,
  busy,
  onRevoke,
}: {
  serverId: string;
  app: AppAccessApp;
  busy: boolean;
  onRevoke: Revoke;
}) {
  const { target, context } = app;
  const detail = appDetail(app);
  const Glyph = target.publishedBuild ? ThemedPackage : ThemedAppWindow;
  const identity = `${target.workspaceId}-${target.scriptName}`;
  return (
    <View testID={`remote-app-access-app-${identity}`}>
      <View style={styles.appRow}>
        <View style={styles.leading} aria-hidden>
          <View style={styles.tile}>
            <Glyph size={ICON_SIZE.sm} uniProps={mutedIconColorMapping} />
          </View>
        </View>
        <View style={styles.column}>
          <View style={styles.titleLine}>
            <Text style={settingsStyles.rowTitle}>{target.title}</Text>
            <StatusPill status={app.status} />
          </View>
          {detail ? <Text style={styles.detail}>{detail}</Text> : null}
        </View>
        {target.available ? (
          <ShareAppButton
            serverId={serverId}
            workspaceId={target.workspaceId}
            scriptName={target.scriptName}
            label="Share"
            accessibilityLabel={`Share ${target.title}${context ? `, ${context}` : ""}`}
            compact
          />
        ) : null}
      </View>
      {app.devices.length ? (
        <View
          style={styles.devices}
          accessibilityLabel={`Devices with access to ${target.title}`}
          testID={`remote-app-access-devices-${identity}`}
        >
          {app.devices.map((device) => (
            <DeviceRow
              key={device.id}
              device={device}
              appName={target.title}
              busy={busy}
              onRevoke={onRevoke}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function DeviceRow({
  device,
  appName,
  detail,
  busy,
  onRevoke,
}: {
  device: AppAccessDevice;
  /** The app's visible title, for the control's accessible name. */
  appName: string;
  /** Which app this is, for a grant shown away from its app row. */
  detail?: string;
  busy: boolean;
  onRevoke: Revoke;
}) {
  const revoke = useCallback(() => {
    void onRevoke(device.id, device.label);
  }, [device, onRevoke]);
  const seen = deviceSeen(device);
  return (
    <View style={styles.deviceRow} testID={`remote-app-access-device-${device.id}`}>
      <View style={styles.deviceGlyph} aria-hidden>
        <ThemedSmartphone size={ICON_SIZE.sm} uniProps={mutedIconColorMapping} />
      </View>
      <View style={styles.column}>
        <View style={styles.titleLine}>
          <Text style={styles.deviceName}>{device.label}</Text>
          {device.desktopAccess ? (
            <StatusBadge size="xs" label="Desktop access" variant="warning" />
          ) : null}
        </View>
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}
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
        <View key={device.id} style={styles.otherRow}>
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
  workspaceName: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[3],
    paddingBottom: theme.spacing[1],
  },
  appRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[2],
  },
  tile: {
    width: theme.spacing[8],
    height: theme.spacing[8],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface3,
    alignItems: "center",
    justifyContent: "center",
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
  // Starts on the app title's rail: card inset, then the leading column and its gap.
  devices: {
    paddingLeft: theme.spacing[4] + theme.spacing[8] + theme.spacing[3],
    paddingRight: theme.spacing[4],
    paddingBottom: theme.spacing[2],
    gap: theme.spacing[1],
  },
  deviceRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  deviceGlyph: { width: ICON_SIZE.sm, alignItems: "center" },
  deviceName: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  otherHeader: { paddingHorizontal: theme.spacing[4], paddingVertical: theme.spacing[3] },
  otherRow: { paddingHorizontal: theme.spacing[4], paddingVertical: theme.spacing[2] },
}));
