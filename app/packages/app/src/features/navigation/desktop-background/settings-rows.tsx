import { useCallback, useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useFetchQuery } from "@/data/query";
import { useDesktopSettings } from "@/desktop/settings/desktop-settings";
import { ModelChoice, type ModelChoiceValue } from "@/features/models/model-choice/model-choice";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { getQuickAskBridge } from "./bridge";
import { shortcutFromEvent, shortcutLabel } from "./shortcut";

const STATUS_KEY = ["desktop-quick-ask-shortcut"] as const;

/** Settings for this computer's app: staying in the tray. */
export function DesktopBackgroundRows({
  serverId,
  renderRows,
}: {
  serverId: string;
  renderRows: (rows: ReactNode) => ReactNode;
}) {
  const isLocal = useIsLocalDaemon(serverId);
  const rows =
    isLocal && getQuickAskBridge() ? (
      <>
        <KeepRunningRow />
        <KeepAwakeWhileAgentsRow />
      </>
    ) : null;
  return <>{renderRows(rows)}</>;
}

/** The Quick Ask shortcut and its model, shown with the other way of asking from any app. */
export function QuickAskSettingsCard({ serverId }: { serverId: string }) {
  const isLocal = useIsLocalDaemon(serverId);
  if (!isLocal || !getQuickAskBridge()) return null;
  return (
    <SettingsCard testID="quick-ask-settings">
      <ShortcutRow serverId={serverId} />
    </SettingsCard>
  );
}

function KeepRunningRow() {
  const { t } = useTranslation();
  const { settings, isLoading, isSaving, updateSettings } = useDesktopSettings();
  const change = useCallback(
    (keepRunningWhenClosed: boolean) => {
      void updateSettings({ background: { keepRunningWhenClosed } }).catch(() => {
        // useDesktopSettings owns the user-visible IPC error.
      });
    },
    [updateSettings],
  );
  return (
    <SettingsRow
      label={t("desktopBackground.keepRunning.label")}
      hint={t(
        // Quitting stops agents only when this app runs the service and is not set to leave it.
        settings.daemon.manageBuiltInDaemon && !settings.daemon.keepRunningAfterQuit
          ? "desktopBackground.keepRunning.hintAgentsStop"
          : "desktopBackground.keepRunning.hintAgentsStay",
      )}
      testID="keep-running-setting"
    >
      <Switch
        value={isLoading ? null : settings.background.keepRunningWhenClosed}
        onValueChange={change}
        disabled={isLoading || isSaving}
        accessibilityLabel={t("desktopBackground.keepRunning.label")}
        testID="keep-running-toggle"
      />
    </SettingsRow>
  );
}

function KeepAwakeWhileAgentsRow() {
  const { t } = useTranslation();
  const { settings, isLoading, isSaving, updateSettings } = useDesktopSettings();
  const change = useCallback(
    (keepAwakeWhileAgents: boolean) => {
      void updateSettings({ background: { keepAwakeWhileAgents } }).catch(() => {
        // useDesktopSettings owns the user-visible IPC error.
      });
    },
    [updateSettings],
  );
  return (
    <SettingsRow
      label={t("desktopBackground.keepAwakeWhileAgents.label")}
      hint={t("desktopBackground.keepAwakeWhileAgents.hint")}
      testID="keep-awake-while-agents-setting"
    >
      <Switch
        value={isLoading ? null : settings.background.keepAwakeWhileAgents}
        onValueChange={change}
        disabled={isLoading || isSaving}
        accessibilityLabel={t("desktopBackground.keepAwakeWhileAgents.label")}
        testID="keep-awake-while-agents-toggle"
      />
    </SettingsRow>
  );
}

