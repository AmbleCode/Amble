// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppearanceText as Text } from "@/appearance/text";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  normalizeNotificationPreferences,
  normalizeQuietHours,
  type QuietHours,
} from "@getpaseo/protocol/notification-preferences";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { BrowserPushSection } from "@/components/settings/browser-push-section";
import {
  collectNotificationPlugins,
  hasConnectedHostMissingPushHidePreviews,
  hasConnectedHostMissingPushPreferences,
  setNotificationHidePreviews,
  setNotificationEventEnabled,
  setNotificationPluginMuted,
  type NotificationEventKey,
} from "@/components/settings/notifications-model";
import { Alert } from "@/components/ui/alert";
import { Switch } from "@/components/ui/switch";
import { FormTextInput } from "@/components/ui/form-field";
import { isNative } from "@/constants/platform";
import { DesktopNotificationsSection } from "@/desktop/components/desktop-notifications-section";
import { useAppSettings } from "@/hooks/use-settings";
import { useConfiguredPluginsAcrossHosts } from "@/plugins/plugin-list";
import { useInstalledPlugins } from "@/plugins/registry";
import { useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

const EVENT_KEYS: readonly NotificationEventKey[] = [
  "agentPermission",
  "agentError",
  "agentFinished",
  "terminalNeedsInput",
  "terminalFinished",
];

interface EventSwitchRowProps {
  eventKey: NotificationEventKey;
  label: string;
  description: string;
  value: boolean;
  disabled: boolean;
  onChange: (eventKey: NotificationEventKey, value: boolean) => void;
}

function EventSwitchRow({
  eventKey,
  label,
  description,
  value,
  disabled,
  onChange,
}: EventSwitchRowProps) {
  const handleChange = useCallback(
    (nextValue: boolean) => {
      onChange(eventKey, nextValue);
    },
    [eventKey, onChange],
  );

  return (
    <SettingsRow label={label} hint={description}>
      <Switch
        value={value}
        onValueChange={handleChange}
        disabled={disabled}
        accessibilityLabel={label}
        testID={`notifications-event-${eventKey}-switch`}
      />
    </SettingsRow>
  );
}

interface PluginSwitchRowProps {
  pluginId: string;
  label: string;
  muted: boolean;
  disabled: boolean;
  onToggleMuted: (pluginId: string, muted: boolean) => void;
}

function PluginSwitchRow({
  pluginId,
  label,
  muted,
  disabled,
  onToggleMuted,
}: PluginSwitchRowProps) {
  const handleChange = useCallback(
    (enabled: boolean) => {
      onToggleMuted(pluginId, !enabled);
    },
    [onToggleMuted, pluginId],
  );

  return (
    <SettingsRow label={label} hint={label !== pluginId ? pluginId : undefined}>
      <Switch
        value={!muted}
        onValueChange={handleChange}
        disabled={disabled}
        accessibilityLabel={label}
        testID={`notifications-plugin-switch-${pluginId}`}
      />
    </SettingsRow>
  );
}

export function NotificationsSection({
  showMaster = true,
  showSystem = true,
}: {
  /**
   * The device's notification mode owns the master on/off choice. Keep this
   * switch only for surfaces that do not render that mode control.
   */
  showMaster?: boolean;
  /** The Notifications page already renders sound and test above this section. */
  showSystem?: boolean;
} = {}) {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  const preferences = settings.notifications;
  const configuredPlugins = useConfiguredPluginsAcrossHosts();
  const installedPlugins = useInstalledPlugins();
  const hosts = useHosts();
  const sessions = useSessionStore((state) => state.sessions);

  const plugins = useMemo(
    () =>
      collectNotificationPlugins({
        configuredPlugins,
        installedPlugins,
        mutedPluginIds: preferences.plugins.muted,
      }),
    [configuredPlugins, installedPlugins, preferences.plugins.muted],
  );
  const mutedPluginIds = useMemo(
    () => new Set(preferences.plugins.muted),
    [preferences.plugins.muted],
  );
  const showLegacyHostHint = useMemo(
    () => isNative && hasConnectedHostMissingPushPreferences(hosts, sessions),
    [hosts, sessions],
  );
  // An older computer ignores the choice and keeps sending full text, so say so.
  const showHidePreviewsHostHint = useMemo(
    () => preferences.hidePreviews && hasConnectedHostMissingPushHidePreviews(hosts, sessions),
    [hosts, preferences.hidePreviews, sessions],
  );

  const handleHidePreviewsChange = useCallback(
    (hidePreviews: boolean) => {
      void updateSettings((current) => ({
        notifications: setNotificationHidePreviews(current.notifications, hidePreviews),
      }));
    },
    [updateSettings],
  );

  const handleMasterEnabledChange = useCallback(
    (enabled: boolean) => {
      void updateSettings((current) => ({
        notifications: normalizeNotificationPreferences({
          ...current.notifications,
          enabled,
        }),
      }));
    },
    [updateSettings],
  );

  const handleEventChange = useCallback(
    (eventKey: NotificationEventKey, enabled: boolean) => {
      void updateSettings((current) => ({
        notifications: setNotificationEventEnabled(current.notifications, eventKey, enabled),
      }));
    },
    [updateSettings],
  );

  const handlePluginsEnabledChange = useCallback(
    (enabled: boolean) => {
      void updateSettings((current) => ({
        notifications: normalizeNotificationPreferences({
          ...current.notifications,
          plugins: {
            ...current.notifications.plugins,
            enabled,
          },
        }),
      }));
    },
    [updateSettings],
  );

  const handleQuietHoursChange = useCallback(
    (quietHours: QuietHours | undefined) => {
      void updateSettings((current) => ({
        notifications: normalizeNotificationPreferences({
          ...current.notifications,
          ...(quietHours ? { quietHours } : { quietHours: undefined }),
        }),
      }));
    },
    [updateSettings],
  );

  const handlePluginMutedChange = useCallback(
    (pluginId: string, muted: boolean) => {
      void updateSettings((current) => ({
        notifications: setNotificationPluginMuted(current.notifications, pluginId, muted),
      }));
    },
    [updateSettings],
  );

  const emptyPluginsHint = useMemo(
    () => (
      <Text style={styles.emptyHint} testID="notifications-plugins-empty">
        {t("settings.notifications.plugins.empty")}
      </Text>
    ),
    [t],
  );
  const showEmptyPluginsRow = preferences.plugins.enabled && plugins.length === 0;
  const showPluginRows = preferences.plugins.enabled && plugins.length > 0;

  return (
    <View>
      {showMaster ? (
        <SettingsSection
          title={t("settings.notifications.title")}
          testID="notifications-master-section"
        >
          <SettingsCard testID="notifications-master-card">
            <SettingsRow
              label={t("settings.notifications.enabled.label")}
              hint={
                preferences.enabled
                  ? t("settings.notifications.enabled.description")
                  : t("settings.notifications.enabled.pausedDescription")
              }
            >
              <Switch
                value={preferences.enabled}
                onValueChange={handleMasterEnabledChange}
                accessibilityLabel={t("settings.notifications.enabled.label")}
                testID="notifications-master-switch"
              />
            </SettingsRow>
          </SettingsCard>
        </SettingsSection>
      ) : null}
      {showLegacyHostHint ? (
        <Alert
          size="sm"
          variant="info"
          title={t("settings.notifications.legacyHostTitle")}
          description={t("settings.notifications.legacyHostHint")}
          testID="notifications-legacy-host-alert"
        />
      ) : null}

      <View style={!preferences.enabled ? styles.disabledCard : undefined}>
        <SettingsCard testID="notifications-privacy-card">
          <SettingsRow
            label={t("settings.notifications.hidePreviews.label")}
            hint={t("settings.notifications.hidePreviews.description")}
          >
            <Switch
              value={preferences.hidePreviews}
              onValueChange={handleHidePreviewsChange}
              disabled={!preferences.enabled}
              accessibilityLabel={t("settings.notifications.hidePreviews.label")}
              testID="notifications-hide-previews-switch"
            />
          </SettingsRow>
        </SettingsCard>
      </View>
      {showHidePreviewsHostHint && !showLegacyHostHint ? (
        <Alert
          size="sm"
          variant="info"
          title={t("settings.notifications.legacyHidePreviewsHostTitle")}
          description={t("settings.notifications.legacyHidePreviewsHostHint")}
          testID="notifications-legacy-hide-previews-alert"
        />
      ) : null}

      <SettingsSection
        title={t("settings.notifications.events.title")}
        testID="notifications-events-section"
      >
        <View style={!preferences.enabled ? styles.disabledCard : undefined}>
          <SettingsCard testID="notifications-events-card">
            {EVENT_KEYS.map((eventKey) => (
              <EventSwitchRow
                key={eventKey}
                eventKey={eventKey}
                label={t(`settings.notifications.events.${eventKey}.label`)}
                description={t(`settings.notifications.events.${eventKey}.description`)}
                value={preferences.events[eventKey]}
                disabled={!preferences.enabled}
                onChange={handleEventChange}
              />
            ))}
          </SettingsCard>
        </View>
      </SettingsSection>

      <SettingsSection
        title={t("settings.notifications.quietHours.section", { defaultValue: "Quiet hours" })}
        heading={false}
        testID="notifications-quiet-hours-section"
      >
        <View style={!preferences.enabled ? styles.disabledCard : undefined}>
          <SettingsCard testID="notifications-quiet-hours-card">
            <QuietHoursRow
              range={preferences.quietHours}
              disabled={!preferences.enabled}
              onChange={handleQuietHoursChange}
            />
          </SettingsCard>
        </View>
      </SettingsSection>

      <SettingsSection
        title={t("settings.notifications.plugins.title")}
        testID="notifications-plugins-section"
      >
        <View style={!preferences.enabled ? styles.disabledCard : undefined}>
          <SettingsCard testID="notifications-plugins-card">
            <SettingsRow
              label={t("settings.notifications.plugins.enabled.label")}
              hint={t("settings.notifications.plugins.enabled.description")}
            >
              <Switch
                value={preferences.plugins.enabled}
                onValueChange={handlePluginsEnabledChange}
                disabled={!preferences.enabled}
                accessibilityLabel={t("settings.notifications.plugins.enabled.label")}
                testID="notifications-plugins-enabled-switch"
              />
            </SettingsRow>
            {showEmptyPluginsRow ? <SettingsRow hint={emptyPluginsHint} /> : null}
            {showPluginRows
              ? plugins.map((plugin) => (
                  <PluginSwitchRow
                    key={plugin.id}
                    pluginId={plugin.id}
                    label={plugin.label}
                    muted={mutedPluginIds.has(plugin.id)}
                    disabled={!preferences.enabled}
                    onToggleMuted={handlePluginMutedChange}
                  />
                ))
              : null}
          </SettingsCard>
        </View>
      </SettingsSection>

      <BrowserPushSection />
      {showSystem ? <DesktopNotificationsSection /> : null}
    </View>
  );
}

function QuietHoursRow({
  range,
  disabled,
  onChange,
}: {
  range: QuietHours | undefined;
  disabled: boolean;
  onChange: (next: QuietHours | undefined) => void;
}) {
  const { t } = useTranslation();
  const enabled = range !== undefined;
  const [start, setStart] = useState(range?.start ?? "22:00");
  const [end, setEnd] = useState(range?.end ?? "08:00");
  const startRef = useRef(start);
  const endRef = useRef(end);
  const [error, setError] = useState<string>();
  const commit = useCallback(
    (nextStart: string, nextEnd: string) => {
      const normalized = normalizeQuietHours({ start: nextStart, end: nextEnd });
      if (!normalized) {
        setError(
          t("settings.notifications.quietHours.invalid", {
            defaultValue: "Use HH:MM times that are not equal, for example 22:00 and 08:00.",
          }),
        );
        return;
      }
      setError(undefined);
      onChange(normalized);
    },
    [onChange, t],
  );
  const toggle = useCallback(
    (next: boolean) => {
      if (!next) {
        setError(undefined);
        onChange(undefined);
        return;
      }
      const normalized = normalizeQuietHours({ start: startRef.current, end: endRef.current }) ?? {
        start: "22:00",
        end: "08:00",
      };
      startRef.current = normalized.start;
      endRef.current = normalized.end;
      setStart(normalized.start);
      setEnd(normalized.end);
      setError(undefined);
      onChange(normalized);
    },
    [onChange],
  );
  return (
    <SettingsRow
      label={t("settings.notifications.quietHours.label", { defaultValue: "Quiet hours" })}
      hint={
        error ??
        t("settings.notifications.quietHours.description", {
          defaultValue:
            "Hold routine notifications and self-started nudges between these local times. Permission prompts, errors and terminals waiting for input still come through.",
        })
      }
      stackOnCompact
      testID="notifications-quiet-hours-row"
    >
      <View style={styles.quietTimes}>
        {enabled ? (
          <>
            <FormTextInput
              size="sm"
              initialValue={start}
              accessibilityLabel={t("settings.notifications.quietHours.start", {
                defaultValue: "Quiet hours start",
              })}
              testID="notifications-quiet-hours-start"
              placeholder="22:00"
              maxLength={5}
              onChangeText={(value) => {
                startRef.current = value;
                setStart(value);
              }}
              onBlur={() => commit(startRef.current, endRef.current)}
              editable={!disabled}
              style={styles.quietInput}
            />
            <Text style={styles.quietDash}>–</Text>
            <FormTextInput
              size="sm"
              initialValue={end}
              accessibilityLabel={t("settings.notifications.quietHours.end", {
                defaultValue: "Quiet hours end",
              })}
              testID="notifications-quiet-hours-end"
              placeholder="08:00"
              maxLength={5}
              onChangeText={(value) => {
                endRef.current = value;
                setEnd(value);
              }}
              onBlur={() => commit(startRef.current, endRef.current)}
              editable={!disabled}
              style={styles.quietInput}
            />
          </>
        ) : null}
        <Switch
          value={enabled}
          onValueChange={toggle}
          disabled={disabled}
          accessibilityLabel={t("settings.notifications.quietHours.label", {
            defaultValue: "Quiet hours",
          })}
          testID="notifications-quiet-hours-switch"
        />
      </View>
    </SettingsRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  disabledCard: {
    opacity: theme.opacity[50],
  },
  quietTimes: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  quietInput: {
    width: 76,
  },
  quietDash: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  emptyHint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
