import { TextInput } from "@amble/plugin/client/ui";
import type { PluginTheme } from "@amble/plugin";
import { Text, View } from "react-native";
import { Action, type Styles } from "./controls";
import { configure } from "../shared/contracts";

export function ConnectionForm({
  origin,
  token,
  onOrigin,
  onToken,
  onSave,
  busy,
  saving,
  hostLabel,
  styles,
  theme,
}: {
  origin: string;
  token: string;
  onOrigin(value: string): void;
  onToken(value: string): void;
  onSave(): void;
  busy: boolean;
  saving: boolean;
  hostLabel: string;
  styles: Styles;
  theme: PluginTheme;
}) {
  const valid = configure.input.shape.origin.safeParse(origin).success;
  return (
    <View style={styles.group}>
      <Text style={styles.heading}>Tracking server on {hostLabel}</Text>
      <TextInput
        accessibilityLabel="Tracking server origin"
        value={origin}
        onChangeText={onOrigin}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={2048}
        placeholder="https://tracking.example.org"
        placeholderTextColor={theme.colors.foregroundMuted}
        style={styles.input}
      />
      <TextInput
        accessibilityLabel="Bearer token"
        value={token}
        onChangeText={onToken}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={4096}
        placeholder="Optional bearer token"
        placeholderTextColor={theme.colors.foregroundMuted}
        style={styles.input}
      />
      <Text style={styles.detail}>
        Saving replaces the connection. An empty token clears saved authentication. Credentials stay
        on the selected host.
      </Text>
      <Action
        styles={styles}
        primary
        label={saving ? "Saving…" : "Save connection"}
        disabled={busy || !valid}
        onPress={onSave}
      />
      {!valid ? (
        <Text style={styles.detail}>Enter the tracking server origin to continue.</Text>
      ) : null}
    </View>
  );
}

export function ConnectionDetails({
  connection,
  busy,
  onEdit,
  onDisconnect,
  styles,
}: {
  connection: { origin: string; authenticated: boolean };
  busy: boolean;
  onEdit(): void;
  onDisconnect(): void;
  styles: Styles;
}) {
  return (
    <View style={styles.group}>
      <Text style={styles.text}>Configured: {connection.origin}</Text>
      <Text style={styles.detail}>
        {connection.authenticated
          ? "Bearer authentication saved on this host."
          : "No bearer authentication configured."}
      </Text>
      <View style={styles.row}>
        <Action styles={styles} label="Configure connection" disabled={busy} onPress={onEdit} />
        <Action styles={styles} label="Disconnect" disabled={busy} onPress={onDisconnect} />
      </View>
    </View>
  );
}
