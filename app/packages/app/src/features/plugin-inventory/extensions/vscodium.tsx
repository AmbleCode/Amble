import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { ExtensionDemoView } from "./demo-view";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { getDesktopHost, type DesktopHostBridge } from "@/desktop/host";
import { isMacAppStoreDesktop } from "@/features/host-presence/host-distribution";
import { refreshVscodiumIdeAvailability } from "./vscodium-availability";
import { settingsStyles } from "@/styles/settings";
import { RegistryLink } from "./details";
import { CuratedExtensionCard } from "./curated-card";
import VSCODIUM_ICON from "./assets/vscodium.png";

type Bridge = NonNullable<DesktopHostBridge["extensions"]>;
type Snapshot = Awaited<ReturnType<Bridge["vscodium"]>>;
type Action = Parameters<Bridge["vscodium"]>[0]["action"];
const pending = new Set([
  "checking",
  "confirming",
  "downloading",
  "verifying",
  "starting",
  "stopping",
  "removing",
]);
const labels: Record<Snapshot["phase"], string> = {
  checking: "Checking installation…",
  available: "Available to download",
  confirming: "Confirm in the desktop dialog",
  downloading: "Downloading…",
  verifying: "Verifying and installing…",
  installed: "Installed on this computer",
  starting: "Opening IDE…",
  running: "IDE is running on this computer",
  stopping: "Closing IDE…",
  removing: "Removing IDE…",
  unsupported: "This computer architecture is not supported",
  failed: "The IDE operation failed. Try again or remove the installation.",
};

export function vscodiumSourceUrl(version: unknown): string {
  const repository = "https://github.com/VSCodium/vscodium";
  if (
    typeof version !== "string" ||
    version.length > 64 ||
    version !== version.trim() ||
    !/^\d+\.\d+\.\d+$/u.test(version)
  )
    return repository;
  return `${repository}/tree/${encodeURIComponent(version)}`;
}

function useIde(bridge: Bridge | undefined) {
  const visible = usePanelVisible();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const epoch = useRef(0);
  const actionPending = useRef(false);
  useEffect(() => {
    const generation = epoch;
    ++generation.current;
    if (!visible) return;
    let disposed = false;
    let polling = false;
    setSnapshot(null);
    setFailed(false);
    setRequesting(false);
    actionPending.current = false;
    const refresh = async () => {
      if (
        !bridge ||
        polling ||
        actionPending.current ||
        (typeof document !== "undefined" && document.visibilityState === "hidden")
      )
        return;
      polling = true;
      const current = epoch.current;
      try {
        const result = await bridge.vscodium({ action: "get" });
        if (!disposed && current === epoch.current) {
          setSnapshot(result);
          setFailed(false);
        }
      } catch {
        if (!disposed && current === epoch.current) setFailed(true);
      } finally {
        polling = false;
      }
    };
    void refresh();
    const timer = bridge
      ? setInterval(() => {
          void refresh();
        }, 1500)
      : undefined;
    const resume = () => {
      void refresh();
    };
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", resume);
    return () => {
      disposed = true;
      ++generation.current;
      if (timer) clearInterval(timer);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", resume);
    };
  }, [bridge, visible]);
  const act = useCallback(
    async (action: Action) => {
      if (!bridge || !visible || actionPending.current) return;
      actionPending.current = true;
      const current = ++epoch.current;
      setRequesting(true);
      setFailed(false);
      try {
        const result = await bridge.vscodium({ action });
        if (current === epoch.current) setSnapshot(result);
        if (action === "install" || action === "remove") {
          void refreshVscodiumIdeAvailability(true);
        }
      } catch {
        if (current === epoch.current) setFailed(true);
      } finally {
        if (current === epoch.current) {
          actionPending.current = false;
          setRequesting(false);
        }
      }
    },
    [bridge, visible],
  );
  return { snapshot, failed, requesting, act };
}

/** The product mark, shared by the list row and the card so both show the bundled PNG. */
export function VscodiumIcon() {
  return (
    <Image
      source={VSCODIUM_ICON}
      style={styles.icon}
      resizeMode="contain"
      accessible={false}
      testID="vscodium-icon"
    />
  );
}

export const VSCODIUM_SUMMARY =
  "A full code editor with files, Git, terminals and Open VSX extensions. Opens code files as a page in a workspace, or in its own Amble window on this computer.";
export const VSCODIUM_META = "Optional download · MIT · VSCodium";

