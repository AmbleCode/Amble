import { useCallback, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { AppearanceText as Text } from "@/appearance/text";
import { Button } from "@/components/ui/button";
import { getDesktopHost, type DesktopScreenAskPickerState } from "@/desktop/host";
import { ModelChoice, type ModelChoiceValue } from "@/features/models/model-choice/model-choice";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";

const getBridge = () => getDesktopHost()?.screenAskPicker ?? null;

export function isScreenAskPickerWindow(): boolean {
  return getBridge() !== null;
}

/**
 * The whole page of the model picker window that "Ask about your screen" opens over its overlay.
 * It is never given what was captured: only which models can answer, and it sends back a choice.
 */
export function ScreenAskPickerWindow() {
  const { t } = useTranslation();
  const serverId = useLocalDaemonServerId();
  const [state, setState] = useState<DesktopScreenAskPickerState | null>(null);

  useEffect(() => {
    const bridge = getBridge();
    if (!bridge) return;
    const stop = bridge.onState(setState);
    void bridge.ready().then(setState);
    return stop;
  }, []);

  const done = useCallback(() => void getBridge()?.act({ type: "done" }), []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // An open list takes Escape first.
      if (event.key === "Escape" && !event.defaultPrevented) done();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [done]);

  return (
    <View style={styles.page}>
      {state && serverId ? (
        <Choice serverId={serverId} state={state} onDone={done} />
      ) : (
        <Text style={styles.hint}>{t("desktopBackground.model.loading")}</Text>
      )}
    </View>
  );
}

function Choice({
  serverId,
  state,
  onDone,
}: {
  serverId: string;
  state: DesktopScreenAskPickerState;
  onDone(): void;
}) {
  const { t } = useTranslation();
  const { entries } = useProvidersSnapshot(serverId);
  const usable = useMemo(
    () => ({
      models: new Map(
        state.targets.map((target) => [
          target.provider,
          new Set(target.models.map((model) => model.id)),
        ]),
      ),
      reason: t("desktopBackground.model.cannotAnswer"),
    }),
    [state.targets, t],
  );
  const value = useMemo<ModelChoiceValue | null>(
    () =>
      state.provider && state.model
        ? {
            provider: state.provider,
            model: state.model,
            thinkingOptionId: state.thinkingOptionId,
          }
        : null,
    [state.model, state.provider, state.thinkingOptionId],
  );
  const choose = useCallback(
    (next: ModelChoiceValue) => {
      void getBridge()?.act({ type: "choose", ...next });
      // Nothing else to pick for a model with one effort: hand the person back their question.
      const model = entries
        ?.find((entry) => entry.provider === next.provider)
        ?.models?.find((entry) => entry.id === next.model);
      const moreToPick = state.effort && (model?.thinkingOptions?.length ?? 0) > 1;
      if (!moreToPick || next.thinkingOptionId) onDone();
    },
    [entries, onDone, state.effort],
  );
  // The list is up as soon as the models are, so the button in the overlay is one click.
  if (!entries) return <Text style={styles.hint}>{t("desktopBackground.model.loading")}</Text>;
  return (
    <View style={styles.bar}>
      <ModelChoice
        serverId={serverId}
        value={value}
        onChange={choose}
        placeholder={t("desktopBackground.model.choose")}
        usable={usable}
        showEffort={state.effort}
        defaultOpen
      />
      <Button onPress={onDone} testID="screen-ask-picker-done">
        {t("desktopBackground.model.done")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  page: {
    flex: 1,
    justifyContent: "flex-end",
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface0,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  hint: { color: theme.colors.foregroundMuted },
}));
