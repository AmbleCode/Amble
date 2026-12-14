// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Pencil } from "lucide-react-native";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import { AdaptiveRenameModal } from "@/components/rename-modal";
import { WorkspaceMetaRow } from "@/components/sidebar/workspace-meta-row";
import { useToast } from "@/contexts/toast-context";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import {
  HOST_BADGE_DISPLAYS,
  HOST_COLORS,
  HOST_ICONS,
  normalizeDetectedHostIcon,
  resolveHostBadgeDisplay,
  resolveHostBadgeLabel,
  resolveHostIcon,
  type HostBadgeDisplay,
  type HostColor,
  type HostIcon,
} from "@/hosts/appearance";
import {
  ambleHostPlatformIcon,
  asStoredHostIcon,
} from "@/features/host-presence/hosts/icons/index";
import { HostIconGlyph } from "@/hosts/host-icon-glyph";
import { useLocalDaemonServerIdState } from "@/hooks/use-is-local-daemon";
import { useHostRename } from "@/features/host-presence/hosts";
import { useHostMutations, useHosts } from "@/runtime/host-runtime";
import { useSidebarMetaPreferences } from "@/components/sidebar/display-preferences/model";
import { useSessionStore } from "@/stores/session-store";
import { identityColor } from "@/styles/identity-colors";
import { settingsStyles } from "@/styles/settings";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { hostDisplayName, type HostProfile } from "@/types/host-connection";
import { useHostIconChoices } from "./host-icon-choices";

const ThemedPencil = withUnistyles(Pencil);

const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function HostRenameButton({ host }: { host: HostProfile }) {
  const { t } = useTranslation();
  const [isEditing, setIsEditing] = useState(false);
  // Amble: renames the computer through its daemon config (features/host-presence/hosts/use-host-rename.ts).
  const { handleSubmit, allowUnchangedSubmit } = useHostRename(host);

  const openEditor = useCallback(() => setIsEditing(true), []);
  const closeEditor = useCallback(() => setIsEditing(false), []);

  return (
    <>
      <Pressable
        onPress={openEditor}
        hitSlop={8}
        style={styles.renameButton}
        accessibilityRole="button"
        accessibilityLabel={t("settings.host.daemon.rename.editLabel")}
        testID="host-page-label-edit-button"
      >
        <ThemedPencil size={ICON_SIZE.sm} uniProps={mutedColorMapping} />
      </Pressable>

      <AdaptiveRenameModal
        visible={isEditing}
        title={t("settings.host.daemon.rename.title")}
        initialValue={host.label}
        placeholder={t("settings.host.daemon.rename.placeholder")}
        submitLabel={t("settings.host.daemon.rename.submit")}
        allowUnchangedSubmit={allowUnchangedSubmit}
        onClose={closeEditor}
        onSubmit={handleSubmit}
        testID="host-page-rename-modal"
      />
    </>
  );
}

function colorLabel(t: TFunction, color: HostColor): string {
  return t(`settings.host.appearance.color.options.${color}`);
}

function iconLabel(t: TFunction, icon: HostIcon): string {
  return t(`settings.host.appearance.icon.options.${icon}`);
}

function autoIconLabel(t: TFunction, detectedIcon: HostIcon | null): string {
  if (detectedIcon) {
    return t("settings.host.appearance.icon.autoDetected", {
      icon: iconLabel(t, detectedIcon),
    });
  }
  return t("settings.host.appearance.icon.auto");
}

function badgeDisplayLabel(t: TFunction, display: HostBadgeDisplay): string {
  return t(`settings.host.appearance.badge.options.${display}`);
}

function IconMenuItem({
  icon,
  color,
  selected,
  onChange,
}: {
  icon: HostIcon;
  color: HostColor;
  selected: boolean;
  onChange: (icon: HostIcon | null) => void;
}) {
  const { t } = useTranslation();
  const handleSelect = useCallback(() => onChange(icon), [icon, onChange]);
  const leading = useMemo(
    () => <HostIconGlyph icon={icon} color={color} size={ICON_SIZE.sm} />,
    [color, icon],
  );
  return (
    <DropdownMenuItem selected={selected} onSelect={handleSelect} leading={leading}>
      {iconLabel(t, icon)}
    </DropdownMenuItem>
  );
}