export function VscodiumExtension({ bridge = getDesktopHost()?.extensions }: { bridge?: Bridge }) {
  const { t } = useTranslation();
  const storeEdition = isMacAppStoreDesktop();
  const availableBridge = storeEdition ? undefined : bridge;
  const { snapshot, failed, requesting, act } = useIde(availableBridge);
  // The card is a memo boundary, so its element props are memoized here instead of
  // rebuilt as fresh elements on every parent render. The source follows the
  // admitted desktop version. Without a version, link to the official repository.
  const sourceUrl = vscodiumSourceUrl(snapshot?.version);
  const icon = useMemo(() => <VscodiumIcon />, []);
  const sourceLink = useMemo(
    () => <RegistryLink label={t("Source and license")} url={sourceUrl} />,
    [t, sourceUrl],
  );
  return (
    <>
      <SettingsSection title={t("extensionDemo.title")}>
        <View style={[settingsStyles.card, styles.demo]}>
          <ExtensionDemoView demo={null} extensionName={t("VSCodium IDE")} extensionVersion="" />
        </View>
      </SettingsSection>
      <SettingsSection title={t("Requirements")}>
        <View style={[settingsStyles.card, styles.demo]}>
          <Text style={settingsStyles.rowHint}>
            {t(
              "Download and open this extension using the latest Amble desktop app on Windows, macOS or Linux.",
            )}
          </Text>
        </View>
      </SettingsSection>
      <CuratedExtensionCard
        name={t("VSCodium IDE")}
        subtitle={t(VSCODIUM_META)}
        description={t(VSCODIUM_SUMMARY)}
        icon={icon}
        status={
          <>
            {snapshot ? (
              <Text accessibilityLiveRegion="polite" style={settingsStyles.rowTitle}>
                {t(labels[snapshot.phase])}
                {snapshot.downloadBytes
                  ? ` · ${Math.round(snapshot.downloadBytes / 1024 ** 2)} MB`
                  : ""}
                {snapshot.phase === "downloading" && snapshot.downloadBytes
                  ? ` · ${Math.floor((snapshot.downloadedBytes / snapshot.downloadBytes) * 100)}%`
                  : ""}
              </Text>
            ) : null}
            {!availableBridge ? (
              <Text style={[settingsStyles.rowHint, styles.flushHint]}>
                {storeEdition
                  ? t("The IDE is unavailable in the Mac App Store edition.")
                  : t(
                      "Download and open this extension using the latest Amble desktop app on Windows, macOS or Linux.",
                    )}
              </Text>
            ) : null}
            {failed || snapshot?.code ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[settingsStyles.rowError, styles.flushHint]}
              >
                {t("Could not complete the IDE request. Try again.")} (
                {snapshot?.code ?? "TOOL_RUNTIME_SETUP"})
              </Text>
            ) : null}
          </>
        }
        actions={
          <>
            {availableBridge ? (
              <IdeControls snapshot={snapshot} failed={failed} requesting={requesting} act={act} />
            ) : null}
            {sourceLink}
          </>
        }
        note={t(
          "The IDE and editor extensions run with your local user access. Your Amble agents and app previews keep their own lifecycles.",
        )}
      />
    </>
  );
}

const actionLabels: Record<Action, string> = {
  get: "Retry",
  install: "Download IDE",
  open: "Open IDE",
  stop: "Close IDE",
  cancel: "Cancel download",
  remove: "Remove IDE",
};
function IdeActionButton({
  action,
  disabled,
  act,
}: {
  action: Action;
  disabled: boolean;
  act(action: Action): Promise<void>;
}) {
  const { t } = useTranslation();
  const onPress = useCallback(() => {
    void act(action);
  }, [act, action]);
  const primary = action === "install" || action === "open";
  return (
    <Button variant={primary ? "default" : "outline"} disabled={disabled} onPress={onPress}>
      {t(actionLabels[action])}
    </Button>
  );
}
function IdeControls({ snapshot, failed, requesting, act }: ReturnType<typeof useIde>) {
  if (snapshot?.phase === "unsupported") return null;
  const busy = requesting || !snapshot || pending.has(snapshot.phase);
  let primary: Action = "install";
  if (snapshot?.installed) primary = snapshot.phase === "running" ? "stop" : "open";
  const downloading = snapshot?.phase === "downloading" || snapshot?.phase === "verifying";
  const removable =
    (snapshot?.installed || snapshot?.phase === "failed") && snapshot?.phase !== "running";
  return (
    <>
      <IdeActionButton action={primary} disabled={busy} act={act} />
      {downloading ? <IdeActionButton action="cancel" disabled={requesting} act={act} /> : null}
      {removable ? <IdeActionButton action="remove" disabled={busy} act={act} /> : null}
      {failed ? <IdeActionButton action="get" disabled={requesting} act={act} /> : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  icon: { width: theme.iconSize.lg, height: theme.iconSize.lg },
  flushHint: { marginTop: 0 },
  demo: { padding: theme.spacing[4] },
}));
