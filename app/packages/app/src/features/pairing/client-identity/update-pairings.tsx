import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import { Button } from "@/components/ui/button";
import { updateOwnerSavedPairings } from "@/features/remote-routes/remote-access/client";
import {
  getClientPreviewBridge,
  type PreviewAccountGrantSync,
} from "@/features/mobile-viewer/client-preview";
/** Explicit user refresh only. Each credential family keeps its own admission checks. */
export async function updateSavedPairings(): Promise<string | null> {
  const failures: unknown[] = [];
  let grantResult: PreviewAccountGrantSync | undefined;
  const preview = getClientPreviewBridge();
  try {
    await updateOwnerSavedPairings();
  } catch (error) {
    failures.push(error);
  }
  try {
    await preview?.updateSavedPairings?.();
  } catch (error) {
    failures.push(error);
  }
  try {
    grantResult = preview
      ? await preview.syncAccountGrants?.()
      : { associated: 0, grants: 0, failures: 0, code: "PREVIEW_CLIENT_UNAVAILABLE" };
  } catch (error) {
    failures.push(error);
  }
  let pairingWarning: string | null = null;
  if (
    failures.some(
      (error) => error instanceof Error && error.message === "PAIRING_REAPPROVAL_REQUIRED",
    )
  ) {
    pairingWarning =
      "A saved pairing needs a new invitation from its host. Existing access permissions are unchanged. (PAIRING_REAPPROVAL_REQUIRED)";
  } else if (failures.length) {
    pairingWarning =
      "Some saved pairings could not be refreshed. Connect to those hosts and try again. Existing access is unchanged. (PREVIEW_CONNECTION_FAILED)";
  }
  const grantCode = grantResult?.code;
  let grantWarning: string | null = null;
  if (grantCode === "ACCOUNT_AUTH_REQUIRED") {
    grantWarning = "Sign in to restore account apps, then refresh again. (ACCOUNT_AUTH_REQUIRED)";
  } else if (grantCode === "PREVIEW_CLIENT_UNAVAILABLE") {
    grantWarning =
      "App preview is unavailable in this version of Amble. Saved apps remain on this device. Use a supported client to try the app. (PREVIEW_CLIENT_UNAVAILABLE)";
  } else if (grantCode) {
    grantWarning =
      "Account apps could not be restored. Check the host connection and refresh again. (PREVIEW_CONNECTION_FAILED)";
  } else if (grantResult?.failures) {
    grantWarning = `${grantResult.grants} account app grants refreshed; ${grantResult.failures} host requests failed. Connect to those hosts and refresh again. (PREVIEW_CONNECTION_FAILED)`;
  }
  return [pairingWarning, grantWarning].filter(Boolean).join(" ") || null;
}

/** Client-only refresh remains available without granting local host management. */
export function RefreshDevicesAndApps() {
  const [busy, setBusy] = useState(false),
    [status, setStatus] = useState("");
  const active = useRef(true),
    working = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const update = useCallback(() => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setStatus("");
    void (async () => {
      try {
        const warning = await updateSavedPairings();
        if (active.current) setStatus(warning ?? "Devices and apps refreshed.");
      } finally {
        working.current = false;
        if (active.current) setBusy(false);
      }
    })();
  }, []);
  return (
    <View style={styles.container}>
      <Button
        variant="outline"
        leftIcon={RefreshCw}
        loading={busy}
        disabled={busy}
        onPress={update}
      >
        Refresh devices and apps
      </Button>
      {status ? (
        <Text accessibilityLiveRegion="polite" style={styles.text}>
          {status}
        </Text>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  container: { gap: 8, maxWidth: "100%" },
  text: { color: theme.colors.foreground, fontSize: 14 },
}));
