import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { HostRemoteAccess } from "@getpaseo/protocol/messages";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { OwnerOnlyAccess } from "@/components/settings/owner-only-access";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";

// `agentDesktopControl` has its own row beside Remote Desktop: it has no role threshold.
type Capability = Exclude<keyof HostRemoteAccess, "wake" | "agentDesktopControl">;
// The Developer access level is retired (owner decision 2026-11-16): only Owner remains as a
// threshold. COMPAT(developerRole): a stored "developer" or "viewer" threshold is read as
// Owner-only (never widened) and rewritten as "owner" on the next save; remove after 2027-05-16.
type Role = "owner";
function roleLabel(_role: Role): string {
  return "Full Access";
}
const orchestrationHelp =
  "An agent on another connected computer can hand parts of its task to this computer, then start, check on and stop agents here. Approved projects only. People you've connected can always work here directly; this only affects agents.";
const details: Record<Capability, { title: string; hint: string; allowLabel?: string }> = {
  shareApp: {
    title: "Share app",
    hint: "Choose who can create app invitations.",
  },
  publish: {
    title: "Publish",
    hint: "Choose who can edit publishing setup and publish apps. Only people with Full Access can change this permission.",
  },
  desktop: {
    title: "Native desktop",
    hint: "Choose who can view this computer's screen. Control has a separate permission below. Viewers can only use shared apps.",
  },
  desktopControl: {
    title: "Desktop control",
    hint: "Choose who can send keyboard, mouse and touch input. Viewing permission is also required. Turn this off for view-only access.",
  },
  models: {
    title: "Models from this computer",
    hint: "Allow another connected computer to use eligible models here. Keys stay on this computer.",
  },
  files: {
    title: "Cross-computer file sharing",
    hint: "Allow another connected computer to send files here. Files are saved in this computer's Downloads folder and never overwrite an existing file.",
    allowLabel: "Allow cross-computer file sharing",
  },
  orchestration: {
    title: "Cross-computer tasks",
    hint: orchestrationHelp,
  },
};

/**
 * The models screen owns the surrounding explanation, so the same control reads
 * as one row inside "Share this computer's models" instead of repeating the
 * whole remote-access section. Only the presentation changes; the rows, the save
 * path and the permission checks are identical.
 */
const sharingModelsVariant = {
  title: "Let other computers use models on this computer",
  hint: "Keys stay on this computer.",
  accessibilityLabel: "Let other computers use models on this computer",
  whoLabel: "Who can use them",
} as const;

function SharingModelsRow({
  enabled,
  state,
  accessHint,
  onEnabledChange,
  disabled,
}: {
  enabled: boolean;
  disabled: boolean;
  state: string | null;
  accessHint: string | null;
  onEnabledChange(value: boolean): void;
}) {
  return (
    <View style={[settingsStyles.row, styles.sharingRow]} testID="host-remote-access-models">
      <View style={styles.sharingSwitchRow}>
        <Text style={[settingsStyles.rowTitle, styles.sharingTitle]}>
          {sharingModelsVariant.title}
        </Text>
        <Switch
          value={enabled}
          disabled={disabled}
          onValueChange={onEnabledChange}
          accessibilityLabel={sharingModelsVariant.accessibilityLabel}
          testID="host-remote-access-enabled-models"
        />
      </View>
      <Text style={settingsStyles.rowHint}>{sharingModelsVariant.hint}</Text>
      {state ? <Text style={settingsStyles.rowHint}>{state}</Text> : null}
      {accessHint ? <Text style={settingsStyles.rowHint}>{accessHint}</Text> : null}
      {enabled ? <OwnerOnlyAccess testID="host-remote-access-owner-only-models" /> : null}
    </View>
  );
}

function policyStatus(
  connected: boolean,
  supported: boolean,
  config: ReturnType<typeof useDaemonConfig>["config"],
  isLoading: boolean,
): string | null {
  if (!connected) return "This computer is offline. Reconnect to view or change its access.";
  if (!supported)
    return "This computer uses an older version. Update it to set remote access here; its existing access rules still apply.";
  if (!config)
    return isLoading
      ? "Loading this computer's access settings…"
      : "Access settings are unavailable. Reconnect and try again.";
  return null;
}

