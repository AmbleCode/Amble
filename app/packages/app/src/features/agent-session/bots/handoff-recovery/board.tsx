import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import type {
  BotHandoffRecoveryItem,
  BotHandoffRecoveryReason,
  BotHandoffRecoveryTarget,
} from "@getpaseo/protocol/bot-handoff-recovery";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { confirmDialog } from "@/utils/confirm-dialog";
import { hx, useHandoffRecoveryAvailable, type HandoffRecoveryKey } from "./access";
import { useHandoffs, type HandoffRecoveryClient, type HandoffRecoveryPhase } from "./use-handoffs";

const ArrowIcon = withUnistyles(ArrowRight, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.sm,
}));

const REASON_KEYS: Record<BotHandoffRecoveryReason, HandoffRecoveryKey> = {
  working: "reasonWorking",
  waiting_for_you: "reasonWaitingForYou",
  no_reply: "reasonNoReply",
  paused: "reasonPaused",
  delivery_failed: "reasonDeliveryFailed",
  run_failed: "reasonRunFailed",
  replied: "reasonReplied",
};

function statusOf(reason: BotHandoffRecoveryReason): {
  label: HandoffRecoveryKey;
  variant: StatusBadgeVariant;
} {
  if (reason === "run_failed" || reason === "delivery_failed")
    return { label: "statusFailed", variant: "error" };
  if (reason === "paused") return { label: "statusPaused", variant: "muted" };
  if (reason === "replied") return { label: "statusAnswered", variant: "success" };
  return { label: "statusWaiting", variant: "muted" };
}

