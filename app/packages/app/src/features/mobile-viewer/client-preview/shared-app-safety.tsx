import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/utils/confirm-dialog";
import { SafetyReportButton } from "@/features/safety/safety-reporting";
import { getClientPreviewBridge } from "./platform";
import type { ClientPreviewBridge } from "./contracts";

export function SharedAppSafety({
  connectionId,
  label,
  safetyBridge,
}: {
  connectionId: string;
  label: string;
  safetyBridge?: Pick<ClientPreviewBridge, "senderSafety" | "setSenderBlocked" | "onSafetyChanged">;
}) {
  const bridge = safetyBridge ?? getClientPreviewBridge();
  const [sender, setSender] = useState<{ serverId: string; blocked: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [failedOperation, setFailedOperation] = useState<"block" | "unblock" | null>(null);
  const active = useRef(false);
  const generation = useRef(0);
  const pending = useRef(false);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    active.current = true;
    const revision = ++generation.current;
    let reads = 0;
    const read = () => {
      const request = ++reads;
      void bridge
        ?.senderSafety?.(connectionId)
        .then((value) => {
          if (active.current && generation.current === revision && reads === request)
            setSender(value);
          return undefined;
        })
        .catch(() => {
          if (active.current && generation.current === revision && reads === request)
            setError(true);
          return undefined;
        });
    };
    read();
    const unsubscribe = bridge?.onSafetyChanged?.(read);
    return () => {
      active.current = false;
      invalidate();
      unsubscribe?.();
    };
  }, [bridge, connectionId, invalidate]);
  const reportContent = useCallback(
    () =>
      `Shared app: ${label}${sender ? `\nSender computer: ${sender.serverId}` : ""}\nDescribe the concern below. No app content or media is attached.`,
    [label, sender],
  );
  const toggle = useCallback(async () => {
    if (!sender || !bridge?.setSenderBlocked || pending.current) return;
    const revision = generation.current;
    const current = () => active.current && generation.current === revision;
    pending.current = true;
    try {
      const approved = await confirmDialog({
        title: sender.blocked ? "Unblock this sender?" : "Block this sender?",
        message: sender.blocked
          ? "Shared apps from this computer can open again on this device. Existing host permissions still apply."
          : "Close shared apps from this computer and block its app invitations on this device. Your developer projects and the sender's running work are preserved.",
        confirmLabel: sender.blocked ? "Unblock sender" : "Block sender",
        destructive: !sender.blocked,
      });
      if (!approved || !current()) return;
      setBusy(true);
      setError(false);
      await bridge.setSenderBlocked({ connectionId, blocked: !sender.blocked });
      const next = await bridge.senderSafety?.(connectionId);
      if (current()) setSender(next ?? null);
    } catch {
      const next = await bridge.senderSafety?.(connectionId).catch(() => null);
      if (current()) {
        setSender(next ?? null);
        setFailedOperation(sender.blocked ? "unblock" : "block");
        setError(true);
      }
    } finally {
      pending.current = false;
      if (current()) setBusy(false);
    }
  }, [bridge, connectionId, sender]);
  const retryClose = useCallback(async () => {
    if (!bridge?.setSenderBlocked || pending.current) return;
    const revision = generation.current;
    const current = () => active.current && generation.current === revision;
    pending.current = true;
    setBusy(true);
    try {
      await bridge.setSenderBlocked({ connectionId, blocked: true });
      if (current()) setError(false);
    } catch {
      if (current()) {
        setFailedOperation("block");
        setError(true);
      }
    } finally {
      pending.current = false;
      if (current()) setBusy(false);
    }
  }, [bridge, connectionId]);
  return (
    <View style={styles.group} testID="shared-app-safety">
      <SafetyReportButton getContent={reportContent} scope="application" label="Report this app" />
      {sender ? (
        <>
          <Text style={styles.text}>
            {sender.blocked
              ? "This sender is blocked on this device."
              : "You can block shared apps and app invitations from this computer on this device."}
          </Text>
          <Button variant="outline" onPress={toggle} disabled={busy}>
            {sender.blocked ? "Unblock sender" : "Block sender"}
          </Button>
        </>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.text}>
          {sender?.blocked && failedOperation === "block"
            ? "This sender is blocked, but closing the shared app could not be confirmed. Try closing it again. (PREVIEW_STOP_FAILED)"
            : "Sender controls could not be read or changed. Try again. (PREVIEW_CREDENTIALS_UNAVAILABLE)"}
        </Text>
      ) : null}
      {error && sender?.blocked && failedOperation === "block" ? (
        <Button onPress={retryClose} disabled={busy}>
          Close shared app again
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  group: { gap: theme.spacing[3] },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
