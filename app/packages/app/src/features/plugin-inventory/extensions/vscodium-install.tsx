import { useCallback, useEffect, useRef, useState } from "react";
import { Text } from "react-native";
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

const progressLabels: Partial<Record<Snapshot["phase"], string>> = {
  checking: "Checking installation…",
  confirming: "Confirm in the desktop dialog",
  downloading: "Downloading…",
  verifying: "Verifying and installing…",
  removing: "Removing IDE…",
};

/**
 * Downloads the desktop IDE from the panel that needs it. The desktop process
 * owns the confirmation dialog, the pinned source and its checksum.
 */
export function VscodiumInstall({ bridge = getDesktopHost()?.extensions }: { bridge?: Bridge }) {
  const { t } = useTranslation();
  const available = isMacAppStoreDesktop() ? undefined : bridge;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState(false);
  // A read that started before the latest request must not overwrite its answer.
  const epoch = useRef(0);

  const request = useCallback(
    async (action: Action) => {
      if (!available) return;
      const current = action === "get" ? epoch.current : ++epoch.current;
      try {
        const next = await available.vscodium({ action });
        if (current !== epoch.current) return;
        setSnapshot(next);
        setFailed(false);
        // The panel switches to the IDE as soon as the shared installed state flips.
        if (next.installed) await refreshVscodiumIdeAvailability(true);
      } catch {
        if (current === epoch.current) setFailed(true);
      }
    },
    [available],
  );

  useEffect(() => {
    void request("get");
    const timer = setInterval(() => void request("get"), POLL_MS);
    return () => clearInterval(timer);
  }, [request]);

  const install = useCallback(() => void request("install"), [request]);
  const cancel = useCallback(() => void request("cancel"), [request]);

  if (!available) {
    return (
      <Text style={styles.hint}>{t("The IDE is unavailable in the Mac App Store edition.")}</Text>
    );
  }
  if (snapshot?.phase === "unsupported") {
    return <Text style={styles.hint}>{t("This computer architecture is not supported")}</Text>;
  }

  const progress = snapshot ? progressLabels[snapshot.phase] : progressLabels.checking;
  const percent =
    snapshot?.phase === "downloading" && snapshot.downloadBytes
      ? ` ${Math.floor((snapshot.downloadedBytes / snapshot.downloadBytes) * 100)}%`
      : "";
  const size = snapshot?.downloadBytes
    ? ` · ${Math.ceil(snapshot.downloadBytes / 1024 ** 2)} MB`
    : "";
  return (
    <>
      <Text style={styles.hint}>
        {t("Download it from VSCodium's official GitHub release to edit files here.")}
      </Text>
      {progress ? (
        <Text accessibilityLiveRegion="polite" style={styles.hint}>
          {t(progress)}
          {percent}
        </Text>
      ) : null}
      {failed || snapshot?.phase === "failed" ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {t("Could not download the IDE. Try again.")}
        </Text>
      ) : null}
      <Button disabled={Boolean(progress)} onPress={install} testID="vscodium-ide-download">
        {`${t("Download IDE")}${size}`}
      </Button>
      {snapshot?.phase === "downloading" ? (
        <Button variant="ghost" onPress={cancel} testID="vscodium-ide-cancel">
          {t("Cancel download")}
        </Button>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
  error: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
}));
