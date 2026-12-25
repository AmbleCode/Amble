import { useCallback, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Platform, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Plus from "lucide-react-native/icons/plus";
import X from "lucide-react-native/icons/x";
import { distinctSwitchingProviders } from "@getpaseo/protocol/provider-switching";
import { orderAutomaticKeys } from "@getpaseo/protocol/agent-labels";
import { AGENT_KEY_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { useHostKeyEditing } from "./running-chat-keys";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { followsComputerOrder, orderForDisplay } from "../computer-order/model";
import { AutomaticAccountChoices } from "./account-choices";

function editLabel(expanded: boolean, editable: boolean) {
  if (expanded) return "modelSelector.hideKeyOrder";
  return editable ? "modelSelector.editSwitchingList" : "modelSelector.editKeyOrder";
}

/** An edit applies to one chat when the computer keeps the order for new ones. */
function scopeText(scope: "conversation" | "device", keys: readonly ProviderSelectorProvider[]) {
  const oneChat = scope === "conversation" || followsComputerOrder(keys.map((key) => key.id));
  return oneChat ? "modelSelector.keyOrderAgentScope" : "modelSelector.keyOrderDraftScope";
}

/** Asks for an update only for an edit this computer reports it cannot save. */
function HostUpdateNotes({
  serverId,
  canOrder,
  canSelect,
}: {
  serverId: string | null | undefined;
  canOrder: boolean;
  canSelect: boolean;
}) {
  const { t } = useTranslation();
  const host = useHostKeyEditing(serverId);
  return (
    <>
      {!canOrder && host.order === false ? (
        <Text style={styles.hint}>{t("modelSelector.keyOrderUnavailable")}</Text>
      ) : null}
      {!canSelect && host.selection === false ? (
        <Text style={styles.hint}>{t("modelSelector.keySelectionUnavailable")}</Text>
      ) : null}
    </>
  );
}

export function AutomaticKeyOrder({
  keys,
  accounts = false,
  order,
  onChange,
  scope = "device",
  source,
  availableKeys = keys,
  onSelectionChange,
  onCreateConnection,
  serverId,
}: {
  keys: readonly ProviderSelectorProvider[];
  accounts?: boolean;
  order: readonly string[];
  onChange?: (ids: string[]) => void | Promise<void>;
  scope?: "conversation" | "device";
  source?: string;
  availableKeys?: readonly ProviderSelectorProvider[];
  onSelectionChange?: (source: string, ids: string[]) => void | Promise<void>;
  onCreateConnection?: () => void;
  /** The computer whose support decides whether a missing edit means "update Amble". */
  serverId?: string | null;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"order" | "selection" | null>(null);
  const saving = useRef(false);
  const [adding, setAdding] = useState(false);
  const compact = useIsCompactFormFactor();
  const [expanded, setExpanded] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const ordered = useMemo(() => orderAutomaticKeys(keys, orderForDisplay(order)), [keys, order]);
  const visibleOrdered = ordered;
  const available = useMemo(
    () =>
      distinctSwitchingProviders(
        availableKeys.filter(
          (candidate) =>
            !ordered.some(
              (entry) =>
                entry.id === candidate.id ||
                (entry.cliAccountKey && entry.cliAccountKey === candidate.cliAccountKey),
            ),
        ),
      ),
    [availableKeys, ordered],
  );
  const save = useCallback(
    async (change: () => void | Promise<void>, message: string, kind: "order" | "selection") => {
      if (saving.current) return;
      saving.current = true;
      setBusy(true);
      setError(null);
      try {
        await change();
        setAnnouncement(message);
        if (Platform.OS !== "web") AccessibilityInfo.announceForAccessibility(message);
      } catch {
        console.warn(
          kind === "order"
            ? AGENT_KEY_DIAGNOSTIC_CODES.ORDER_SAVE_FAILED
            : AGENT_KEY_DIAGNOSTIC_CODES.SELECTION_SAVE_FAILED,
        );
        setError(kind);
      } finally {
        saving.current = false;
        setBusy(false);
      }
    },
    [],
  );
  const changeMembership = useCallback(
    (entry: ProviderSelectorProvider, include: boolean) => {
      if (!source || !onSelectionChange) return;
      if (
        include &&
        (!available.some((candidate) => candidate.id === entry.id) || ordered.length >= 100)
      )
        return;
      const ids = include
        ? [...ordered.map((key) => key.id), entry.id]
        : ordered.filter((key) => key.id !== entry.id).map((key) => key.id);
      void save(
        () => onSelectionChange(source, ids),
        t(include ? "modelSelector.switchingAdded" : "modelSelector.switchingRemoved", {
          key: entry.label,
        }),
        "selection",
      );
    },
    [source, onSelectionChange, available, ordered, save, t],
  );
  const move = async (index: number, offset: number) => {
    if (!onChange || busy) return;
    const entry = visibleOrdered[index];
    const target = visibleOrdered[index + offset];
    if (!entry || !target) return;
    const ids = ordered.map((key) => key.id);
    const from = ids.indexOf(entry.id);
    const to = ids.indexOf(target.id);
    if (from < 0 || to < 0) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    const otherKeys = order.filter((id) => !keys.some((key) => key.id === id));
    await save(
      () => onChange([...ids, ...otherKeys].slice(0, 100)),
      t("modelSelector.keyMoved", {
        key: entry.label,
        position: index + offset + 1,
      }),
      "order",
    );
  };
  const toggleExpanded = useCallback(() => setExpanded((value) => !value), []);
  const toggleAdding = useCallback(() => setAdding((value) => !value), []);
  const expandedState = useMemo(() => ({ expanded }), [expanded]);
  const addingState = useMemo(() => ({ expanded: adding }), [adding]);
  const addMembership = useCallback(
    (entry: ProviderSelectorProvider) => changeMembership(entry, true),
    [changeMembership],
  );
  const removeMembership = (entry: ProviderSelectorProvider) => changeMembership(entry, false);
  return (
    <View style={styles.section} testID="automatic-key-order">
      <View style={styles.row}>
        <View style={styles.summary}>
          <Text style={styles.heading}>{t("modelSelector.keyOrder")}</Text>
          {!expanded ? (
            <Text style={styles.label} numberOfLines={1}>
              {visibleOrdered.map((key) => key.label).join(" → ") ||
                t("modelSelector.switchingEmpty")}
            </Text>
          ) : null}
        </View>
        <Button
          variant="ghost"
          size={compact ? "md" : "sm"}
          onPress={toggleExpanded}
          accessibilityState={expandedState}
          testID="automatic-key-order-edit"
        >
          {t(editLabel(expanded, !!onSelectionChange))}
        </Button>
      </View>
      <Text style={styles.hint}>{t(scopeText(scope, keys))}</Text>
      <HostUpdateNotes
        serverId={serverId}
        canOrder={Boolean(onChange)}
        canSelect={Boolean(onSelectionChange)}
      />
      {expanded && visibleOrdered.length === 0 ? (
        <Text style={styles.label}>{t("modelSelector.switchingEmpty")}</Text>
      ) : null}
      {expanded
        ? visibleOrdered.map((entry, index) => (
            <OrderedKeyRow
              key={entry.id}
              entry={entry}
              index={index}
              count={visibleOrdered.length}
              busy={busy}
              onMove={onChange ? move : undefined}
              onRemove={onSelectionChange ? removeMembership : undefined}
            />
          ))
        : null}
      {expanded && onSelectionChange ? (
        <>
          <Button
            variant="secondary"
            style={styles.addButton}
            size={compact ? "md" : "sm"}
            leftIcon={Plus}
            disabled={busy}
            onPress={toggleAdding}
            accessibilityState={addingState}
            testID="automatic-key-add"
          >
            {t(accounts ? "modelSelector.addSwitchingAccount" : "modelSelector.addSwitchingKey")}
          </Button>
          {adding ? (
            <AutomaticAccountChoices
              available={available}
              atLimit={ordered.length >= 100}
              busy={busy}
              onAdd={addMembership}
              onCreateConnection={onCreateConnection}
            />
          ) : null}
        </>
      ) : null}
      <Text style={styles.announcement} aria-live="polite">
        {announcement}
      </Text>
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {t(
            error === "selection"
              ? "modelSelector.keySelectionSaveFailed"
              : "modelSelector.keyOrderSaveFailed",
          )}
        </Text>
      ) : null}
    </View>
  );
}

function OrderedKeyRow({
  entry,
  index,
  count,
  busy,
  onMove,
  onRemove,
}: {
  entry: ProviderSelectorProvider;
  index: number;
  count: number;
  busy: boolean;
  onMove?: (index: number, offset: number) => Promise<void>;
  onRemove?: (entry: ProviderSelectorProvider) => void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const up = useCallback(() => void onMove?.(index, -1), [onMove, index]);
  const down = useCallback(() => void onMove?.(index, 1), [onMove, index]);
  const remove = useCallback(() => onRemove?.(entry), [onRemove, entry]);
  const size = compact ? "md" : "sm";
  return (
    <View style={styles.row} testID={`automatic-key-order-${entry.id}`}>
      <Text style={styles.position}>{index + 1}</Text>
      <Text style={styles.label} numberOfLines={2}>
        {entry.label}
      </Text>
      <View style={styles.actions}>
        {onMove ? (
          <>
            <Button
              variant="ghost"
              size={size}
              leftIcon={ArrowUp}
              accessibilityLabel={t("modelSelector.moveKeyUp", { key: entry.label })}
              disabled={busy || index === 0}
              onPress={up}
              testID={`automatic-key-up-${entry.id}`}
            />
            <Button
              variant="ghost"
              size={size}
              leftIcon={ArrowDown}
              accessibilityLabel={t("modelSelector.moveKeyDown", { key: entry.label })}
              disabled={busy || index === count - 1}
              onPress={down}
              testID={`automatic-key-down-${entry.id}`}
            />
          </>
        ) : null}
        {onRemove ? (
          <Button
            variant="ghost"
            size={size}
            leftIcon={X}
            accessibilityLabel={t("modelSelector.removeFromSwitching", { key: entry.label })}
            disabled={busy}
            onPress={remove}
            testID={`automatic-key-remove-${entry.id}`}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: {
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    gap: theme.spacing[1],
  },
  heading: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foregroundMuted,
  },
  summary: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  hint: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  announcement: { height: 0, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2], minHeight: 44 },
  position: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  label: { flex: 1, minWidth: 0, fontSize: theme.fontSize.base, color: theme.colors.foreground },
  actions: { flexDirection: "row", gap: theme.spacing[1] },
  addButton: { alignSelf: "flex-start", marginTop: theme.spacing[1] },
  error: { fontSize: theme.fontSize.sm, color: theme.colors.destructive },
}));
