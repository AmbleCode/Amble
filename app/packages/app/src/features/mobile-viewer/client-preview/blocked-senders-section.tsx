import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/utils/confirm-dialog";
import { sharedAppBlocks } from "./safety-store";
import type { BlockedAppSender } from "./blocked-senders";

/** Recovery remains reachable after the last saved app from a sender is forgotten. */
export function BlockedSendersSection() {
  const [senders, setSenders] = useState<BlockedAppSender[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  const load = useCallback(() => {
    const revision = ++generation.current;
    void sharedAppBlocks
      .list()
      .then((blocked) => {
        if (generation.current !== revision) return undefined;
        setSenders(blocked);
        setFailed(false);
        return undefined;
      })
      .catch(() => {
        if (generation.current === revision) setFailed(true);
        return undefined;
      });
  }, []);
  useEffect(() => {
    mounted.current = true;
    load();
    const off = sharedAppBlocks.subscribe(load);
    return () => {
      mounted.current = false;
      invalidate();
      off();
    };
  }, [load, invalidate]);
  const change = useCallback(
    async (sender?: BlockedAppSender) => {
      if (inFlight.current) return;
      inFlight.current = true;
      try {
        const approved = await confirmDialog({
          title: sender ? "Unblock this sender?" : "Reset blocked senders?",
          message: sender
            ? "Shared apps and new app invitations from this computer can open again on this device. Host permissions still apply."
            : "Clear all sender blocks on this device. Previously blocked computers can share apps with you again. Saved apps and host permissions are preserved.",
          confirmLabel: sender ? "Unblock sender" : "Reset blocks",
          destructive: !sender,
        });
        if (!approved || !mounted.current) return;
        setBusy(true);
        if (sender) await sharedAppBlocks.unblock(sender.serverId, sender.daemonPublicKeyB64);
        else await sharedAppBlocks.reset();
        if (mounted.current) load();
      } catch {
        if (mounted.current) setFailed(true);
      } finally {
        inFlight.current = false;
        if (mounted.current) setBusy(false);
      }
    },
    [load],
  );
  const reset = useCallback(() => {
    void change();
  }, [change]);
  if (!failed && senders.length === 0) return null;
  return (
    <View style={styles.section} testID="blocked-app-senders">
      <Text style={styles.heading}>Blocked senders on this device</Text>
      {senders.map((sender) => (
        <View key={sender.daemonPublicKeyB64 ?? sender.serverId} style={styles.row}>
          <Text style={styles.text}>{sender.label}</Text>
          <Button
            variant="outline"
            disabled={busy}
            onPress={() => {
              void change(sender);
            }}
          >
            Unblock sender
          </Button>
        </View>
      ))}
      {failed ? (
        <>
          <Text style={styles.text} accessibilityRole="alert">
            Saved sender controls could not be read or changed. (PREVIEW_CREDENTIALS_UNAVAILABLE)
          </Text>
          <Button variant="outline" disabled={busy} onPress={reset}>
            Reset blocked senders
          </Button>
        </>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[3], paddingVertical: theme.spacing[3] },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3], flexWrap: "wrap" },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
}));
