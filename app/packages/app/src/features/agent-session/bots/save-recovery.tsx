// What a person can do when this device could not save, or load, its Bots. Both layouts show it.
import * as Clipboard from "expo-clipboard";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/utils/confirm-dialog";
import { dotsRepository as repository } from "./device-store";
import type { DotsSnapshot } from "./repository";
import { useChordsStyles } from "./styles";

export interface BotsSaveRecoveryPorts {
  retry(): void;
  copyBackup(): void;
  reloadSaved(): void;
}

export function useBotsSaveRecovery(
  snapshot: DotsSnapshot,
  say: (message: string) => void,
): BotsSaveRecoveryPorts {
  return useMemo(
    () => ({
      retry: () => void (snapshot.ready ? repository.flush() : repository.load()),
      copyBackup: () => {
        void Clipboard.setStringAsync(JSON.stringify(snapshot.data, null, 2)).then(
          () => say("All Bots data copied, including pages and task drafts."),
          () => say("Could not copy backup. Your edits are still here. DOTS_BACKUP_FAILED"),
        );
      },
      reloadSaved: () => {
        const confirmedData = repository.getSnapshot().data;
        void (async () => {
          if (
            await confirmDialog({
              title: "Load saved Bots?",
              message:
                "This replaces your current local edits with the saved version. Copy all Bots data first to keep a backup.",
              confirmLabel: "Load saved version",
              destructive: true,
            })
          ) {
            if (repository.getSnapshot().data !== confirmedData)
              say(
                "Your edits changed while confirming. Choose Load saved version again to replace them.",
              );
            else await repository.reloadSaved();
          }
        })();
      },
    }),
    [snapshot.ready, snapshot.data, say],
  );
}

function saveNotice(status: DotsSnapshot["status"], ready: boolean): string {
  if (status === "conflict")
    return "Bots changed in another window. Your edits are still here. Copy a backup before loading the saved version.";
  if (ready) return "Could not save Bots. Your edits are still here. Retry or copy a backup.";
  return "Could not load saved Bots. Existing data has been kept. Retry to load it.";
}

/** Nothing while saving works. */
export function BotsSaveRecovery({
  snapshot,
  retry,
  copyBackup,
  reloadSaved,
}: { snapshot: DotsSnapshot } & BotsSaveRecoveryPorts) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const { status, ready, code } = snapshot;
  if (status !== "error" && status !== "conflict") return null;
  return (
    <View style={styles.notice}>
      <Text accessibilityRole="alert" style={styles.error}>
        {t(saveNotice(status, ready))}
      </Text>
      <Text selectable style={styles.muted}>
        {code}
      </Text>
      <View style={styles.row}>
        {status !== "conflict" && (
          <Button size="sm" variant="outline" onPress={retry}>
            {t("Retry")}
          </Button>
        )}
        {ready && (
          <Button size="sm" variant="outline" onPress={copyBackup}>
            {t("Copy all Bots data")}
          </Button>
        )}
        {status === "conflict" && (
          <Button size="sm" variant="outline" onPress={reloadSaved}>
            {t("Load saved version")}
          </Button>
        )}
      </View>
    </View>
  );
}