function HandoffCard({
  item,
  busy,
  onAct,
  onReassign,
}: {
  item: BotHandoffRecoveryItem;
  busy: boolean;
  onAct(action: "retry" | "pause" | "resume", item: BotHandoffRecoveryItem): void;
  onReassign(item: BotHandoffRecoveryItem, target: BotHandoffRecoveryTarget): void;
}) {
  const { t } = useTranslation();
  const status = statusOf(item.reason);
  const reason = hx(t, REASON_KEYS[item.reason], { to: item.to.name });
  const open = item.status !== "answered";
  return (
    <View style={styles.card} testID={`bot-handoff-${item.id}`}>
      <View style={styles.cardHeader}>
        <View style={styles.parties}>
          <Text style={styles.name} numberOfLines={1}>
            {item.from.name}
          </Text>
          <ArrowIcon />
          <Text style={styles.name} numberOfLines={1}>
            {item.to.name}
          </Text>
        </View>
        <StatusBadge label={hx(t, status.label)} variant={status.variant} size="xs" />
      </View>
      <Text style={styles.reason}>{reason}</Text>
      <Text style={styles.task} numberOfLines={2} ellipsizeMode="tail">
        {item.task}
      </Text>
      {item.lastProgress ? (
        <Text style={styles.progress} numberOfLines={3}>
          {hx(t, "progressLabel", { text: item.lastProgress })}
        </Text>
      ) : item.ran ? (
        <Text style={styles.progress}>{hx(t, "ranNote", { to: item.to.name })}</Text>
      ) : null}
      {open ? (
        <View style={styles.actions}>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onPress={() => onAct("retry", item)}
            testID={`bot-handoff-retry-${item.id}`}
          >
            {hx(t, "retryAction")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onPress={() => onAct(item.status === "paused" ? "resume" : "pause", item)}
            testID={`bot-handoff-${item.status === "paused" ? "resume" : "pause"}-${item.id}`}
          >
            {hx(t, item.status === "paused" ? "resume" : "pause")}
          </Button>
          {item.targets.length > 0 ? (
            <DropdownMenu compactMode="sheet">
              <DropdownMenuTrigger
                accessibilityRole="button"
                accessibilityLabel={hx(t, "giveToLabel")}
                style={styles.menuTrigger}
                testID={`bot-handoff-reassign-${item.id}`}
              >
                <Text style={styles.menuTriggerText}>{hx(t, "giveTo")}</Text>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="bottom" align="end" width={240} maxHeight={320} scrollable>
                {item.targets.map((target) => (
                  <DropdownMenuItem
                    key={target.agentId}
                    disabled={busy}
                    onSelect={() => onReassign(item, target)}
                    testID={`bot-handoff-target-${item.id}-${target.agentId}`}
                  >
                    {target.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Text style={styles.hint}>{hx(t, "noTargets")}</Text>
          )}
        </View>
      ) : null}
    </View>
  );
}

function Failure({ phase, onRetry }: { phase: HandoffRecoveryPhase; onRetry(): void }) {
  const { t } = useTranslation();
  if (phase !== "unavailable" && phase !== "denied" && phase !== "error") return null;
  return (
    <View style={styles.failure}>
      <Text style={styles.error} accessibilityRole="alert">
        {hx(t, phase === "error" ? "loadError" : phase)}
      </Text>
      {phase === "error" || phase === "unavailable" ? (
        <Button size="sm" variant="outline" onPress={onRetry}>
          {hx(t, "retry")}
        </Button>
      ) : null}
    </View>
  );
}

function Connected({
  client,
  projectId,
  active,
}: {
  client: HandoffRecoveryClient | null;
  projectId?: string;
  active: boolean;
}) {
  const { t } = useTranslation();
  const model = useHandoffs({ client, projectId, active });
  const confirmAndAct = useCallback(
    async (
      action: "retry" | "reassign" | "resume",
      item: BotHandoffRecoveryItem,
      target?: BotHandoffRecoveryTarget,
    ) => {
      if (item.ran) {
        const targetName = target?.name ?? item.to.name;
        const confirmed = await confirmDialog({
          title:
            action === "reassign"
              ? hx(t, "confirmReassignTitle", { name: targetName })
              : hx(t, "confirmRetryTitle", { to: item.to.name }),
          message: item.lastProgress
            ? hx(t, "confirmRanWithProgress", {
                to: item.to.name,
                progress: item.lastProgress,
              })
            : hx(t, "confirmRanMessage", { to: item.to.name }),
          confirmLabel:
            action === "reassign"
              ? hx(t, "confirmReassignLabel", { name: targetName })
              : hx(t, "confirmRetryLabel"),
          cancelLabel: hx(t, "cancel"),
          destructive: false,
        });
        if (!confirmed) return;
      }
      if (action === "reassign" && target) {
        await model.act({
          action: "reassign",
          item,
          targetAgentId: target.agentId,
          ...(item.ran ? { acknowledgeRan: true } : {}),
        });
        return;
      }
      if (action === "retry" || action === "resume") {
        await model.act({
          action,
          item,
          ...(item.ran ? { acknowledgeRan: true } : {}),
        });
      }
    },
    [model, t],
  );
  const onAct = useCallback(
    (action: "retry" | "pause" | "resume", item: BotHandoffRecoveryItem) => {
      if (action === "pause") {
        void model.act({ action: "pause", item });
        return;
      }
      void confirmAndAct(action, item);
    },
    [confirmAndAct, model],
  );
  const onReassign = useCallback(
    (item: BotHandoffRecoveryItem, target: BotHandoffRecoveryTarget) => {
      void confirmAndAct("reassign", item, target);
    },
    [confirmAndAct],
  );
  const hasItems = model.items.length > 0;
  // Nothing is read while the board is not active (the computer's Bots have not arrived), so
  // it must not say it is reading.
  if (!active && model.phase === "loading" && !hasItems) return null;
  if (model.phase === "ready" && !hasItems && !model.actionError) return null;
  return (
    <View style={styles.root} testID="bot-handoff-recovery">
      <View style={styles.titleRow}>
        <View style={styles.titleGroup}>
          <Text style={styles.title} accessibilityRole="header">
            {hx(t, "title")}
          </Text>
          <Text style={styles.count} testID="bot-handoff-recovery-count">
            {model.items.length}
          </Text>
        </View>
        <Button
          size="sm"
          variant="ghost"
          onPress={model.refresh}
          disabled={model.phase === "loading"}
          testID="bot-handoff-recovery-refresh"
        >
          {hx(t, "refresh")}
        </Button>
      </View>
      <Text style={styles.hint}>{hx(t, "hint")}</Text>
      {model.actionError ? (
        <Text style={styles.error} accessibilityRole="alert" testID="bot-handoff-recovery-error">
          {hx(t, model.actionError)}
        </Text>
      ) : null}
      {model.phase === "loading" && !hasItems ? (
        <Text style={styles.hint} accessibilityRole="progressbar">
          {hx(t, "loading")}
        </Text>
      ) : null}
      <Failure phase={model.phase} onRetry={model.refresh} />
      {model.phase === "ready" && !hasItems ? (
        <Text style={styles.hint}>{hx(t, "empty")}</Text>
      ) : null}
      {hasItems ? (
        <View style={styles.list} accessibilityRole="list">
          {model.items.map((item) => (
            <HandoffCard
              key={item.id}
              item={item}
              busy={model.busyId === item.id}
              onAct={onAct}
              onReassign={onReassign}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Waiting-on-Bots list and Owner recovery controls, reused on Bots home, Needs you and the room
 * transcript. Nothing is drawn on a host without the capability or for a non-Owner session.
 */
function BoardConnection({
  serverId,
  projectId,
  active,
  inset,
}: {
  serverId: string;
  projectId?: string;
  active: boolean;
  inset: boolean;
}) {
  const client = useHostRuntimeClient(serverId);
  const key = useMemo(() => `${serverId}:${projectId ?? ""}`, [serverId, projectId]);
  return (
    <View style={inset ? styles.inset : undefined} testID="bot-handoff-recovery-wrap">
      <Connected
        key={key}
        client={client as HandoffRecoveryClient | null}
        projectId={projectId}
        active={active}
      />
    </View>
  );
}

export function HandoffRecoveryBoard({
  serverId,
  projectId,
  active = true,
  inset = false,
}: {
  serverId: string | null;
  projectId?: string;
  active?: boolean;
  /** Match the room transcript panel's 760 column and gutter inside a sheet. */
  inset?: boolean;
}) {
  const available = useHandoffRecoveryAvailable(serverId);
  if (!available || !serverId) return null;
  return (
    <BoardConnection serverId={serverId} projectId={projectId} active={active} inset={inset} />
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[2], minWidth: 0, width: "100%" },
  inset: {
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    paddingHorizontal: theme.spacing[3],
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  titleGroup: { flexDirection: "row", alignItems: "baseline", gap: theme.spacing[2], minWidth: 0 },
  title: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  count: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  failure: { gap: theme.spacing[2], alignItems: "flex-start" },
  list: { gap: theme.spacing[2] },
  card: {
    gap: theme.spacing[1.5],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
    minWidth: 0,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  parties: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1], flexShrink: 1 },
  name: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  reason: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  task: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  progress: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingLeft: theme.spacing[2],
    borderLeftWidth: 2,
    borderLeftColor: theme.colors.border,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
    marginTop: theme.spacing[1],
  },
  menuTrigger: {
    borderRadius: theme.borderRadius.base,
    paddingHorizontal: theme.spacing[2],
    minHeight: 28,
    justifyContent: "center",
  },
  menuTriggerText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
}));
