import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getProviderIcon, type ProviderIconComponent } from "@/components/provider-icons";
import { resolveProviderIconName } from "@/components/provider-icon-name";
import { createProviderHistoryModel, type ProviderHistoryClient } from "./model";

const APP_ICON_SIZE = 40;
const APP_BUTTON_WIDTH = 150;

interface ProviderHistoryPanelProps {
  client: ProviderHistoryClient | null;
  scopeKey: string;
  serverId?: string | null;
  active: boolean;
  providers: readonly { provider: string; label: string }[];
  readiness: "loading" | "ready" | "unsupported";
  onDone: () => void;
  onImportFile?: () => void;
}
export function ProviderHistoryPanel({ scopeKey, ...props }: ProviderHistoryPanelProps) {
  return <ProviderHistoryBody key={scopeKey} {...props} />;
}
function ProviderHistoryBody({
  client,
  serverId,
  active,
  providers,
  readiness,
  onDone,
  onImportFile,
}: Omit<ProviderHistoryPanelProps, "scopeKey">) {
  const { t } = useTranslation();
  const model = useMemo(() => createProviderHistoryModel(client), [client]);
  useEffect(() => {
    model.activate();
    return () => model.dispose();
  }, [model]);
  useEffect(() => {
    if (!active) model.stop();
  }, [active, model]);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const [consumer, setConsumer] = useConsumerChoice(model);
  const chooseChatGPT = useCallback(() => setConsumer("chatgpt"), [setConsumer]);
  const chooseClaude = useCallback(() => setConsumer("claude"), [setConsumer]);
  const busy = state.status === "discovering" || state.status === "adding";
  const retry = useCallback(() => {
    if (state.provider) void model.start(state.provider);
  }, [model, state.provider]);
  if (!active) return null;
  return (
    <View style={styles.panel} testID="provider-history-panel">
      <Text style={styles.hint}>{t("importSession.apps.hint")}</Text>
      <Text style={styles.title}>{t("importSession.apps.codingSessions")}</Text>
      <View style={styles.apps}>
        {providers.map((provider) => (
          <ProviderChoice
            key={provider.provider}
            provider={provider}
            serverId={serverId}
            disabled={busy || readiness !== "ready" || !client}
            selected={!consumer && state.provider === provider.provider}
            onChoose={setConsumer}
            model={model}
          />
        ))}
      </View>
      <Text style={styles.title}>{t("importSession.apps.webChats")}</Text>
      <View style={styles.apps}>
        <AppIconChoice
          label="ChatGPT"
          icon={getProviderIcon("codex")}
          selected={consumer === "chatgpt"}
          disabled={busy}
          onPress={chooseChatGPT}
          testID="provider-history-chatgpt"
        />
        <AppIconChoice
          label={t("importSession.apps.claudeWeb")}
          icon={getProviderIcon("claude")}
          selected={consumer === "claude"}
          disabled={busy}
          onPress={chooseClaude}
          testID="provider-history-claude-web"
        />
      </View>
      {!client ? <Text style={styles.hint}>{t("importSession.status.connectHost")}</Text> : null}
      {readiness !== "ready" ? (
        <Text style={styles.hint}>
          {t(
            readiness === "loading"
              ? "importSession.apps.loading"
              : "importSession.apps.updateHost",
          )}
        </Text>
      ) : null}
      {consumer && (
        <View style={styles.result} testID="provider-history-consumer-unavailable">
          <Text style={styles.hint}>
            {consumer === "chatgpt" ? "ChatGPT" : t("importSession.apps.claudeWeb")}
          </Text>
          <Text style={styles.title}>{t("importSession.apps.unavailable")}</Text>
          <Text style={styles.hint}>{t(`importSession.apps.${consumer}Unavailable`)}</Text>
          {onImportFile ? (
            <Button variant="ghost" onPress={onImportFile} testID="provider-history-file-fallback">
              {t("importSession.apps.fileFallback")}
            </Button>
          ) : null}
        </View>
      )}
      {!consumer && state.status !== "idle" && (
        <View
          style={styles.result}
          accessibilityLiveRegion="polite"
          testID="provider-history-progress"
        >
          <Text style={styles.hint}>
            {providers.find((provider) => provider.provider === state.provider)?.label ??
              state.provider}
          </Text>
          <Text style={styles.title}>{t(`importSession.apps.states.${state.status}`)}</Text>
          <Text style={styles.hint}>{t("importSession.apps.added", { count: state.added })}</Text>
          {state.failed > 0 ? (
            <Text style={styles.hint}>
              {t("importSession.apps.failed", { count: state.failed })}
            </Text>
          ) : null}
          {state.error ? (
            <Text style={styles.hint}>{t(`importSession.apps.errors.${state.error}`)}</Text>
          ) : null}
          {busy ? (
            <Button variant="ghost" onPress={model.stop} testID="provider-history-stop">
              {t("importSession.apps.stop")}
            </Button>
          ) : (
            <View style={styles.actions}>
              {state.status !== "complete" ? (
                <Button onPress={retry} testID="provider-history-retry">
                  {t("importSession.apps.resume")}
                </Button>
              ) : null}
              <Button
                variant={state.status === "complete" ? "default" : "ghost"}
                onPress={onDone}
                testID="provider-history-done"
              >
                {t("importSession.bulk.done")}
              </Button>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function useConsumerChoice(model: ReturnType<typeof createProviderHistoryModel>) {
  const [consumer, setConsumer] = useState<"chatgpt" | "claude" | null>(null);
  useEffect(() => setConsumer(null), [model]);
  return [consumer, setConsumer] as const;
}
function ProviderChoice({
  provider,
  serverId,
  disabled,
  selected,
  onChoose,
  model,
}: {
  provider: { provider: string; label: string };
  serverId?: string | null;
  disabled: boolean;
  selected: boolean;
  onChoose: (value: "chatgpt" | "claude" | null) => void;
  model: ReturnType<typeof createProviderHistoryModel>;
}) {
  const choose = useCallback(() => {
    onChoose(null);
    void model.start(provider.provider);
  }, [model, onChoose, provider.provider]);
  const iconName = resolveProviderIconName(provider.provider, serverId ?? undefined);
  return (
    <AppIconChoice
      label={provider.label}
      caption={iconName.kind === "bot" || iconName.kind === "svg" ? provider.label : undefined}
      icon={getProviderIcon(provider.provider, serverId)}
      selected={selected}
      disabled={disabled}
      onPress={choose}
      testID={`provider-history-app-${provider.provider}`}
    />
  );
}
function AppIconChoice({
  label,
  caption,
  icon: Icon,
  selected,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  caption?: string;
  icon: ProviderIconComponent;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  testID: string;
}) {
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const renderIcon = useCallback(
    (color: string) => <Icon size={APP_ICON_SIZE} color={color} />,
    [Icon],
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild disabled={disabled}>
        <Button
          variant={selected ? "secondary" : "outline"}
          accessibilityLabel={label}
          accessibilityState={accessibilityState}
          leftIcon={renderIcon}
          style={styles.appButton}
          textStyle={styles.appButtonText}
          disabled={disabled}
          onPress={onPress}
          testID={testID}
        >
          {caption ?? label}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" testID={`${testID}-hint`}>
        <Text style={styles.tooltipText}>{label}</Text>
      </TooltipContent>
    </Tooltip>
  );
}
const styles = StyleSheet.create((theme) => ({
  panel: { gap: theme.spacing[4], paddingVertical: theme.spacing[3] },
  apps: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  appButton: {
    minWidth: APP_BUTTON_WIDTH,
    maxWidth: "100%",
    justifyContent: "flex-start",
    paddingVertical: theme.spacing[2],
  },
  appButtonText: { flexShrink: 1, flexWrap: "wrap" },
  tooltipText: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  result: {
    gap: theme.spacing[2],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[4],
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
