import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { getDesktopHost } from "@/desktop/host";
import { invokeDesktopCommand } from "@/desktop/electron/invoke";
import { usePairDeviceServices } from "./services";

// The host opens its network listeners within a few seconds of the rule appearing.
const RECHECK_MS = 1_000;
const RECHECKS = 20;

type Phase = "hidden" | "offer" | "asking" | "failed";

async function firewallBlocked(): Promise<boolean> {
  const state = await getDesktopHost()?.remoteOwner?.lanState?.();
  return state?.code === "OWNER_LAN_FIREWALL";
}

/**
 * Shown while pairing when Windows Firewall keeps this computer off the local network. Pairing
 * still works over the relay, so "Not now" only hides it until the next attempt.
 */
export function PhoneAccessNotice() {
  const { t } = useTranslation();
  // Another computer's pairing sheet cannot change its firewall from here.
  const remote = usePairDeviceServices() !== null;
  const [phase, setPhase] = useState<Phase>("hidden");
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    void firewallBlocked()
      .then((blocked) => {
        if (mounted.current && blocked) setPhase("offer");
        return;
      })
      .catch(() => undefined);
    return () => {
      mounted.current = false;
    };
  }, []);

  const allow = useCallback(async () => {
    setPhase("asking");
    try {
      await invokeDesktopCommand("desktop_allow_firewall_access");
      for (let attempt = 0; attempt < RECHECKS && mounted.current; attempt += 1) {
        if (!(await firewallBlocked())) {
          setPhase("hidden");
          return;
        }
        await new Promise<void>((resolve) => setTimeout(resolve, RECHECK_MS));
      }
    } catch {
      // Falls through to the relay note.
    }
    if (mounted.current) setPhase("failed");
  }, []);
  const dismiss = useCallback(() => setPhase("hidden"), []);

  if (remote || phase === "hidden") return null;
  return (
    <View testID="phone-access-notice" style={styles.notice}>
      <Text style={styles.text}>
        {t(phase === "failed" ? "phoneAccess.failed" : "phoneAccess.explain")}
      </Text>
      <View style={styles.actions}>
        <Button size="sm" variant="secondary" loading={phase === "asking"} onPress={allow}>
          {t("phoneAccess.allow")}
        </Button>
        <Button size="sm" variant="ghost" onPress={dismiss}>
          {t("phoneAccess.notNow")}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  notice: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.statusWarning,
    backgroundColor: theme.colors.statusWarningTint,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