function IconRow({
  host,
  icon,
  detectedIcon,
  resolvedIcon,
  color,
  onChange,
}: {
  host: HostProfile;
  icon: HostIcon | null;
  detectedIcon: HostIcon | null;
  resolvedIcon: HostIcon;
  color: HostColor;
  onChange: (icon: HostIcon | null) => void;
}) {
  const { t } = useTranslation();
  // Amble: OS marks and uploaded images share this row (host-icon-choices.tsx).
  const amble = useHostIconChoices(host, onChange);
  const autoLabel = autoIconLabel(t, detectedIcon);
  const selectedLabel = amble.label ?? (icon ? iconLabel(t, icon) : autoLabel);
  const handleSelectAuto = useCallback(() => onChange(null), [onChange]);
  const triggerLeading = useMemo(
    () => <HostIconGlyph icon={resolvedIcon} color={color} size={ICON_SIZE.sm} />,
    [color, resolvedIcon],
  );
  const autoLeading = useMemo(
    () => <HostIconGlyph icon={detectedIcon ?? "server"} color={color} size={ICON_SIZE.sm} />,
    [color, detectedIcon],
  );
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={[settingsStyles.rowContent, styles.nameLabel]}>
        <Text style={settingsStyles.rowTitle}>{t("settings.host.appearance.icon.label")}</Text>
      </View>
      <View style={styles.iconValue}>
        <DropdownMenu>
          <DropdownTrigger
            testID="host-appearance-icon"
            accessibilityRole="button"
            disabled={amble.uploading}
            accessibilityState={amble.accessibilityState}
            accessibilityLabel={t("settings.host.appearance.icon.accessibilityLabel", {
              value: selectedLabel,
            })}
            leading={triggerLeading}
          >
            {selectedLabel}
          </DropdownTrigger>
          <DropdownMenuContent side="bottom" align="end" width={280} scrollable>
            <DropdownMenuItem
              selected={icon === null && !amble.chosen}
              onSelect={handleSelectAuto}
              leading={autoLeading}
              labelNumberOfLines={2}
            >
              {t("settings.host.appearance.icon.autoSystem")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {HOST_ICONS.map((option) => (
              <IconMenuItem
                key={option}
                icon={option}
                color={color}
                selected={option === icon}
                onChange={onChange}
              />
            ))}
            {amble.items}
          </DropdownMenuContent>
        </DropdownMenu>
      </View>
    </View>
  );
}

function ColorSwatch({ color }: { color: HostColor }) {
  const swatchStyle = useMemo(
    () => [styles.swatch, color === "none" ? null : { backgroundColor: identityColor(color) }],
    [color],
  );
  return <View style={swatchStyle} />;
}

function ColorMenuItem({
  color,
  selected,
  onChange,
}: {
  color: HostColor;
  selected: boolean;
  onChange: (color: HostColor) => void;
}) {
  const { t } = useTranslation();
  const handleSelect = useCallback(() => onChange(color), [color, onChange]);
  const leading = useMemo(() => <ColorSwatch color={color} />, [color]);
  return (
    <DropdownMenuItem selected={selected} onSelect={handleSelect} leading={leading}>
      {colorLabel(t, color)}
    </DropdownMenuItem>
  );
}

