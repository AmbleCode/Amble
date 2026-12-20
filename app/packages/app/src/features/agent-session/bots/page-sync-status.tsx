import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useBotsPageSync, type BotsPageSyncTarget } from "./page-sync";
import type { DotsWorkspaceActions } from "./dot-home";
import { styles } from "./styles";

const unavailable = async () => null;
const labels = {
  offline: "Computer offline · device edits retained",
  loading: "Checking computer pages…",
  paused: "Page refresh paused",
  error: "Could not check computer pages",
  ready: "Computer pages checked",
};
function needsAttention({ code, result }: ReturnType<typeof useBotsPageSync>["state"]): boolean {
  return (
    !!code ||
    !!result?.conflictPageIds.length ||
    !!result?.missingPageIds.length ||
    !!result?.pendingPageIds.length
  );
}

/** A read-only refresh never shares device text or resolves a conflict. */
export function BotsPageSyncStatus({
  target,
  active,
  actions,
}: {
  target: BotsPageSyncTarget | null;
  active: boolean;
  actions: DotsWorkspaceActions;
}) {
  const { t } = useTranslation();
  const available =
    !!target &&
    !!actions.hosts?.some((host) => host.serverId === target.serverId && host.available);
  const { state, refresh } = useBotsPageSync({
    target,
    active,
    available,
    reconcileSpace: actions.reconcileSpace ?? unavailable,
  });
  if (!target || !actions.reconcileSpace) return null;
  const result = state.result;
  // Nothing to act on: the Space's own Refresh computer pages button is enough.
  if (state.status === "ready" && !needsAttention(state)) return null;
  return (
    <View style={styles.section} testID="bot-page-sync-status">
      <View style={styles.between}>
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {t(labels[state.status])}
        </Text>
        <Button
          size="sm"
          variant="ghost"
          disabled={!active || !available || state.status === "loading"}
          onPress={refresh}
        >
          {t("Refresh pages")}
        </Button>
      </View>
      {!!result?.conflictPageIds.length && (
        <Text style={styles.error}>
          {t(
            "{{count}} page conflicts. Open each page and review Load computer version; device drafts are retained.",
            { count: result.conflictPageIds.length },
          )}
        </Text>
      )}
      {!!result?.missingPageIds.length && (
        <Text style={styles.muted}>
          {t("{{count}} shared pages are missing on the computer. Device copies are retained.", {
            count: result.missingPageIds.length,
          })}
        </Text>
      )}
      {!!result?.pendingPageIds.length && (
        <Text style={styles.muted}>
          {t(
            "{{count}} page operations need recovery. Open the page and retry its retained Share or Delete action.",
            { count: result.pendingPageIds.length },
          )}
        </Text>
      )}
      {!!state.code && (
        <Text selectable style={styles.error}>
          {state.code}
        </Text>
      )}
    </View>
  );
}
