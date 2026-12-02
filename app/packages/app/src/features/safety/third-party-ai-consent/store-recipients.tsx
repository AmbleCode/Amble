import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { getDesktopHost, type StoreRecipientDisclosure } from "@/desktop/host";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
const purposes = {
  catalog: "to load available models",
  completion: "to generate the agent's reply",
  screening: "for safety screening",
};

/** The selected local Mac owns decisions; a connected computer keeps its own authority. */
export function StoreRecipientConsentSection({ serverId }: { serverId: string }) {
  const localServerId = useLocalDaemonServerId();
  if (!localServerId || localServerId !== serverId) return null;
  return <LocalRecipientConsent key={serverId} />;
}

function LocalRecipientConsent() {
  const request = getDesktopHost()?.recipientConsent;
  const visible = usePanelVisible();
  const [rows, setRows] = useState<StoreRecipientDisclosure[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const pending = useRef(false);
  const mutating = useRef(false);
  const refresh = useCallback(async () => {
    if (!visible || pending.current) return;
    if (!request) {
      setStatus("unavailable");
      return;
    }
    const current = generation.current;
    pending.current = true;
    try {
      const values = await request({ action: "list" });
      if (generation.current === current) {
        setRows(values);
        setStatus("ready");
      }
    } catch {
      if (generation.current === current) setStatus("unavailable");
    } finally {
      if (generation.current === current) pending.current = false;
    }
  }, [request, visible]);
  useEffect(() => {
    generation.current += 1;
    pending.current = false;
    mutating.current = false;
    setBusy(false);
    if (!visible) return;
    void refresh();
    const timer = setInterval(() => void refresh(), 1000);
    return () => {
      generation.current += 1;
      pending.current = false;
      clearInterval(timer);
    };
  }, [refresh, visible]);
  const decide = useCallback(
    async (row: StoreRecipientDisclosure, granted: boolean) => {
      if (!request || !visible || mutating.current || status !== "ready") return;
      const current = ++generation.current;
      pending.current = true;
      mutating.current = true;
      setBusy(true);
      try {
        const values = await request({
          action: "decide",
          id: row.id,
          granted,
          disclosureVersion: row.disclosureVersion,
        });
        if (generation.current === current) {
          setRows(values);
          setStatus("ready");
        }
      } catch {
        if (generation.current === current) setStatus("unavailable");
      } finally {
        if (generation.current === current) {
          pending.current = false;
          mutating.current = false;
          setBusy(false);
        }
      }
    },
    [request, status, visible],
  );
  return (
    <View style={settingsStyles.card} testID="store-recipient-consent">
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>Model sharing on this Mac</Text>
          <Text style={settingsStyles.rowHint}>
            Destinations appear when you connect a provider or start an agent. Review each
            destination before allowing it. Turning one off stops active requests and future
            sharing.
          </Text>
          {status === "loading" ? (
            <Text style={settingsStyles.rowHint}>Checking permission…</Text>
          ) : null}
          {status === "unavailable" ? (
            <Text style={settingsStyles.rowHint}>
              Permission is unavailable. Refresh to try again.
            </Text>
          ) : null}
          {status === "ready" && rows.length === 0 ? (
            <Text style={settingsStyles.rowHint}>
              No model destinations are waiting for permission.
            </Text>
          ) : null}
        </View>
        <Button variant="secondary" size="sm" onPress={() => void refresh()} disabled={busy}>
          Refresh
        </Button>
      </View>
      {rows.map((row) => (
        <View key={row.id} style={[settingsStyles.row, settingsStyles.rowBorder]}>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>{row.vendor}</Text>
            <Text style={settingsStyles.rowHint}>{row.origin}</Text>
            <Text style={settingsStyles.rowHint}>
              {row.provider} · {row.purpose === "catalog" ? "Model catalogue" : row.model}
            </Text>
            <Text style={settingsStyles.rowHint}>
              Sends {row.dataLabel} to this service {purposes[row.purpose]}. The service&apos;s
              terms apply.
            </Text>
          </View>
          <Switch
            value={row.granted}
            disabled={busy || status !== "ready"}
            accessibilityLabel={`Allow ${row.vendor} for ${row.model}`}
            onValueChange={(granted) => void decide(row, granted)}
          />
        </View>
      ))}
    </View>
  );
}
