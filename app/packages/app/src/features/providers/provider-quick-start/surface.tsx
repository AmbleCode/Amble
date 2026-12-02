import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { OpenCodeDataNotice } from "@/features/providers/provider-information";

export function ProviderQuickStartContent({
  unavailable,
  noFreeModel = false,
  canSetUp,
  busy,
  error,
  onSetUp,
  onConnect,
  connectionState,
}: {
  unavailable: boolean;
  noFreeModel?: boolean;
  canSetUp: boolean;
  busy: boolean;
  error: string;
  onSetUp: () => void;
  onConnect: () => void;
  connectionState?: "empty" | "ready" | "loading" | "failed" | "offline";
}) {
  let title = unavailable ? "No AI providers are ready" : "No AI providers are connected";
  let description = canSetUp
    ? "Connect your provider, or let Amble set up OpenCode with a free model so you can start chatting."
    : "Connect a provider in AI & Agents, or ask someone with Full Access to set up OpenCode for free AI use.";
  let setupLabel = noFreeModel ? "Check OpenCode" : "Set up free AI";
  if (busy) setupLabel = "Preparing OpenCode…";
  if (noFreeModel) {
    title = "No free OpenCode model is available";
    description =
      "OpenCode is set up, but this computer hasn’t reported an available free model. Check OpenCode again or connect a provider.";
    if (!canSetUp)
      description =
        "OpenCode is set up, but this computer hasn’t reported an available free model. Connect a provider to choose another model.";
  }
  if (connectionState && !noFreeModel) {
    title = "";
    description = connectionDescription(connectionState, canSetUp);
  }
  return (
    <View style={styles.container} testID="provider-quick-start">
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {description ? <Text style={styles.body}>{description}</Text> : null}
      {unavailable && !connectionState ? (
        <Text style={styles.body}>Check your existing connections in AI & Agents.</Text>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.body}>
          {error}
        </Text>
      ) : null}
      <View style={styles.actions} testID="connect-ai-actions">
        {canSetUp ? (
          <Button size="md" variant="default" disabled={busy} onPress={onSetUp}>
            {setupLabel}
          </Button>
        ) : null}
        <Button
          size="md"
          variant={canSetUp ? "outline" : "default"}
          disabled={busy}
          onPress={onConnect}
        >
          Connect a provider
        </Button>
      </View>
      {canSetUp ? <OpenCodeDataNotice /> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[2], padding: theme.spacing[3] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  body: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "center",
    gap: theme.spacing[2],
  },
}));

function connectionDescription(
  state: "empty" | "ready" | "loading" | "failed" | "offline",
  canSetUp: boolean,
): string {
  if (state === "empty" && !canSetUp)
    return "Ask someone with Full Access to connect AI, or check existing connections.";
  const descriptions = {
    empty: "",
    ready: "",
    loading: "Checking available models…",
    failed: "Available models could not be checked. Check your existing connections.",
    offline: "This computer is offline. Reconnect to check its models.",
  };
  return descriptions[state];
}
