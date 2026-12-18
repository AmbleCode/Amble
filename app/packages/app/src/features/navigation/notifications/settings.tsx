import { useCallback, useEffect, useMemo, useRef } from "react";
import { normalizeNotificationPreferences } from "@getpaseo/protocol/notification-preferences";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import {
  SettingsCard,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@/components/settings";
import type { NotificationMode } from "@getpaseo/protocol/agent-attention-notification";
import { DesktopNotificationControls } from "@/desktop/components/desktop-notification-controls";
import { ActiveDeviceFirstSettings } from "./active-device-first";
import { useDesktopPermissions } from "@/desktop/permissions/use-desktop-permissions";
import { isWeb } from "@/constants/platform";
import { useAppSettings } from "@/hooks/use-settings";
import {
  COMPLETION_DIGEST_INTERVAL_MINUTES,
  useNotificationPreferences,
  useNotificationPreferencesReady,
} from "./preferences";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { useHostFeatureMap } from "@/runtime/host-features";
import { hostDisplayName } from "@/types/host-connection";
import { AppBadgeSettings } from "@/features/navigation/app-badge";
import { DesktopNotificationSoundPicker, WebNotificationSoundSection } from "./sound/picker";

interface ModeOption {
  value: NotificationMode;
  label: string;
  description: string;
}

/**
 * Notification behavior for this device. Device preferences render on every
 * platform; the desktop sound and test group renders only inside the desktop
 * app. The OS notification permission is primed in Permissions, which owns
 * every system grant, so this section never duplicates the request affordance.
 */
export function NotificationSettings({ heading = true }: { heading?: boolean }) {
  const { t } = useTranslation();
  const mode = useNotificationPreferences((state) => state.mode);
  const setMode = useNotificationPreferences((state) => state.setMode);
  const {
    settings: appSettings,
    isLoading: appSettingsLoading,
    updateSettings: updateAppSettings,
  } = useAppSettings();
  // Per-event and plugin preferences share this device's master switch. The mode
  // choice is the one master control on this page, so Off pauses those preferences too.
  const effectiveMode = appSettings.notifications.enabled ? mode : "off";
  const completionDigest = useNotificationPreferences((state) => state.completionDigest);
  const setCompletionDigestEnabled = useNotificationPreferences(
    (state) => state.setCompletionDigestEnabled,
  );
  const setCompletionDigestIntervalMinutes = useNotificationPreferences(
    (state) => state.setCompletionDigestIntervalMinutes,
  );
  const ready = useNotificationPreferencesReady();
  const hosts = useHosts();
  const {
    isDesktopApp,
    snapshot,
    isRefreshing,
    requestingPermission,
    testNotificationState,
    sendTestNotification,
  } = useDesktopPermissions();
  const options = useMemo<ModeOption[]>(
    () => [
      {
        value: "mine",
        label: t("settings.notifications.mode.mine.label"),
        description: t("settings.notifications.mode.mine.description"),
      },
      {
        value: "all",
        label: t("settings.notifications.mode.all.label"),
        description: t("settings.notifications.mode.all.description"),
      },
      {
        value: "off",
        label: t("settings.notifications.mode.off.label"),
        description: t("settings.notifications.mode.off.description"),
      },
    ],
    [t],
  );

  const intervalOptions = useMemo(
    () =>
      COMPLETION_DIGEST_INTERVAL_MINUTES.map((minutes) => ({
        value: String(minutes),
        label: t("settings.notifications.digest.interval.option", { minutes }),
      })),
    [t],
  );

  const changeInterval = useCallback(
    (value: string) => void setCompletionDigestIntervalMinutes(Number(value)),
    [setCompletionDigestIntervalMinutes],
  );

  // A device that saved the former master switch Off stays off after that duplicate switch is
  // removed: mirror its saved value into the mode once, then the mode owns both.
  const migratedMasterRef = useRef(false);
  useEffect(() => {
    if (!ready || appSettingsLoading || migratedMasterRef.current) return;
    migratedMasterRef.current = true;
    if (!appSettings.notifications.enabled && mode !== "off") {
      setMode("off");
      return;
    }
    if (appSettings.notifications.enabled && mode === "off") {
      void updateAppSettings((current) => ({
        notifications: normalizeNotificationPreferences({
          ...current.notifications,
          enabled: false,
        }),
      }));
    }
  }, [
    appSettings.notifications.enabled,
    appSettingsLoading,
    mode,
    ready,
    setMode,
    updateAppSettings,
  ]);

  const handleModeSelect = useCallback(
    (nextMode: NotificationMode) => {
      setMode(nextMode);
      void updateAppSettings((current) => ({
        notifications: normalizeNotificationPreferences({
          ...current.notifications,
          enabled: nextMode !== "off",
        }),
      }));
    },
    [setMode, updateAppSettings],
  );

  // Group every offline or older-host delivery warning into one region. Connection
  // status and the canonical capability observation are read reactively, so a host
  // row is only shown while its limitation actually applies.
  const serverIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const connectionStatuses = useHostRuntimeConnectionStatuses(serverIds);
  const featureSupported = useHostFeatureMap(serverIds, "notificationPreferences");
  const deliveryRows = useMemo(
    () =>
      hosts.flatMap((host) => {
        if (connectionStatuses.get(host.serverId) !== "online") {
          return [
            {
              serverId: host.serverId,
              label: hostDisplayName(host),
              hint: t("settings.notifications.delivery.disconnected"),
            },
          ];
        }
        if (featureSupported.get(host.serverId) === true) return [];
        return [
          {
            serverId: host.serverId,
            label: hostDisplayName(host),
            hint: t("settings.notifications.delivery.oldHost"),
          },
        ];
      }),
    [connectionStatuses, featureSupported, hosts, t],
  );

  const isPermissionBusy = isRefreshing || requestingPermission !== null;
  const permissionsGranted = snapshot?.notifications.state === "granted";

  const handleSendTestNotification = useCallback(() => {
    void sendTestNotification();
  }, [sendTestNotification]);

  return (
    <>
      <SettingsSection
        title={heading ? t("settings.notifications.title") : "Alerts on this device"}
        heading
        info={t("settings.notifications.info")}
        testID="notification-settings"
      >
        <SettingsCard>
          <SettingsRow
            label={t("settings.notifications.mode.title")}
            hint={t("settings.notifications.scopeHint")}
            testID="notification-mode-intro"
          />
          <NotificationModeGroup
            label={t("settings.notifications.mode.title")}
            options={options}
            mode={effectiveMode}
            ready={ready}
            onSelect={handleModeSelect}
          />
        </SettingsCard>
        <SettingsCard testID="notification-digest-card">
          <SettingsRow
            label={t("settings.notifications.digest.title")}
            hint={t("settings.notifications.digest.scopeHint")}
            testID="notification-digest-intro"
          />
          <SettingsSwitch
            label={t("settings.notifications.digest.enabled.label")}
            hint={t("settings.notifications.digest.enabled.hint")}
            value={completionDigest.enabled}
            onValueChange={setCompletionDigestEnabled}
            disabled={!ready}
            testID="notification-digest-switch"
          />
          {completionDigest.enabled ? (
            <SettingsSelect
              label={t("settings.notifications.digest.interval.label")}
              value={String(completionDigest.intervalMinutes)}
              options={intervalOptions}
              onValueChange={changeInterval}
              testID="notification-digest-interval"
            />
          ) : null}
        </SettingsCard>
        <AppBadgeSettings />
      </SettingsSection>
      <ActiveDeviceFirstSettings />
      {isDesktopApp ? (
        <SettingsSection
          title={t("settings.notifications.sound.title")}
          testID="notification-sound"
        >
          <DesktopNotificationControls
            permissionsGranted={permissionsGranted}
            isPermissionBusy={isPermissionBusy}
            testNotificationState={testNotificationState}
            onSendTestNotification={handleSendTestNotification}
          />
          <DesktopNotificationSoundPicker />
        </SettingsSection>
      ) : (
        <WebNotificationSoundSection />
      )}
      {deliveryRows.length > 0 ? (
        <SettingsSection
          title={t("settings.notifications.delivery.title")}
          testID="notification-delivery"
        >
          <SettingsCard>
            {deliveryRows.map((row) => (
              <SettingsRow
                key={row.serverId}
                label={row.label}
                hint={row.hint}
                testID={`notification-delivery-${row.serverId}`}
              />
            ))}
          </SettingsCard>
        </SettingsSection>
      ) : null}
    </>
  );
}

/**
 * The mode choice as an accessible radio group: one tab stop (the checked row), with
 * web Arrow/Home/End roving that moves selection and focus together. Space/Enter still
 * select through the row Pressable. Rows are disabled until preferences hydrate.
 */
function NotificationModeGroup({
  label,
  options,
  mode,
  ready,
  onSelect,
}: {
  label: string;
  options: readonly ModeOption[];
  mode: NotificationMode;
  ready: boolean;
  onSelect: (value: NotificationMode) => void;
}) {
  const groupRef = useRef<View>(null);
  const rowRefs = useRef<Array<View | null>>([]);
  const selectedIndex = options.findIndex((option) => option.value === mode);
  const tabbableIndex = selectedIndex >= 0 ? selectedIndex : 0;
  // Stable per-index ref setters so the radio rows receive memoized props.
  const refSetters = useMemo(
    () =>
      options.map((_option, index) => (node: View | null) => {
        rowRefs.current[index] = node;
      }),
    [options],
  );

  useEffect(() => {
    if (!isWeb || !ready) return;
    const node = groupRef.current as unknown as HTMLElement | null;
    if (!node) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const last = options.length - 1;
      let nextIndex: number | null = null;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIndex = selectedIndex + 1;
      else if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = selectedIndex - 1;
      else if (event.key === "Home") nextIndex = 0;
      else if (event.key === "End") nextIndex = last;
      if (nextIndex === null) return;
      nextIndex = Math.max(0, Math.min(last, nextIndex));
      event.preventDefault();
      const next = options[nextIndex];
      if (!next) return;
      onSelect(next.value);
      const target = rowRefs.current[nextIndex] as unknown as { focus?: () => void } | null;
      target?.focus?.();
    };
    node.addEventListener("keydown", handleKeyDown);
    return () => node.removeEventListener("keydown", handleKeyDown);
  }, [options, ready, selectedIndex, onSelect]);

  return (
    <View
      ref={groupRef}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      testID="notification-mode-radio"
    >
      {options.map((option, index) => (
        <NotificationModeRow
          key={option.value}
          ref={refSetters[index]}
          option={option}
          selected={mode === option.value}
          disabled={!ready}
          tabbable={ready && index === tabbableIndex}
          first={index === 0}
          onSelect={onSelect}
        />
      ))}
    </View>
  );
}

