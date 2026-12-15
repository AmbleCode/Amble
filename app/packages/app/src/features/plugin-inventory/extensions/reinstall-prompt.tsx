import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { isOfficialPlugin, officialPluginSource, type OfficialPluginId } from "./official-plugins";

type PromptState = { kind: "idle" } | { kind: "installing" } | { kind: "failed"; message: string };

const NAMES: Record<OfficialPluginId, string> = {
  "amble-design": "Amble Design",
  "video-editor": "Video editor",
};

function failureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message.trim() : "";
  return message || "Amble could not install this plugin. Try again.";
}

/**
 * One-click reinstall for Amble Design and Video Editor after the installer stopped carrying them
 * (2026-12-02). The host lists only the ones that were turned on; nothing downloads until the
 * person chooses Reinstall, and each install is the same request as Install in the Plugins list.
 */
export function ReinstallPrompt({
  enabled = true,
  serverId,
  onInstalled,
}: {
  /** False where the page lists no add-ons (the community plugin view). */
  enabled?: boolean;
  serverId?: string;
  onInstalled?: () => void;
}) {
  const { t } = useTranslation();
  const id = serverId?.trim() ?? "";
  const client = useHostRuntimeClient(id);
  const connected = useHostRuntimeIsConnected(id);
  // COMPAT(pluginAddonDownload): added in v0.2.0; remove gate after 2027-11-02.
  const featured = useHostFeature(id, "pluginAddonDownload");
  const offers = useFetchQuery({
    queryKey: ["plugin-reinstall-offers", id] as const,
    queryFn: async () => {
      if (!client) throw new Error("Plugin host is offline");
      return client.listPluginReinstallOffers();
    },
    enabled: Boolean(enabled && id && client && connected && featured),
    dataShape: "list",
    staleTimeMs: 30_000,
  });
  const [dismissed, setDismissed] = useState(false);
  const [state, setState] = useState<PromptState>({ kind: "idle" });
  const targets = useMemo(() => (offers.data ?? []).filter(isOfficialPlugin), [offers.data]);
  const { refetch } = offers;
  const reinstall = useCallback(() => {
    if (!client || state.kind === "installing") return;
    setState({ kind: "installing" });
    void (async () => {
      try {
        // One at a time: each is a large download, and the host serialises installs anyway.
        for (const target of targets) {
          await client.installPluginSource({ source: officialPluginSource(target) });
        }
        setState({ kind: "idle" });
      } catch (error) {
        setState({ kind: "failed", message: failureMessage(error) });
      } finally {
        onInstalled?.();
        void refetch();
      }
    })();
  }, [client, onInstalled, refetch, state.kind, targets]);
  const dismiss = useCallback(() => setDismissed(true), []);

  if (!enabled || dismissed || targets.length === 0) return null;
  const names = targets.map((target) => t(NAMES[target])).join(", ");
  const installing = state.kind === "installing";
  return (
    <View style={styles.prompt} testID="plugin-reinstall-prompt">
      <Text style={settingsStyles.rowTitle}>
        {t("{{names}} no longer come with the Amble installer", { names })}
      </Text>
      <Text style={settingsStyles.rowHint}>
        {t(
          "You had them turned on before this update. Reinstall them with one click; nothing downloads until you choose Reinstall.",
        )}
      </Text>
      {state.kind === "failed" ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {state.message}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button variant="default" size="sm" loading={installing} onPress={reinstall}>
          {state.kind === "failed" ? t("Try again") : t("Reinstall")}
        </Button>
        <Button variant="ghost" size="sm" disabled={installing} onPress={dismiss}>
          {t("Not now")}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  prompt: {
    gap: theme.spacing[2],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
