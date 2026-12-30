import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ArrowUpRight from "lucide-react-native/icons/arrow-up-right";
import X from "lucide-react-native/icons/x";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { PressHighlight } from "@/components/ui/press-highlight";
import { dotsRepository } from "../device-store";
import { DotMascot } from "../mascot";
import { tx } from "../review-delegate";
import { delegateTargets, handoffNoteOf } from "./delegate";
import {
  chooseDelegateTarget,
  clearDelegateTarget,
  closeDelegatePicker,
  offerDelegatePicker,
  openDelegatePicker,
  useDelegatePickerOpen,
  useDelegateTarget,
} from "./delegate-store";
import { botOfSource, type TagSource } from "./targets";
import { useTagTargets } from "./composer-tags";

const HandoffIcon = withUnistyles(ArrowUpRight, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.sm,
}));
const ClearIcon = withUnistyles(X, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.sm,
}));

const getDots = () => {
  const snapshot = dotsRepository.getSnapshot();
  return snapshot.ready ? snapshot.data.dots : null;
};

/** Each Bot's one-line note, as it is shown in the picker. */
function useHandoffNotes(): ReadonlyMap<string, string | null> {
  const dots = useSyncExternalStore(dotsRepository.subscribe, getDots, getDots);
  return useMemo(
    () => new Map((dots ?? []).map((dot) => [dot.id, handoffNoteOf(dot.handoffNote)])),
    [dots],
  );
}

/**
 * `/delegate` in a Bot's message box: choose another Bot, see what it is good to hand it, and
 * send this chat's message there as the person's own. It is the same delivery as `@Name` and
 * grants nothing; choosing one Bot's chat never offers that Bot itself.
 */
export function DelegateControl({ serverId, agentId, enabled }: TagSource & { enabled: boolean }) {
  const { t } = useTranslation();
  const source = useMemo(() => ({ serverId, agentId }), [serverId, agentId]);
  const own = useSyncExternalStore(
    dotsRepository.subscribe,
    () => {
      const snapshot = dotsRepository.getSnapshot();
      return snapshot.ready ? (botOfSource(snapshot.data, source)?.id ?? null) : null;
    },
    () => null,
  );
  const list = useTagTargets(source, enabled && Boolean(own));
  const targets = delegateTargets(list);
  const chosen = useDelegateTarget(source);
  const notes = useHandoffNotes();
  const open = useDelegatePickerOpen(source);
  const show = useCallback(() => void openDelegatePicker(source), [source]);
  const available = enabled && Boolean(own) && targets.length > 0;
  useEffect(() => (available ? offerDelegatePicker(source) : undefined), [available, source]);
  const choose = useCallback(
    (botId: string) => {
      const target = targets.find((entry) => entry.botId === botId);
      if (!target) return;
      chooseDelegateTarget(source, target);
      closeDelegatePicker();
    },
    [source, targets],
  );
  const clear = useCallback(() => clearDelegateTarget(source), [source]);
  if (!available) return null;
  const header = { title: tx(t, "delegateTitle"), subtitle: tx(t, "delegateHint") };
  return (
    <View style={chosen ? styles.row : styles.hidden}>
      {/* The picker opens from `/delegate`; the pill appears only once a Bot is chosen. */}
      {chosen ? (
        <PressHighlight
          accessibilityRole="button"
          accessibilityLabel={tx(t, "delegateTo")}
          onPress={show}
          hitSlop={6}
          style={styles.pill}
          testID="composer-delegate"
        >
          <HandoffIcon />
          <Text style={styles.pillText} numberOfLines={1}>
            {tx(t, "delegateCurrent", { name: chosen.name })}
          </Text>
        </PressHighlight>
      ) : null}
      {chosen ? (
        <PressHighlight
          accessibilityRole="button"
          accessibilityLabel={tx(t, "delegateClear")}
          onPress={clear}
          hitSlop={8}
          style={styles.clear}
          testID="composer-delegate-clear"
        >
          <ClearIcon />
        </PressHighlight>
      ) : null}
      <AdaptiveModalSheet visible={open} onClose={closeDelegatePicker} header={header}>
        <View accessibilityRole="list" accessibilityLabel={tx(t, "delegateTitle")}>
          {targets.map((target) => {
            const note = notes.get(target.botId) ?? null;
            return (
              <PressHighlight
                key={target.key}
                accessibilityRole="button"
                accessibilityLabel={target.name}
                accessibilityHint={note ?? tx(t, "delegateNoteEmpty")}
                onPress={() => choose(target.botId)}
                style={styles.target}
                testID={`composer-delegate-target-${target.botId}`}
              >
                <DotMascot identity={target.botId} choice={target.mascot} small />
                <View style={styles.targetBody}>
                  <Text style={styles.targetName} numberOfLines={1}>
                    {target.name}
                  </Text>
                  <Text style={styles.note} numberOfLines={1}>
                    {note ?? tx(t, "delegateNoteEmpty")}
                  </Text>
                </View>
              </PressHighlight>
            );
          })}
        </View>
      </AdaptiveModalSheet>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // With no Bot chosen the control holds only the picker sheet. Out of flow, so the composer's
  // column gap does not add a blank row between the pills and the message box.
  hidden: { position: "absolute", width: 0, height: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    minHeight: 32,
    maxWidth: 280,
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  pillText: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  clear: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.full,
  },
  target: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 44,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
  },
  targetBody: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  targetName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
