import { Text } from "react-native";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { styles } from "../styles";
import type { BotsChatMetadata } from "./controller";

export function BotsChatSyncControls({
  state,
  onRefresh,
}: {
  state: "idle" | "loading" | "ready" | "partial" | "offline" | "failed";
  onRefresh(): void;
}) {
  const { t } = useTranslation();
  return (
    <Button
      variant="ghost"
      size="sm"
      style={styles.navIconControl}
      leftIcon={RefreshCw}
      disabled={state === "loading"}
      onPress={onRefresh}
      accessibilityLabel={t(
        state === "partial" || state === "failed"
          ? "Retry conversation sync"
          : "Refresh conversations",
      )}
    />
  );
}
export function BotsChatSyncStatus({
  state,
}: {
  state: "idle" | "loading" | "ready" | "partial" | "offline" | "failed";
}) {
  const { t } = useTranslation();
  let message = "";
  if (state === "loading") message = "Refreshing conversation names…";
  else if (state === "offline") message = "Computer offline. Saved conversations are retained.";
  else if (state === "partial" || state === "failed")
    message = "Some conversations could not be refreshed. Retry when connected.";
  if (!message) return null;
  return (
    <Text style={styles.muted} accessibilityLiveRegion="polite">
      {t(message)}
    </Text>
  );
}
export function BotsChatMetadataStatus({ metadata }: { metadata: BotsChatMetadata | null }) {
  const { t } = useTranslation();
  if (!metadata) return null;
  let label = "";
  if (metadata.state === "archived") label = "Archived · Open History to restore";
  else if (metadata.state === "missing") label = "Unavailable · Saved link retained";
  else if (metadata.state === "offline") label = "Offline · Last known name";
  else if (metadata.state === "failed") label = "Sync failed · Last known name";
  return (
    <>
      {metadata.updatedAt !== null && (
        <Text style={styles.muted}>{new Date(metadata.updatedAt).toLocaleString()}</Text>
      )}
      {!!label && <Text style={styles.muted}>{t(label)}</Text>}
    </>
  );
}
