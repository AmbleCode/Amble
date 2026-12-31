import React, { useCallback, useMemo, useRef } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useFetchQuery } from "@/data/query";
import { FormTextInput } from "@/components/ui/form-field";
import { ModelChoice, type ModelChoiceValue } from "@/features/models/model-choice/model-choice";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { getIsElectron, getIsElectronMac } from "@/constants/platform";
import { invokeDesktopCommand } from "@/desktop/electron/invoke";
import { useDesktopSettings, type ScreenAskShortcut } from "@/desktop/settings/desktop-settings";
import { settingsStyles } from "@/styles/settings";

const SHORTCUTS: { value: ScreenAskShortcut; windows: string; mac: string }[] = [
  { value: "CommandOrControl+Shift+Space", windows: "Ctrl+Shift+Space", mac: "⌘⇧Space" },
  { value: "CommandOrControl+Shift+1", windows: "Ctrl+Shift+1", mac: "⌘⇧1" },
  { value: "Alt+Shift+Space", windows: "Alt+Shift+Space", mac: "⌥⇧Space" },
];

function parseApps(text: string): string[] {
  return text
    .split(",")
    .map((name) => name.trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 100);
}

/** The same saved choice as the model button in the overlay. */
function ScreenAskModelRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { settings, updateSettings } = useDesktopSettings();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const targets = useFetchQuery({
    queryKey: ["screen-ask-targets", serverId],
    queryFn: async () => (await client!.screenAskTargets()).targets,
    enabled: Boolean(client) && connected,
    dataShape: "value",
    staleTimeMs: 0,
    retry: false,
  });
  const usable = useMemo(
    () => ({
      models: new Map(
        (targets.data ?? []).map((target) => [
          target.provider,
          new Set(target.models.map((model) => model.id)),
        ]),
      ),
      reason: t("desktopBackground.model.cannotAnswer"),
    }),
    [targets.data, t],
  );
  const { provider, model, thinkingOptionId } = settings.screenAsk;
  const value = useMemo(
    () => (provider && model ? { provider, model, thinkingOptionId } : null),
    [provider, model, thinkingOptionId],
  );
  const change = useCallback(
    (next: ModelChoiceValue) => void updateSettings({ screenAsk: next }),
    [updateSettings],
  );
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]} testID="settings-screen-ask-model">
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{t("desktopBackground.model.title")}</Text>
      </View>
      {targets.data ? (
        <ModelChoice
          serverId={serverId}
          value={value}
          onChange={change}
          placeholder={t("desktopBackground.model.choose")}
          usable={usable}
        />
      ) : (
        <Text style={settingsStyles.rowHint}>
          {targets.isError
            ? t("desktopBackground.model.unavailable")
            : t("desktopBackground.model.loading")}
        </Text>
      )}
    </View>
  );
}

/**
 * Settings for "Ask about your screen". This computer only, off by default. The desktop app
 * owns the shortcut and every capture; this card only saves the choices.
 */
export function ScreenAskCard({ serverId }: { serverId: string | null }) {
  const { t } = useTranslation();
  const { settings, updateSettings, isLoading, isSaving } = useDesktopSettings();
  const screenAsk = settings.screenAsk;
  const status = useFetchQuery({
    queryKey: ["screen-ask-status", screenAsk.enabled, screenAsk.shortcut],
    queryFn: () =>
      invokeDesktopCommand<{ supported?: boolean; registered?: boolean }>("screen_ask_status"),
    enabled: getIsElectron() && !isSaving,
    dataShape: "value",
    staleTimeMs: 0,
    retry: false,
  });
  const excluded = useRef<string | null>(null);

  const setEnabled = useCallback(
    (enabled: boolean) => void updateSettings({ screenAsk: { enabled } }),
    [updateSettings],
  );
  const setShortcut = useCallback(
    (shortcut: ScreenAskShortcut) => void updateSettings({ screenAsk: { shortcut } }),
    [updateSettings],
  );
  const changeExcluded = useCallback((text: string) => {
    excluded.current = text;
  }, []);
  const saveExcluded = useCallback(() => {
    if (excluded.current === null) return;
    void updateSettings({ screenAsk: { excludedApps: parseApps(excluded.current) } });
  }, [updateSettings]);
  const options = useMemo(
    () =>
      SHORTCUTS.map((entry) => ({
        value: entry.value,
        label: getIsElectronMac() ? entry.mac : entry.windows,
      })),
    [],
  );

  if (!getIsElectron() || status.data?.supported === false) return null;
  const title = t("settings.screenAsk.title", { defaultValue: "Ask about your screen" });
  const taken = screenAsk.enabled && status.data?.registered === false;

  return (
    <View style={settingsStyles.card} testID="settings-screen-ask-card">
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>{title}</Text>
          <Text style={settingsStyles.rowHint}>
            {t("settings.screenAsk.description", {
              defaultValue:
                "Press a shortcut to ask about highlighted text, a region or a window. You see what will be sent before it is sent. The model cannot use tools.",
            })}
          </Text>
        </View>
        <Switch
          value={screenAsk.enabled}
          onValueChange={setEnabled}
          disabled={isLoading || isSaving}
          accessibilityLabel={title}
          testID="settings-screen-ask-switch"
        />
      </View>
      {screenAsk.enabled ? (
        <>
          <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
            <View style={settingsStyles.rowContent}>
              <Text style={settingsStyles.rowTitle}>
                {t("settings.screenAsk.shortcut", { defaultValue: "Shortcut" })}
              </Text>
              {taken ? (
                <Text style={settingsStyles.rowHint}>
                  {t("settings.screenAsk.shortcutTaken", {
                    defaultValue: "Another app uses this shortcut",
                  })}
                </Text>
              ) : null}
            </View>
            <SegmentedControl
              options={options}
              value={screenAsk.shortcut}
              onValueChange={setShortcut}
              size="sm"
              testID="settings-screen-ask-shortcut"
            />
          </View>
          {serverId ? <ScreenAskModelRow serverId={serverId} /> : null}
          <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
            <View style={settingsStyles.rowContent}>
              <Text style={settingsStyles.rowTitle}>
                {t("settings.screenAsk.excluded", { defaultValue: "Never read these apps" })}
              </Text>
              <Text style={settingsStyles.rowHint}>
                {t("settings.screenAsk.excludedHint", {
                  defaultValue: "Password managers and Amble are always excluded",
                })}
              </Text>
              <FormTextInput
                initialValue={screenAsk.excludedApps.join(", ")}
                onChangeText={changeExcluded}
                onBlur={saveExcluded}
                onSubmitEditing={saveExcluded}
                placeholder={t("settings.screenAsk.excludedPlaceholder", {
                  defaultValue: "App names, separated by commas",
                })}
                testID="settings-screen-ask-excluded"
              />
            </View>
          </View>
        </>
      ) : null}
    </View>
  );
}