function accessStatus(input: {
  connected: boolean;
  supported: boolean;
  canManage: boolean;
  compact: boolean;
  hasConfig: boolean;
  isLoading: boolean;
}): string | null {
  if (!input.connected) return "This computer is offline. Reconnect to view or change its access.";
  if (!input.supported)
    return "This computer uses an older version. Update it to set remote access here; its existing access rules still apply.";
  if (!input.canManage && !input.compact)
    return "Only people with Full Access on this computer can change remote access.";
  if (!input.hasConfig)
    return input.isLoading
      ? "Loading this computer's access settings…"
      : "Access settings are unavailable. Reconnect and try again.";
  return null;
}

function needsAppActionUpdate(
  connected: boolean,
  supported: boolean,
  appActionSupported: boolean,
  capabilities: readonly Capability[],
): boolean {
  return (
    connected &&
    supported &&
    !appActionSupported &&
    capabilities.some((capability) => capability === "shareApp" || capability === "publish")
  );
}

export function HostRemoteAccessPolicy({
  serverId,
  hostLabel,
  capabilities,
  variant = "default",
}: {
  serverId: string;
  hostLabel: string;
  capabilities: readonly Capability[];
  /**
   * `models-sharing` renders the same capability rows as a card inside the
   * models section, without its own "Remote access" section header. It is for
   * the models capability only: the models screen owns that section's heading
   * and the "Who can use them" explanation.
   */
  variant?: "default" | "models-sharing" | "remote-desktop" | "orchestration";
}) {
  return (
    <HostRemoteAccessPolicyForHost
      key={serverId}
      serverId={serverId}
      hostLabel={hostLabel}
      capabilities={capabilities}
      variant={variant}
    />
  );
}

function HostRemoteAccessPolicyForHost({
  serverId,
  hostLabel,
  capabilities,
  variant,
}: {
  serverId: string;
  hostLabel: string;
  capabilities: readonly Capability[];
  variant: "default" | "models-sharing" | "remote-desktop" | "orchestration";
}) {
  const sharedModels = variant === "models-sharing";
  const remoteDesktop = variant === "remote-desktop";
  const orchestration = variant === "orchestration";
  const compact = remoteDesktop || orchestration;

  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "hostRemoteAccessPolicy");
  const appActionSupported = useHostFeature(serverId, "appActionPolicy");
  const controlPolicySupported = useHostFeature(serverId, "desktopControlPolicy");
  const fileTransferSupported = useHostFeature(serverId, "fileTransfer");
  const permissions = useSessionStore((state) => state.sessions[serverId]?.serverInfo?.permissions);
  const canManage = permissions?.includes("daemon.manage") === true;
  let accessHint: string | null = null;
  if (!canManage)
    accessHint = permissions
      ? "Only people with Full Access on this computer can change remote access."
      : "Access permissions are unavailable. Reconnect and try again.";
  const { config, isLoading, patchConfig } = useDaemonConfig(serverId);
  const [saving, setSaving] = useState<Capability | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = useCallback(
    async (capability: Capability, enabled: boolean, minimumRole: Role) => {
      if (!connected || !supported || !canManage || !config || saving) return;
      setSaving(capability);
      setError(null);
      try {
        const result = await patchConfig({
          features: { remoteAccess: { [capability]: { enabled, minimumRole } } },
        });
        const echoed = result?.features?.remoteAccess?.[capability];
        if (echoed?.enabled !== enabled || echoed.minimumRole !== minimumRole)
          throw new Error("Host did not save access policy");
      } catch {
        setError(
          `Could not save ${details[capability].title.toLowerCase()} access. Reconnect and try again.`,
        );
      } finally {
        setSaving(null);
      }
    },
    [canManage, config, connected, patchConfig, saving, supported],
  );

  const status = sharedModels
    ? policyStatus(connected, supported, config, isLoading)
    : accessStatus({
        connected,
        supported,
        canManage,
        compact,
        hasConfig: !!config,
        isLoading,
      });

  const needsUpdateNote = needsAppActionUpdate(
    connected,
    supported,
    appActionSupported,
    capabilities,
  );
  const controlUpdateNote =
    connected && supported && !controlPolicySupported && capabilities.includes("desktop");
  // The first default-variant row sits directly under the card edge unless a
  // status, update or error note above it needs the divider.
  const hasLeadingRow = !!status || needsUpdateNote || !!error || controlUpdateNote;

  const content = (
    <>
      {status ? (
        <View style={[settingsStyles.row, sharedModels ? settingsStyles.rowBorder : null]}>
          <Text style={settingsStyles.rowHint}>{status}</Text>
        </View>
      ) : null}
      {needsUpdateNote ? (
        <View style={settingsStyles.row}>
          <Text style={settingsStyles.rowHint}>
            Update this computer to set Share app and Publish permissions here. Its existing access
            rules still apply.
          </Text>
        </View>
      ) : null}
      {error ? (
        <View
          style={[settingsStyles.row, settingsStyles.rowBorder, styles.errorRow]}
          testID="host-remote-access-error"
        >
          <Text style={settingsStyles.rowError}>{error}</Text>
        </View>
      ) : null}
      {controlUpdateNote ? (
        <View style={settingsStyles.row}>
          <Text style={settingsStyles.rowHint}>
            Update this computer to set a separate screen control permission. Its existing access
            rules still apply.
          </Text>
        </View>
      ) : null}
      {connected && supported && config
        ? capabilities
            .flatMap((capability) =>
              capability === "desktop" && !capabilities.includes("desktopControl")
                ? [capability, "desktopControl" as const]
                : [capability],
            )
            .filter(
              (capability) =>
                (controlPolicySupported || capability !== "desktopControl") &&
                (appActionSupported || (capability !== "shareApp" && capability !== "publish")) &&
                (fileTransferSupported || capability !== "files"),
            )
            .map((capability, index) => (
              <RemoteAccessCapabilityRow
                key={capability}
                topBorder={compact || sharedModels || hasLeadingRow || index > 0}
                capability={capability}
                saved={
                  config.features?.remoteAccess?.[capability] ??
                  (capability === "desktopControl"
                    ? config.features?.remoteAccess?.desktop
                    : undefined)
                }
                peerCoordination={config.features?.peerCoordination}
                sharedModels={sharedModels}
                compact={compact}
                orchestration={orchestration}
                canManage={canManage}
                accessHint={accessHint}
                saving={saving !== null}
                onSave={save}
              />
            ))
        : null}
    </>
  );

  return renderPolicyFrame(variant, hostLabel, content);
}

