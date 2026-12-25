import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { getDesktopHost, type DesktopHostBridge } from "@/desktop/host";
import { isMacAppStoreDesktop } from "@/features/host-presence/host-distribution";
import { refreshVscodiumIdeAvailability } from "./vscodium-availability";

type Bridge = NonNullable<DesktopHostBridge["extensions"]>;
type Snapshot = Awaited<ReturnType<Bridge["vscodium"]>>;
type Action = Parameters<Bridge["vscodium"]>[0]["action"];

const POLL_MS = 1000;

/**
 * Removes this computer's downloaded IDE engine. Desktop only; reading the status never
 * starts an engine, and the desktop process owns the confirmation and refuses while in use.
 */
export function VscodiumRemove({ bridge = getDesktopHost()?.extensions }: { bridge?: Bridge }) {
  const { t } = useTranslation();
  const available = isMacAppStoreDesktop() ? undefined : bridge;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [requested, setRequested] = useState(false);
  const installed = useRef(false);
  // A read that started before the latest request must not overwrite its answer.
  const epoch = useRef(0);

  const request = useCallback(
    async (action: Action) => {
      if (!available) return;
      const current = action === "get" ? epoch.current : ++epoch.current;
      try {
        const next = await available.vscodium({ action });
        if (current !== epoch.current) return;
        const removed = installed.current && !next.installed;
        installed.current = next.installed;
        setSnapshot(next);
        if (removed) await refreshVscodiumIdeAvailability(true);
      } catch {
        // The next poll reads the status again.
      }
    },
    [available],
  );

  useEffect(() => {
    void request("get");
    const timer = setInterval(() => void request("get"), POLL_MS);
    return () => clearInterval(timer);
  }, [request]);

  const remove = useCallback(() => {
    setRequested(true);
    void request("remove");
  }, [request]);

  if (!available || !snapshot?.installed) return null;
  const removing = snapshot.phase === "removing";
  let problem: string | null = null;
  if (snapshot.code === "IDE_IN_USE")
    problem = t("The IDE is in use. Quit and reopen Amble, then try again.");
  else if (requested && snapshot.phase === "failed")
    problem = t("Could not remove the IDE. Try again.");
  return (
    <View style={styles.block}>
      <Text style={styles.hint}>{t("The VSCodium IDE is installed on this computer.")}</Text>
      {problem ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {problem}
        </Text>
      ) : null}
      <Button variant="outline" disabled={removing} onPress={remove} testID="vscodium-ide-remove">
        {removing ? t("Removing IDE…") : t("Remove IDE")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  block: { alignItems: "flex-start", gap: theme.spacing[2], marginBottom: theme.spacing[4] },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
