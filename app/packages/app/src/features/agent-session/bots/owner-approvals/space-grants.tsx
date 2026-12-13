import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { OwnerApprovalPorts } from "./approvals-panel";

export interface SpaceGrantPorts extends OwnerApprovalPorts {
  hostIds: readonly string[];
  /** Reads the computer's Bots again, so an approved Space shows at once. */
  decided?(hostId: string): void;
}

export interface PendingSpaceGrant {
  hostId: string;
  approvalId: string;
}

const POLL_MS = 3_000;

/**
 * The Spaces this Bot is waiting for the Owner to allow, read from each computer's approvals. A
 * save never adds a Space to a Bot; it appears here until the Owner decides.
 */
export function useSpaceGrants(botId: string, ports: SpaceGrantPorts | undefined) {
  const [pending, setPending] = useState<ReadonlyMap<string, PendingSpaceGrant>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(ports);
  latest.current = ports;
  const hosts = ports?.hostIds.filter((id) => ports.supported(id)).join("\n") ?? "";
  const run = useRef(0);
  const shown = useRef("");
  shown.current = `${botId}\n${hosts}`;

  const refresh = useCallback(async () => {
    const mine = ++run.current;
    const asked = `${botId}\n${hosts}`;
    const next = new Map<string, PendingSpaceGrant>();
    for (const hostId of hosts ? hosts.split("\n") : []) {
      try {
        const result = await latest.current!.request(hostId, { action: "list" });
        for (const row of result.approvals) {
          if (row.spaceGrant?.botId !== botId) continue;
          for (const spaceId of row.spaceGrant.spaceIds)
            next.set(spaceId, { hostId, approvalId: row.id });
        }
      } catch {
        // A computer that cannot answer shows nothing waiting; the next read tries again.
      }
    }
    // A later read, or another Bot's settings, wins.
    if (mine === run.current && asked === shown.current) setPending(next);
  }, [botId, hosts]);

  useEffect(() => {
    setPending(new Map());
    setError(null);
    if (!hosts) return;
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [hosts, refresh]);

  const decide = useCallback(
    async (grant: PendingSpaceGrant, decision: "approve" | "decline") => {
      setBusy(true);
      setError(null);
      try {
        await latest.current!.request(grant.hostId, {
          action: "decide",
          approvalId: grant.approvalId,
          decision,
        });
        latest.current!.decided?.(grant.hostId);
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "BOT_OWNER_APPROVAL_UNAVAILABLE");
      } finally {
        await refresh();
        setBusy(false);
      }
    },
    [refresh],
  );

  return { pending, busy, error, decide };
}

/** Under one Space in Bot settings: it is waiting, and the Owner can answer right there. */
export function PendingSpaceGrantActions({
  grant,
  busy,
  onDecide,
}: {
  grant: PendingSpaceGrant;
  busy: boolean;
  onDecide(grant: PendingSpaceGrant, decision: "approve" | "decline"): Promise<void>;
}) {
  const { t } = useTranslation();
  const approve = useCallback(() => void onDecide(grant, "approve"), [grant, onDecide]);
  const decline = useCallback(() => void onDecide(grant, "decline"), [grant, onDecide]);
  return (
    <View style={styles.root} testID="space-grant-pending">
      <Text style={styles.muted}>{t("botsActions.spaceWaiting")}</Text>
      <View style={styles.actions}>
        <Button size="sm" disabled={busy} onPress={approve} testID="space-grant-approve">
          {t("botsActions.approve")}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onPress={decline}
          testID="space-grant-decline"
        >
          {t("botsActions.decline")}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[1] },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
