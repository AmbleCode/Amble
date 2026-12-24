import type { PluginTheme } from "@amble/plugin";
import { TextInput } from "@amble/plugin/client/react-native";
import { Text, View } from "react-native";
import { hintProvider, sources } from "../shared/presentation";
import type { ContextModel, ContextState } from "./model";
import { Detail, type DetailProps } from "./detail";
import { Action, type Styles } from "./ui";

function connectionCopy(connected: boolean | undefined): string {
  if (connected === true) return "Credential saved · Access checked when reading.";
  if (connected === false)
    return "Not connected. Open Settings → Integrations on this computer to save its credential.";
  return "Connection status is unavailable until this computer responds.";
}
export function ReadView({
  state,
  model,
  s,
  theme,
  hostLabel,
  onCopy,
}: {
  state: ContextState;
  model: ContextModel;
  s: Styles;
  theme: PluginTheme;
  hostLabel: string;
  onCopy: DetailProps["onCopy"];
}) {
  const provider = hintProvider(state.link);
  const connected = provider
    ? state.shelf?.connections.find((connection) => connection.provider === provider)?.connected
    : undefined;
  const busy = Boolean(state.busy);
  return (
    <View style={s.stack}>
      <Text style={s.text}>Link to read</Text>
      <TextInput
        accessibilityLabel="Link to read"
        placeholder="Paste a supported message, issue, PR or page link"
        placeholderTextColor={theme.colors.foregroundMuted}
        value={state.link}
        onChangeText={model.link}
        autoCorrect={false}
        autoCapitalize="none"
        multiline
        style={s.input}
        editable={!busy}
        maxLength={4096}
      />
      <View style={s.card}>
        <Text style={s.text}>What will be read</Text>
        <Text style={s.muted}>
          {provider
            ? sources[provider].reads
            : "Slack, Teams, Discord server messages, Linear issues, GitHub issues and PRs, or Notion pages. The host validates the exact link."}
        </Text>
        <Text style={s.muted}>
          Up to 40,000 characters. Uses the saved connection on {hostLabel}.
        </Text>
        <Text style={s.muted}>{connectionCopy(connected)}</Text>
      </View>
      <View style={s.row}>
        <Action
          s={s}
          primary={!state.review}
          disabled={busy || !state.link.trim()}
          onPress={model.read}
        >
          {state.busy === "read" ? "Reading…" : "Read link"}
        </Action>
        {state.busy === "read" ? (
          <Action s={s} onPress={model.cancel}>
            Dismiss read
          </Action>
        ) : null}
      </View>
      {state.review ? (
        <View style={s.stack}>
          <Text style={s.muted}>Unsaved review · Only Save to workspace keeps this excerpt.</Text>
          <Detail
            excerpt={state.review}
            s={s}
            model={model}
            hostLabel={hostLabel}
            busy={busy}
            onCopy={onCopy}
          />
        </View>
      ) : null}
    </View>
  );
}
