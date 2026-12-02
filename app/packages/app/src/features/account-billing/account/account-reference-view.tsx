import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import type { AccountStatus } from "@/desktop/host";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { accountReference } from "./account-reference";

export function AccountReference({
  status,
  busy,
  epoch,
  readStatus,
}: {
  status: AccountStatus;
  busy: boolean;
  epoch: number;
  readStatus(): Promise<AccountStatus | null>;
}) {
  const visible = usePanelVisible();
  const active = useRetainedPanelActive();
  const reference = accountReference(status);
  return reference && !busy && visible && active ? (
    <ReferenceDisclosure key={`${reference}:${epoch}`} readStatus={readStatus} />
  ) : null;
}

function ReferenceDisclosure({ readStatus }: { readStatus(): Promise<AccountStatus | null> }) {
  const [reference, setReference] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);
  const lifetime = useRef(0);
  const pending = useRef(false);
  useEffect(
    () => () => {
      lifetime.current++;
    },
    [],
  );
  const compare = useCallback(async () => {
    if (reference) {
      setReference(null);
      return;
    }
    if (pending.current) return;
    const current = lifetime.current;
    pending.current = true;
    setReading(true);
    setFailed(false);
    try {
      const status = await readStatus();
      if (lifetime.current !== current) return;
      const next = status ? accountReference(status) : null;
      setReference(next);
      setFailed(!next);
    } catch {
      if (lifetime.current === current) setFailed(true);
    } finally {
      if (lifetime.current === current) {
        pending.current = false;
        setReading(false);
      }
    }
  }, [readStatus, reference]);
  let actionLabel = "Compare account";
  if (reference) actionLabel = "Hide account reference";
  else if (reading) actionLabel = "Reading account…";
  return (
    <View style={styles.section}>
      <Button variant="ghost" onPress={compare} disabled={reading}>
        {actionLabel}
      </Button>
      {failed ? (
        <Text style={styles.description} accessibilityRole="alert">
          Could not read the account reference. Try again. (ACCOUNT_REQUEST_FAILED)
        </Text>
      ) : null}
      {reference ? (
        <View style={styles.section}>
          <Text style={styles.label}>Account reference</Text>
          <Text style={styles.reference} selectable testID="account-reference">
            {reference}
          </Text>
          <Text style={styles.description}>
            Open Compare account on your other device and compare the full reference to check which
            Amble account you are using. This reference does not grant computer access.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[2] },
  label: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  reference: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.mono,
  },
  description: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
