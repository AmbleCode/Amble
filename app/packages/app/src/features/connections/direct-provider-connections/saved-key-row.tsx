import { useCallback } from "react";
import { Text, View } from "react-native";
import type { ProviderApiKeyEntry as ProviderKeyEntry } from "@getpaseo/protocol/provider-keys";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { StyleSheet } from "react-native-unistyles";
import { checksKeyCredentials } from "./key-sources";

export function savedKeyStatus(entry: ProviderKeyEntry): string {
  if (!checksKeyCredentials(entry.provider))
    return entry.enabled
      ? "Enabled · Key unverified"
      : "Saved, unverified · No supported key check";
  return entry.enabled ? "Enabled" : "Inactive · Verify before enabling";
}

export function SavedKeyRow({
  entry,
  busy,
  canManage,
  supported,
  supportsEdit,
  onToggle,
  onEdit,
  onRemove,
}: {
  entry: ProviderKeyEntry;
  busy: boolean;
  canManage: boolean;
  supported: boolean;
  supportsEdit: boolean;
  onToggle: (entry: ProviderKeyEntry) => Promise<void>;
  onEdit: (entry: ProviderKeyEntry) => void;
  onRemove: (entry: ProviderKeyEntry) => Promise<void>;
}) {
  const toggle = useCallback(() => void onToggle(entry), [entry, onToggle]);
  const edit = useCallback(() => onEdit(entry), [entry, onEdit]);
  const remove = useCallback(() => void onRemove(entry), [entry, onRemove]);
  return (
    <View style={styles.keyRow} testID={`direct-key-${entry.id}`}>
      <Text style={settingsStyles.rowTitle}>{entry.name}</Text>
      <Text style={styles.muted}>{savedKeyStatus(entry)}</Text>
      {canManage ? (
        <View style={styles.keyActions}>
          {supported && (entry.enabled || checksKeyCredentials(entry.provider)) ? (
            <Button size="sm" variant="ghost" disabled={busy} onPress={toggle}>
              {entry.enabled ? "Disable" : "Verify and enable"}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" disabled={busy} onPress={edit}>
            {supportsEdit ? "Edit" : "Replace"}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onPress={remove}>
            Remove
          </Button>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  keyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  keyActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[1],
  },
}));
