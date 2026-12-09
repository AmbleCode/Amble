import { useMemo, type ReactElement } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useAgentProfileDraftIntent, type MaterializedAgentProfile } from "@/agent-profiles";
import { Button } from "@/components/ui/button";

export interface DraftLaunchProfile {
  key: string;
  value: MaterializedAgentProfile;
}

type ComposerReadiness = { initialProfileReady?: boolean } | null | undefined;

/**
 * The profile or model chosen for one draft before its composer opened, for example by a Bot.
 * The message is held until that choice is applied, so it never goes out on another model.
 */
export function useDraftLaunchChoice(draftId: string | undefined, serverId: string) {
  const intent = useAgentProfileDraftIntent(draftId, serverId);
  const profile = useMemo<DraftLaunchProfile | undefined>(
    () =>
      intent.setup
        ? {
            key: JSON.stringify([draftId, serverId, intent.setup]),
            value: {
              provider: intent.setup.provider,
              modelId: intent.setup.model ?? "",
              modeId: intent.setup.modeId ?? "",
              thinkingOptionId: intent.setup.thinkingOptionId ?? "",
              options: intent.setup.providerOptions ?? {},
              systemPrompt: "",
            },
          }
        : undefined,
    [draftId, serverId, intent.setup],
  );
  const holds = (composer: ComposerReadiness) =>
    !intent.ready ||
    Boolean(intent.error) ||
    (Boolean(profile) && composer?.initialProfileReady !== true);
  const submitDisabled = (disabled: boolean | undefined, composer: ComposerReadiness) =>
    Boolean(disabled) || holds(composer);
  const render = (composer: ComposerReadiness): ReactElement | null => {
    if (!intent.ready || !holds(composer)) return null;
    return (
      <View style={styles.alert}>
        <Text style={styles.message} accessibilityRole="alert">
          {intent.error
            ? `The saved model settings could not be applied to this computer. Your draft stays here. (${intent.error})`
            : "Waiting for the saved provider and model. Reconnect this computer or choose current settings."}
        </Text>
        <View style={styles.actions}>
          {intent.error ? (
            <Button variant="outline" size="sm" onPress={intent.retry}>
              Retry model settings
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onPress={intent.discard}>
            Use current settings
          </Button>
        </View>
      </View>
    );
  };
  return { profile, holds, submitDisabled, render };
}

const styles = StyleSheet.create((theme) => ({
  alert: { gap: theme.spacing[2], paddingVertical: theme.spacing[2] },
  message: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  actions: { flexDirection: "row", gap: theme.spacing[2] },
}));
