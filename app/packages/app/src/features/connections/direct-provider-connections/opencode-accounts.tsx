import { MultiAccountNotice } from "./multi-account-notice";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { ProviderApiKeyEntry as ProviderKeyEntry } from "@getpaseo/protocol/provider-keys";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import {
  openCodeAccountBuckets,
  openCodeKeyEntries,
  type OpenCodeAccountBucket,
} from "./opencode-buckets";
import { SavedKeyRow } from "./saved-key-row";

export function OpenCodeAccounts({
  entries,
  sources,
  canManage,
  busy,
  supported,
  supportsEdit,
  onAdd,
  onEdit,
  onRemove,
  onToggle,
}: {
  entries: readonly ProviderKeyEntry[];
  sources: readonly string[];
  canManage: boolean;
  busy: boolean;
  supported: boolean;
  supportsEdit: boolean;
  onAdd: (bucket: OpenCodeAccountBucket) => void;
  onEdit: (entry: ProviderKeyEntry) => void;
  onRemove: (entry: ProviderKeyEntry) => Promise<void>;
  onToggle: (entry: ProviderKeyEntry) => Promise<void>;
}) {
  const buckets = openCodeAccountBuckets(sources);
  if (buckets.length === 0) return null;
  return (
    <View style={styles.section} testID="opencode-accounts">
      <Text style={settingsStyles.rowTitle}>OpenCode accounts</Text>
      <Text style={styles.hint}>
        Go and Zen are separate account pools. Automatic switching uses the next account in the same
        pool when a limit or sign-in failure occurs.
      </Text>
      <MultiAccountNotice provider="opencode" />
      {buckets.map((bucket) => {
        const saved = openCodeKeyEntries(entries, bucket);
        return (
          <View
            key={bucket.id}
            style={styles.bucket}
            testID={`opencode-account-bucket-${bucket.id}`}
          >
            <View style={styles.bucketHeading}>
              <Text style={settingsStyles.rowTitle}>{bucket.label}</Text>
              <Text style={styles.hint}>
                {saved.length} {saved.length === 1 ? "account" : "accounts"}
              </Text>
            </View>
            {saved.map((entry) => (
              <SavedKeyRow
                key={entry.id}
                entry={entry}
                busy={busy}
                canManage={canManage}
                supported={supported}
                supportsEdit={supportsEdit}
                onToggle={onToggle}
                onEdit={onEdit}
                onRemove={onRemove}
              />
            ))}
            {canManage ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                accessibilityLabel={`Add ${bucket.label} account`}
                onPress={() => onAdd(bucket)}
              >
                Add {bucket.label} account
              </Button>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[3] },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  bucket: { gap: theme.spacing[2] },
  bucketHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
}));