function renderPolicyFrame(
  variant: "default" | "models-sharing" | "remote-desktop" | "orchestration",
  hostLabel: string,
  content: ReactNode,
): ReactNode {
  const remoteDesktop = variant === "remote-desktop";
  const orchestration = variant === "orchestration";
  const sharedModels = variant === "models-sharing";
  if (remoteDesktop) return <View testID="host-remote-access-card">{content}</View>;
  if (orchestration)
    return (
      <SettingsSection title="Cross-computer tasks" testID="host-remote-access-policy">
        <View style={settingsStyles.card} testID="host-remote-access-card">
          {content}
        </View>
      </SettingsSection>
    );
  const card = (
    <View style={settingsStyles.card} testID={sharedModels ? undefined : "host-remote-access-card"}>
      {content}
    </View>
  );
  if (sharedModels) return card;
  return (
    <SettingsSection
      title="Remote access"
      info={`Access offered by ${hostLabel}. Full Access includes verified connections to the same account. Viewers can only use shared apps.`}
      testID="host-remote-access-policy"
    >
      {card}
    </SettingsSection>
  );
}

/**
 * What the row says about where its value came from, or nothing when the switch
 * and the segmented control already say it. An absent setting is always
 * described rather than written, so the owner can see which rule is in force.
 */
function describePolicyState(input: {
  capability: Capability;
  saved: HostRemoteAccess[Capability] | undefined;
  enabled: boolean;
  role: Role;
  peerCoordination: boolean | undefined;
}): string | null {
  const { capability, saved, enabled, role, peerCoordination } = input;
  // The switch and role control already convey each explicit policy in every variant.
  if (saved) return null;
  const threshold = enabled ? `${roleLabel(role)} or higher` : "off";
  if (capability !== "orchestration") return `Using existing access rules · ${threshold}`;
  return peerCoordination === undefined
    ? `Default access for approved projects · ${threshold}`
    : `Using saved peer preference · ${threshold}`;
}

function resolvePolicyRole(
  _savedRole: NonNullable<HostRemoteAccess[Capability]>["minimumRole"] | undefined,
): Role {
  return "owner";
}

