import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { createProviderHistoryModel, type ProviderHistoryClient } from "./model";

interface AddAllChatsProps {
  client: ProviderHistoryClient;
  provider: { provider: string; label: string };
  /** Chats were added, so the list of sessions is out of date. */
  onAdded: () => void;
}

/**
 * Adds every saved chat of one provider on the computer, in all its folders. One explicit press
 * starts it; Stop waits for the chat being added, and leaving the list stops it the same way.
 */
export function AddAllChats({ client, provider, onAdded }: AddAllChatsProps) {
  const { t } = useTranslation();
  const model = useMemo(() => createProviderHistoryModel(client), [client]);
  useEffect(() => {
    model.activate();
    return () => model.dispose();
  }, [model]);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const busy = state.status === "discovering" || state.status === "adding";
  const start = useCallback(() => void model.start(provider.provider), [model, provider.provider]);
  // Once at the end of each run, so the sessions that were added leave the list.
  useEffect(() => {
    if (!busy && state.added > 0) onAdded();
  }, [busy, state.added, onAdded]);
  if (state.status === "idle") {
    return (
      <View style={styles.block}>
        <Button variant="outline" size="sm" onPress={start} testID="import-session-add-all">
          {t("importSession.addAll.action", { provider: provider.label })}
        </Button>
        <Text style={styles.hint}>
          {t("importSession.addAll.hint", { provider: provider.label })}
        </Text>
      </View>
    );
  }
  return (
    <View
      style={styles.block}
      accessibilityLiveRegion="polite"
      testID="import-session-add-all-progress"
    >
      <Text style={styles.title}>{t(`importSession.addAll.states.${state.status}`)}</Text>
      <Text style={styles.hint}>{t("importSession.addAll.added", { count: state.added })}</Text>
      {state.failed > 0 ? (
        <Text style={styles.hint}>{t("importSession.addAll.failed", { count: state.failed })}</Text>
      ) : null}
      {state.error ? (
        <Text style={styles.hint}>{t(`importSession.addAll.errors.${state.error}`)}</Text>
      ) : null}
      {busy ? (
        <Button variant="ghost" size="sm" onPress={model.stop} testID="import-session-add-all-stop">
          {t("importSession.addAll.stop")}
        </Button>
      ) : null}
      {!busy && state.status !== "complete" ? (
        <Button size="sm" onPress={start} testID="import-session-add-all-retry">
          {t("importSession.addAll.resume")}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  block: { gap: theme.spacing[2], alignItems: "flex-start" },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
}));