/** The model a Quick Ask chat starts with. Default is the new chat's usual one. */
function QuickAskModelChoice({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { settings, isLoading, updateSettings } = useDesktopSettings();
  const value = settings.background.quickAskModel;
  const change = useCallback(
    (quickAskModel: ModelChoiceValue | null) => {
      void updateSettings({ background: { quickAskModel } }).catch(() => {
        // useDesktopSettings owns the user-visible IPC error.
      });
    },
    [updateSettings],
  );
  const reset = useCallback(() => change(null), [change]);
  if (isLoading) return null;
  return (
    <>
      <ModelChoice
        serverId={serverId}
        value={value}
        onChange={change}
        placeholder={t("desktopBackground.model.default")}
      />
      {value ? (
        <Button variant="ghost" onPress={reset} testID="quick-ask-model-default">
          {t("desktopBackground.model.useDefault")}
        </Button>
      ) : null}
    </>
  );
}

function ShortcutRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const platform = navigator.platform.startsWith("Mac") ? "darwin" : "other";
  const [listening, setListening] = useState(false);
  const status = useFetchQuery({
    queryKey: STATUS_KEY,
    queryFn: () => getQuickAskBridge()!.status(),
    retry: false,
    staleTimeMs: 0,
    dataShape: "value",
  });
  const save = useMutation({
    mutationFn: (accelerator: string | null) => getQuickAskBridge()!.setShortcut(accelerator),
    onSuccess: (result) =>
      client.setQueryData(STATUS_KEY, {
        accelerator: result.accelerator,
        registered: result.registered,
      }),
  });
  const { mutate, reset } = save;

  useEffect(() => {
    if (!listening) return;
    const bridge = getQuickAskBridge();
    // The held keys are let go while listening, so pressing them reaches this window.
    void bridge?.captureShortcut(true);
    const keyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        setListening(false);
        return;
      }
      const accelerator = shortcutFromEvent(event, platform === "darwin");
      if (!accelerator) return;
      setListening(false);
      mutate(accelerator);
    };
    window.addEventListener("keydown", keyDown, true);
    return () => {
      window.removeEventListener("keydown", keyDown, true);
      void bridge?.captureShortcut(false);
    };
  }, [listening, mutate, platform]);

  const listen = useCallback(() => {
    reset();
    setListening(true);
  }, [reset]);
  const turnOff = useCallback(() => {
    setListening(false);
    mutate(null);
  }, [mutate]);

  const accelerator = status.data?.accelerator ?? null;
  const unavailable = Boolean(accelerator && status.data?.registered === false);
  let error: string | undefined;
  if (save.data?.accepted === false) error = t("desktopBackground.shortcut.refused");
  else if (save.isError || status.isError) error = t("desktopBackground.shortcut.failed");
  else if (unavailable) error = t("desktopBackground.shortcut.taken");
  let current = t("desktopBackground.shortcut.off");
  if (listening) current = t("desktopBackground.shortcut.listening");
  else if (accelerator) current = shortcutLabel(accelerator, platform);

  return (
    <SettingsRow
      label={t("desktopBackground.shortcut.label")}
      hint={t("desktopBackground.shortcut.hint")}
      error={error}
      stackOnCompact
      testID="quick-ask-shortcut-setting"
    >
      <View style={styles.actions}>
        <QuickAskModelChoice serverId={serverId} />
        <Button
          variant={listening ? "secondary" : "outline"}
          onPress={listen}
          disabled={status.isPending || save.isPending}
          loading={status.isPending || save.isPending}
          textStyle={accelerator && !listening ? styles.shortcut : undefined}
          accessibilityLabel={t("desktopBackground.shortcut.change")}
          testID="quick-ask-shortcut-change"
        >
          {current}
        </Button>
        {accelerator ? (
          <Button
            variant="ghost"
            onPress={turnOff}
            disabled={save.isPending}
            testID="quick-ask-shortcut-off"
          >
            {t("desktopBackground.shortcut.turnOff")}
          </Button>
        ) : null}
      </View>
    </SettingsRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    alignItems: "center",
  },
  shortcut: { fontFamily: theme.fontFamily.mono },
}));