/** One capability's row: its title, the state it inherited, and its two controls. */
function RemoteAccessCapabilityRow({
  capability,
  topBorder,
  saved,
  peerCoordination,
  sharedModels,
  compact,
  orchestration,
  canManage,
  accessHint,
  saving,
  onSave,
}: {
  capability: Capability;
  topBorder: boolean;
  saved: HostRemoteAccess[Capability] | undefined;
  peerCoordination: boolean | undefined;
  sharedModels: boolean;
  compact: boolean;
  orchestration: boolean;
  canManage: boolean;
  accessHint: string | null;
  saving: boolean;
  onSave: (capability: Capability, enabled: boolean, minimumRole: Role) => Promise<void>;
}) {
  // Current hosts default tasks on; an explicit legacy preference remains a fallback.
  const enabled =
    saved?.enabled ??
    (capability === "orchestration" ? (peerCoordination ?? true) : capability !== "files");
  // Legacy Viewer/Developer thresholds read as Owner-only without a write on read.
  const savedRole = saved?.minimumRole;
  const role = resolvePolicyRole(savedRole);
  const disabled = !canManage || saving;
  const isSharedModels = sharedModels && capability === "models";
  const handleEnabled = useCallback(
    (value: boolean) => void onSave(capability, value, role),
    [capability, onSave, role],
  );
  const state = describePolicyState({
    capability,
    saved,
    enabled,
    role,
    peerCoordination,
  });
  const ownerOnlyNote = useMemo(
    () => <OwnerOnlyAccess testID={`host-remote-access-owner-only-${capability}`} />,
    [capability],
  );
  if (isSharedModels)
    return (
      <SharingModelsRow
        enabled={enabled}
        disabled={disabled}
        state={state}
        accessHint={accessHint}
        onEnabledChange={handleEnabled}
      />
    );
  if (compact) {
    return (
      <CompactPolicyRow
        capability={capability}
        enabled={enabled}
        disabled={disabled}
        onValueChange={handleEnabled}
        state={state}
        canManage={canManage}
        orchestration={orchestration}
        ownerOnlyNote={ownerOnlyNote}
      />
    );
  }
  return (
    <View
      style={[settingsStyles.row, topBorder ? settingsStyles.rowBorder : null]}
      testID={`host-remote-access-${capability}`}
    >
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{details[capability].title}</Text>
        <Text style={settingsStyles.rowHint}>{details[capability].hint}</Text>
        {state ? <Text style={settingsStyles.rowHint}>{state}</Text> : null}
        {ownerOnlyNote}
        {accessHint ? <Text style={settingsStyles.rowHint}>{accessHint}</Text> : null}
      </View>
      <Switch
        value={enabled}
        disabled={disabled}
        onValueChange={handleEnabled}
        accessibilityLabel={
          details[capability].allowLabel ??
          `Allow ${details[capability].title.toLowerCase()} from connected computers`
        }
        testID={`host-remote-access-enabled-${capability}`}
      />
    </View>
  );
}

function CompactPolicyRow({
  capability,
  enabled,
  disabled,
  onValueChange,
  state,
  canManage,
  orchestration,
  ownerOnlyNote,
}: {
  capability: Capability;
  enabled: boolean;
  disabled: boolean;
  onValueChange: (value: boolean) => void;
  state: string | null;
  canManage: boolean;
  orchestration: boolean;
  ownerOnlyNote: ReactNode;
}) {
  let label = capability === "desktopControl" ? "Allow remote control" : "Allow remote viewing";
  if (orchestration) {
    label = "Let remote agents split up work and run agents on this computer";
  }
  return (
    <View
      style={[settingsStyles.row, settingsStyles.rowBorder, styles.desktopPolicy]}
      testID={`host-remote-access-${capability}`}
    >
      <View style={styles.desktopSwitchRow}>
        <Text style={[settingsStyles.rowTitle, styles.desktopSwitchLabel]}>{label}</Text>
        <Switch
          value={enabled}
          disabled={disabled}
          onValueChange={onValueChange}
          accessibilityLabel={label}
          testID={`host-remote-access-enabled-${capability}`}
        />
      </View>
      {orchestration ? <Text style={settingsStyles.rowHint}>{orchestrationHelp}</Text> : null}
      {capability === "desktopControl" ? (
        <Text style={settingsStyles.rowHint}>{details.desktopControl.hint}</Text>
      ) : null}
      {ownerOnlyNote}
      {state ? <Text style={settingsStyles.rowHint}>{state}</Text> : null}
      {!canManage ? (
        <Text style={settingsStyles.rowHint}>
          {"Only people with Full Access can change this."}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  sharingRow: { flexDirection: "column", alignItems: "stretch", gap: theme.spacing[2] },
  sharingSwitchRow: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    gap: theme.spacing[3],
  },
  sharingTitle: { flexShrink: 1 },
  errorRow: { marginRight: theme.spacing[3] },
  desktopPolicy: { flexDirection: "column", alignItems: "stretch", gap: theme.spacing[2] },
  desktopSwitchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  desktopSwitchLabel: { flexShrink: 1 },
}));