const NotificationModeRow = function NotificationModeRow({
  ref,
  option,
  selected,
  disabled,
  tabbable,
  first,
  onSelect,
}: {
  ref?: React.Ref<View>;
  option: ModeOption;
  selected: boolean;
  disabled: boolean;
  tabbable: boolean;
  first: boolean;
  onSelect: (value: NotificationMode) => void;
}) {
  const choose = useCallback(() => onSelect(option.value), [onSelect, option.value]);
  const accessibilityState = useMemo(() => ({ checked: selected, disabled }), [selected, disabled]);
  return (
    <Pressable
      ref={ref}
      accessibilityRole="radio"
      accessibilityLabel={option.label}
      accessibilityState={accessibilityState}
      aria-checked={selected}
      tabIndex={tabbable ? 0 : -1}
      disabled={disabled}
      onPress={choose}
      testID={`notification-mode-${option.value}`}
      style={[styles.modeRow, !first && styles.modeRowBorder, selected && styles.modeRowSelected]}
    >
      <View style={[styles.radio, selected && styles.radioSelected]}>
        {selected ? <View style={styles.radioDot} /> : null}
      </View>
      <View style={styles.modeText}>
        <Text style={styles.modeLabel}>{option.label}</Text>
        <Text style={styles.modeHint}>{option.description}</Text>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create((theme) => ({
  modeRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
  },
  modeRowBorder: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  modeRowSelected: { backgroundColor: theme.colors.accentTint },
  radio: {
    width: 20,
    height: 20,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  radioSelected: { borderColor: theme.colors.accent },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.accent,
  },
  modeText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  modeLabel: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  modeHint: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
}));
