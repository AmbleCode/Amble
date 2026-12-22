// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { AppearanceText as Text } from "@/appearance/text";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  normalizeNotificationPreferences,
  normalizeQuietHours,
  type QuietHours,
} from "@getpaseo/protocol/notification-preferences";
import { BrowserPushSection } from "@/components/settings/browser-push-section";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import {
  collectNotificationPlugins,
  hasConnectedHostMissingPushPreferences,
  setNotificationEventEnabled,
  setNotificationPluginMuted,
  type NotificationEventKey,
} from "@/components/settings/notifications-model";
import { Alert } from "@/components/ui/alert";
import { Switch } from "@/components/ui/switch";
import { EditingTextInput } from "@/components/ui/text-input";
import { isNative } from "@/constants/platform";
import { DesktopNotificationsSection } from "@/desktop/components/desktop-notifications-section";
import { useAppSettings } from "@/hooks/use-settings";
import { useConfiguredPluginsAcrossHosts } from "@/plugins/plugin-list";
import { useInstalledPlugins } from "@/plugins/registry";
import { useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";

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
  showBorder: boolean;
  onChange: (eventKey: NotificationEventKey, value: boolean) => void;
}

function EventSwitchRow({
  eventKey,
  label,
  description,
  value,
  disabled,
  showBorder,
  onChange,
}: EventSwitchRowProps) {
  const handleChange = useCallback(
    (nextValue: boolean) => {
      onChange(eventKey, nextValue);
    },
    [eventKey, onChange],
  );
  const rowStyle = useMemo(
    () => [settingsStyles.row, showBorder ? settingsStyles.rowBorder : null],
    [showBorder],
  );

  return (
    <View style={rowStyle}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{label}</Text>
        <Text style={settingsStyles.rowHint}>{description}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={handleChange}
        disabled={disabled}
        accessibilityLabel={label}
        testID={`notifications-event-${eventKey}-switch`}
      />
    </View>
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
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{label}</Text>
        {label !== pluginId ? <Text style={settingsStyles.rowHint}>{pluginId}</Text> : null}
      </View>
      <Switch
        value={!muted}
        onValueChange={handleChange}
        disabled={disabled}
        accessibilityLabel={label}
        testID={`notifications-plugin-switch-${pluginId}`}
      />
    </View>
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

  const subCardStyle = useMemo(
    () => [settingsStyles.card, !preferences.enabled ? styles.disabledCard : null],
    [preferences.enabled],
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
          <View style={settingsStyles.card} testID="notifications-master-card">
            <View style={settingsStyles.row}>
              <View style={settingsStyles.rowContent}>
                <Text style={settingsStyles.rowTitle}>
                  {t("settings.notifications.enabled.label")}
                </Text>
                <Text style={settingsStyles.rowHint}>
                  {preferences.enabled
                    ? t("settings.notifications.enabled.description")
                    : t("settings.notifications.enabled.pausedDescription")}
                </Text>
              </View>
              <Switch
                value={preferences.enabled}
                onValueChange={handleMasterEnabledChange}
                accessibilityLabel={t("settings.notifications.enabled.label")}
                testID="notifications-master-switch"
              />
            </View>
          </View>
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

      <SettingsSection
        title={t("settings.notifications.events.title")}
        testID="notifications-events-section"
      >
        <View style={subCardStyle} testID="notifications-events-card">
          {EVENT_KEYS.map((eventKey, index) => (
            <EventSwitchRow
              key={eventKey}
              eventKey={eventKey}
              label={t(`settings.notifications.events.${eventKey}.label`)}
              description={t(`settings.notifications.events.${eventKey}.description`)}
              value={preferences.events[eventKey]}
              disabled={!preferences.enabled}
              showBorder={index > 0}
              onChange={handleEventChange}
            />
          ))}
        </View>
      </SettingsSection>

      <SettingsSection
        title={t("settings.notifications.quietHours.section", { defaultValue: "Quiet hours" })}
        testID="notifications-quiet-hours-section"
      >
        <View style={subCardStyle} testID="notifications-quiet-hours-card">
          <QuietHoursRow
            range={preferences.quietHours}
            disabled={!preferences.enabled}
            onChange={handleQuietHoursChange}
          />
        </View>
      </SettingsSection>

      <SettingsSection
        title={t("settings.notifications.plugins.title")}
        testID="notifications-plugins-section"
      >
        <View style={subCardStyle} testID="notifications-plugins-card">
          <View style={settingsStyles.row}>
            <View style={settingsStyles.rowContent}>
              <Text style={settingsStyles.rowTitle}>
                {t("settings.notifications.plugins.enabled.label")}
              </Text>
              <Text style={settingsStyles.rowHint}>
                {t("settings.notifications.plugins.enabled.description")}
              </Text>
            </View>
            <Switch
              value={preferences.plugins.enabled}
              onValueChange={handlePluginsEnabledChange}
              disabled={!preferences.enabled}
              accessibilityLabel={t("settings.notifications.plugins.enabled.label")}
              testID="notifications-plugins-enabled-switch"
            />
          </View>
          {showEmptyPluginsRow ? (
            <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
              <View style={settingsStyles.rowContent}>
                <Text style={settingsStyles.rowHint} testID="notifications-plugins-empty">
                  {t("settings.notifications.plugins.empty")}
                </Text>
              </View>
            </View>
          ) : null}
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
    <View style={settingsStyles.row} testID="notifications-quiet-hours-row">
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>
          {t("settings.notifications.quietHours.label", { defaultValue: "Quiet hours" })}
        </Text>
        <Text style={settingsStyles.rowHint}>
          {error ??
            t("settings.notifications.quietHours.description", {
              defaultValue:
                "Hold routine notifications and self-started nudges between these local times. Permission prompts, errors and terminals waiting for input still come through.",
            })}
        </Text>
      </View>
      {enabled ? (
        <View style={styles.quietTimes}>
          <EditingTextInput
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
          <Text style={settingsStyles.rowHint}>–</Text>
          <EditingTextInput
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
        </View>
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
    textAlign: "center",
    borderRadius: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
  },
}));