function ColorRow({ color, onChange }: { color: HostColor; onChange: (color: HostColor) => void }) {
  const { t } = useTranslation();
  const selectedLabel = colorLabel(t, color);
  const leading = useMemo(() => <ColorSwatch color={color} />, [color]);
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{t("settings.host.appearance.color.label")}</Text>
      </View>
      <DropdownMenu>
        <DropdownTrigger
          accessibilityRole="button"
          accessibilityLabel={t("settings.host.appearance.color.accessibilityLabel", {
            value: selectedLabel,
          })}
          leading={leading}
        >
          {selectedLabel}
        </DropdownTrigger>
        <DropdownMenuContent side="bottom" align="end" width={200}>
          {HOST_COLORS.map((option) => (
            <ColorMenuItem
              key={option}
              color={option}
              selected={option === color}
              onChange={onChange}
            />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}

function BadgeDisplayRow({
  badgeDisplay,
  onChange,
}: {
  badgeDisplay: HostBadgeDisplay;
  onChange: (badgeDisplay: HostBadgeDisplay) => void;
}) {
  const { t } = useTranslation();
  const selectedLabel = badgeDisplayLabel(t, badgeDisplay);
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{t("settings.host.appearance.badge.label")}</Text>
      </View>
      <DropdownMenu>
        <DropdownTrigger
          testID="host-appearance-badge-display"
          accessibilityRole="button"
          accessibilityLabel={t("settings.host.appearance.badge.accessibilityLabel", {
            value: selectedLabel,
          })}
        >
          {selectedLabel}
        </DropdownTrigger>
        <DropdownMenuContent side="bottom" align="end" width={200}>
          {HOST_BADGE_DISPLAYS.map((option) => (
            <BadgeDisplayMenuItem
              key={option}
              display={option}
              selected={option === badgeDisplay}
              onChange={onChange}
            />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}

function BadgeDisplayMenuItem({
  display,
  selected,
  onChange,
}: {
  display: HostBadgeDisplay;
  selected: boolean;
  onChange: (display: HostBadgeDisplay) => void;
}) {
  const { t } = useTranslation();
  const handleSelect = useCallback(() => onChange(display), [display, onChange]);
  return (
    <DropdownMenuItem selected={selected} onSelect={handleSelect}>
      {badgeDisplayLabel(t, display)}
    </DropdownMenuItem>
  );
}

/**
 * Shows the badge exactly as the sidebar will draw it, next to a sample workspace title on
 * the sidebar surface. The real component, never a restyled copy — a preview that can drift
 * from the thing it previews is worse than no preview.
 */
function BadgePreview({
  host,
  resolvedIcon,
  badgeDisplay,
}: {
  host: HostProfile;
  resolvedIcon: HostIcon;
  badgeDisplay: HostBadgeDisplay;
}) {
  const { t } = useTranslation();
  const { rowItems } = useSidebarMetaPreferences();
  const hostCount = useHosts().length;
  const hostBadge = useMemo(
    () =>
      badgeDisplay === "hidden"
        ? null
        : {
            serverId: host.serverId,
            label: resolveHostBadgeLabel(host),
            color: host.appearance.color,
            icon: resolvedIcon,
            showLabel: badgeDisplay === "name",
          },
    [badgeDisplay, host, resolvedIcon],
  );
  // Why the sidebar may not match the choice above, in a few words.
  let note: string | null = null;
  if (!rowItems.host) note = t("settings.host.appearance.preview.rowOff");
  else if (badgeDisplay === "hidden") note = t("settings.host.appearance.preview.hidden");
  else if (!host.appearance.badgeDisplay && hostCount < 2) {
    note = t("settings.host.appearance.preview.singleHost");
  }
  // The real sidebar row, so the preview can't drift from what the setting actually does.
  return (
    <View style={styles.preview} testID="host-appearance-preview">
      <Text style={settingsStyles.rowHint}>{t("settings.host.appearance.preview.label")}</Text>
      <Text style={styles.previewTitle} numberOfLines={1}>
        {t("settings.host.appearance.preview.workspaceName")}
      </Text>
      <WorkspaceMetaRow
        backdrop="surfaceSidebar"
        currentBranch={null}
        projectName={null}
        hostBadge={hostBadge}
        prHint={null}
        serviceSummary={null}
      />
      {note ? (
        <Text style={settingsStyles.rowHint} testID="host-appearance-preview-note">
          {note}
        </Text>
      ) : null}
    </View>
  );
}

export function HostAppearanceSection({ host }: { host: HostProfile }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { setHostColor, setHostIcon, setHostBadgeDisplay } = useHostMutations();
  const localDaemon = useLocalDaemonServerIdState();
  const detectedMachineKind = useSessionStore(
    (state) => state.sessions[host.serverId]?.serverInfo?.machineKind ?? null,
  );
  // Amble: Auto follows the computer's system; the machine kind only covers an unknown one.
  const detectedIcon =
    asStoredHostIcon(ambleHostPlatformIcon(host.platform)) ??
    normalizeDetectedHostIcon(detectedMachineKind);
  const selectedIcon = normalizeDetectedHostIcon(host.appearance.icon);
  const resolvedIcon = resolveHostIcon({
    appearance: host.appearance,
    detectedMachineKind,
    platform: host.platform,
  });
  const isLocalHost = localDaemon.status === "resolved" && localDaemon.serverId === host.serverId;
  const badgeDisplay = resolveHostBadgeDisplay({
    appearance: host.appearance,
    isLocalHost,
    localHostResolutionPending: localDaemon.status !== "resolved",
  });

  const handleColorChange = useCallback(
    async (color: HostColor) => {
      try {
        await setHostColor(host.serverId, color);
      } catch {
        toast.error(t("common.errors.unableToSave"));
      }
    },
    [host.serverId, setHostColor, t, toast],
  );
  const handleIconChange = useCallback(
    async (icon: HostIcon | null) => {
      try {
        await setHostIcon(host.serverId, icon);
      } catch {
        toast.error(t("common.errors.unableToSave"));
      }
    },
    [host.serverId, setHostIcon, t, toast],
  );
  const handleBadgeDisplayChange = useCallback(
    async (next: HostBadgeDisplay) => {
      try {
        await setHostBadgeDisplay(host.serverId, next);
      } catch {
        toast.error(t("common.errors.unableToSave"));
      }
    },
    [host.serverId, setHostBadgeDisplay, t, toast],
  );

  return (
    <SettingsSection title={t("settings.host.appearance.title")} testID="host-appearance-section">
      <View style={settingsStyles.card}>
        <View style={settingsStyles.row}>
          <View style={[settingsStyles.rowContent, styles.nameLabel]}>
            <Text style={settingsStyles.rowTitle}>{t("settings.host.appearance.name.label")}</Text>
          </View>
          <View style={styles.nameValue}>
            <Text style={styles.nameText} numberOfLines={1}>
              {hostDisplayName(host)}
            </Text>
            <HostRenameButton host={host} />
          </View>
        </View>
        <IconRow
          key={host.serverId}
          host={host}
          icon={selectedIcon}
          detectedIcon={detectedIcon}
          resolvedIcon={resolvedIcon}
          color={host.appearance.color}
          onChange={handleIconChange}
        />
        <ColorRow color={host.appearance.color} onChange={handleColorChange} />
        {badgeDisplay === null ? null : (
          <>
            <BadgeDisplayRow badgeDisplay={badgeDisplay} onChange={handleBadgeDisplayChange} />
            <BadgePreview host={host} resolvedIcon={resolvedIcon} badgeDisplay={badgeDisplay} />
          </>
        )}
      </View>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  swatch: {
    width: ICON_SIZE.md,
    height: ICON_SIZE.md,
    borderRadius: ICON_SIZE.md / 2,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  renameButton: {
    padding: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
  },
  nameValue: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flexShrink: 1,
    minWidth: 0,
  },
  nameLabel: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: "auto",
  },
  iconValue: {
    flexShrink: 1,
    minWidth: 0,
  },
  nameText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    flexShrink: 1,
  },
  preview: {
    flexDirection: "column",
    alignItems: "flex-start",
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceSidebar,
  },
  previewTitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    flexShrink: 1,
  },
}));
