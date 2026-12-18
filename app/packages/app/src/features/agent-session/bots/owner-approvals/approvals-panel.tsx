import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type {
  BotOwnerApprovalAnswer,
  BotOwnerApprovalRow,
  BotOwnerApprovalsRequest,
  BotOwnerApprovalsResult,
} from "@getpaseo/protocol/bot-owner-approvals";
import { Button } from "@/components/ui/button";
import { ApprovalAnswerGroup, type ApprovalAnswer } from "./answer-group";
import { approvalArrivalGuard, useApprovalArmed } from "@/features/safety/approval-arrival";

export interface OwnerApprovalHost {
  hostId: string;
  name: string;
  online: boolean;
}
export interface OwnerApprovalPorts {
  /** Hosts without owner approvals are skipped, never shown as an empty list. */
  supported(hostId: string): boolean;
  request(hostId: string, request: BotOwnerApprovalsRequest): Promise<BotOwnerApprovalsResult>;
}
interface HostRows {
  hostId: string;
  name: string;
  rows: BotOwnerApprovalRow[];
  error: string | null;
}

function ApprovalRow({
  hostId,
  row,
  index,
  count,
  disabled,
  onDecide,
}: {
  hostId: string;
  row: BotOwnerApprovalRow;
  /** Its position among every waiting row, for the arrival guard. */
  index: number;
  count: number;
  disabled: boolean;
  onDecide(
    hostId: string,
    approvalId: string,
    decision: "approve" | "decline",
    answer?: BotOwnerApprovalAnswer,
  ): Promise<void>;
}) {
  const { t } = useTranslation();
  const armed = useApprovalArmed(`bot-approval:${row.id}`, {
    list: "owner-panel",
    index,
    count,
  });
  const approve = useCallback(
    () => void onDecide(hostId, row.id, "approve", "once"),
    [hostId, onDecide, row.id],
  );
  const decline = useCallback(
    () => void onDecide(hostId, row.id, "decline"),
    [hostId, onDecide, row.id],
  );
  const pick = useCallback(
    (choice: ApprovalAnswer) => {
      if (choice === "deny") void onDecide(hostId, row.id, "decline");
      else void onDecide(hostId, row.id, "approve", choice);
    },
    [hostId, onDecide, row.id],
  );
  const offered = row.answers ?? [];
  const kindLabel =
    row.actionKind && row.actionKind !== "other"
      ? t(`botsApprovalCard.kind.${row.actionKind}`)
      : null;
  return (
    <View style={styles.row}>
      <Text style={styles.summary}>{row.summary}</Text>
      {kindLabel ? <Text style={styles.muted}>{kindLabel}</Text> : null}
      <Text style={styles.muted}>
        {row.spaceGrant?.fromSettings
          ? t("botsActions.spaceRequested")
          : t("Prepared by an agent. Approving applies it once.")}
      </Text>
      <View style={styles.actions}>
        {offered.length > 0 ? (
          <ApprovalAnswerGroup
            choices={offered}
            busy={disabled}
            held={!armed}
            onAnswer={pick}
            testIdPrefix="owner-approval-answer"
            hints={false}
            denyVariant="secondary"
          />
        ) : (
          <>
            <Button size="sm" disabled={disabled || !armed} onPress={approve}>
              {t("botsActions.approve")}
            </Button>
            <Button size="sm" variant="secondary" disabled={disabled || !armed} onPress={decline}>
              {t("botsActions.decline")}
            </Button>
          </>
        )}
      </View>
    </View>
  );
}

/**
 * ADR-0108: the only place a change an agent prepared is approved or declined. Nothing here is
 * reachable from an agent tool. A decision applies once and the host rechecks it before applying.
 */
export function OwnerApprovalsPanel({
  hosts,
  ports,
  active = true,
}: {
  hosts: OwnerApprovalHost[];
  ports: OwnerApprovalPorts;
  active?: boolean;
}) {
  const { t } = useTranslation();
  const [state, setState] = useState<HostRows[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const eligible = hosts.filter((host) => host.online && ports.supported(host.hostId));
  const key = eligible.map((host) => host.hostId).join("|");

  const refresh = useCallback(async () => {
    const next: HostRows[] = [];
    for (const host of eligible) {
      try {
        const result = await ports.request(host.hostId, { action: "list" });
        for (const row of result.approvals)
          approvalArrivalGuard.noteKnown(`bot-approval:${row.id}`);
        next.push({ hostId: host.hostId, name: host.name, rows: result.approvals, error: null });
      } catch (error) {
        next.push({
          hostId: host.hostId,
          name: host.name,
          rows: [],
          error: error instanceof Error ? error.message : "BOT_OWNER_APPROVAL_UNAVAILABLE",
        });
      }
    }
    setState(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` names the eligible hosts.
  }, [key, ports]);

  useEffect(() => {
    if (!active || !eligible.length) return;
    let cancelled = false;
    const run = () => {
      if (!cancelled) void refresh();
    };
    run();
    // Requests expire after 10 minutes; a slow poll keeps a visible row from going stale.
    const timer = setInterval(run, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` names the eligible hosts.
  }, [active, key, refresh]);

  const decide = useCallback(
    async (
      hostId: string,
      approvalId: string,
      decision: "approve" | "decline",
      answer?: BotOwnerApprovalAnswer,
    ) => {
      setBusyId(approvalId);
      try {
        const result = await ports.request(hostId, {
          action: "decide",
          approvalId,
          decision,
          ...(answer && answer !== "once" ? { answer } : {}),
        });
        setState((current) =>
          current.map((entry) =>
            entry.hostId === hostId ? { ...entry, rows: result.approvals, error: null } : entry,
          ),
        );
      } catch (error) {
        const code = error instanceof Error ? error.message : "BOT_OWNER_APPROVAL_UNAVAILABLE";
        setState((current) =>
          current.map((entry) => (entry.hostId === hostId ? { ...entry, error: code } : entry)),
        );
        // A stale or expired request is gone from the host; show the current list.
        void refresh();
      } finally {
        setBusyId(null);
      }
    },
    [ports, refresh],
  );

  const visible = state.filter((entry) => entry.rows.length || entry.error);
  if (!visible.length) return null;
  const ids = visible.flatMap((entry) => entry.rows.map((row) => row.id));
  return (
    <View style={styles.root} testID="owner-approvals">
      <Text style={styles.title}>{t("Waiting for your approval")}</Text>
      {visible.map((entry) => (
        <View key={entry.hostId} style={styles.host}>
          {eligible.length > 1 && <Text style={styles.muted}>{entry.name}</Text>}
          {entry.rows.map((row) => (
            <ApprovalRow
              key={row.id}
              hostId={entry.hostId}
              row={row}
              index={ids.indexOf(row.id)}
              count={ids.length}
              disabled={busyId !== null}
              onDecide={decide}
            />
          ))}
          {entry.error && (
            <Text style={styles.error} accessibilityRole="alert">
              {t("That request could not be applied. It may have expired or changed.")} (
              {entry.error})
            </Text>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[2] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  host: { gap: theme.spacing[2] },
  row: { gap: theme.spacing[1] },
  summary: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
