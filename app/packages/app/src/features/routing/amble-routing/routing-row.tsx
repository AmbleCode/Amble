import { memo, useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Trash2 from "lucide-react-native/icons/trash";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import {
  SelectField,
  type SelectFieldDisplay,
  type SelectFieldOption,
} from "@/components/ui/select-field";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import type { DraggableListDragHandleProps } from "@/components/draggable-list.types";
import { DragGrip } from "./drag-grip";
import { formatCooldownEnd } from "./routing-model";
import type { RoutingRowModel, RoutingRowStatus } from "./types";

const ThemedArrowUp = withUnistyles(ArrowUp);
const ThemedArrowDown = withUnistyles(ArrowDown);
const ThemedTrash = withUnistyles(Trash2);
const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const dangerColor = (theme: Theme) => ({ color: theme.colors.destructive });

const moveUpIcon = <ThemedArrowUp size={ICON_SIZE.sm} uniProps={mutedColor} />;
const moveDownIcon = <ThemedArrowDown size={ICON_SIZE.sm} uniProps={mutedColor} />;
const removeIcon = <ThemedTrash size={ICON_SIZE.sm} uniProps={dangerColor} />;

const ATTENTION_KEYS = {
  sign_in: "ambleRouting.status.attentionSignIn",
  connection_missing: "ambleRouting.status.attentionMissing",
  error: "ambleRouting.status.attention",
} as const;

function statusPresentation(
  status: RoutingRowStatus,
  nowMs: number,
  t: (key: string, options?: Record<string, unknown>) => string,
): { label: string; variant: StatusBadgeVariant } {
  switch (status.kind) {
    case "active":
      return { label: t("ambleRouting.status.active"), variant: "success" };
    case "ready":
      return { label: t("ambleRouting.status.ready"), variant: "muted" };
    case "cooling_down":
      return {
        label:
          status.untilMs === null
            ? t("ambleRouting.status.coolingUnknown")
            : t("ambleRouting.status.cooling", { time: formatCooldownEnd(status.untilMs, nowMs) }),
        variant: "warning",
      };
    case "needs_attention":
      return { label: t(ATTENTION_KEYS[status.reason]), variant: "error" };
    case "off":
      return { label: t("ambleRouting.status.off"), variant: "muted" };
  }
}

export interface RoutingRowProps {
  row: RoutingRowModel;
  index: number;
  count: number;
  nowMs: number;
  compact: boolean;
  /** Present where pointer dragging reorders; absent where only the buttons do. */
  dragHandleProps?: DraggableListDragHandleProps;
  onMove: (id: string, delta: -1 | 1) => void;
  onRemove: (id: string) => void;
  onToggle: (id: string, enabled: boolean) => void;
  onModeChange: (id: string, modeId: string | null) => void;
  onAcceptDefaultModeChange: (id: string, accept: boolean) => void;
}

/** Select value for "no saved mode": the provider decides. */
const PROVIDER_DEFAULT = "";

/** One ordered entry: model, the key or login it uses, live status and its controls. */
export const RoutingRow = memo(function RoutingRow({
  row,
  index,
  count,
  nowMs,
  compact,
  dragHandleProps,
  onMove,
  onRemove,
  onToggle,
  onModeChange,
  onAcceptDefaultModeChange,
}: RoutingRowProps) {
  const { t } = useTranslation();
  const id = row.entry.id;
  const model = row.modelLabel || t("ambleRouting.row.defaultModel");
  const status = statusPresentation(row.status, nowMs, t);
  const moveUp = useCallback(() => onMove(id, -1), [id, onMove]);
  const moveDown = useCallback(() => onMove(id, 1), [id, onMove]);
  const remove = useCallback(() => onRemove(id), [id, onRemove]);
  const toggle = useCallback((next: boolean) => onToggle(id, next), [id, onToggle]);
  const connection = row.connectionLabel ?? t("ambleRouting.row.missingConnection");
  const { modes, defaultModeId } = row;
  const modeOptions = useMemo<SelectFieldOption<string>[]>(() => {
    const options: SelectFieldOption<string>[] = [
      {
        id: PROVIDER_DEFAULT,
        value: PROVIDER_DEFAULT,
        label: t("ambleRouting.mode.providerDefault"),
        testID: `amble-routing-mode-option-${id}-provider-default`,
      },
      ...modes.map((mode) => ({
        id: mode.id,
        value: mode.id,
        label: mode.label,
        testID: `amble-routing-mode-option-${id}-${mode.id}`,
      })),
    ];
    // A saved mode the provider no longer offers stays visible so it can be replaced, not hidden.
    if (defaultModeId && !modes.some((mode) => mode.id === defaultModeId)) {
      options.push({
        id: defaultModeId,
        value: defaultModeId,
        label: t("ambleRouting.mode.unknown", { mode: defaultModeId }),
        disabled: true,
      });
    }
    return options;
  }, [defaultModeId, id, modes, t]);
  const modeValue = defaultModeId ?? PROVIDER_DEFAULT;
  const modeDisplay = useMemo<SelectFieldDisplay>(
    () => ({
      label: modeOptions.find((option) => option.id === modeValue)?.label ?? modeValue,
    }),
    [modeOptions, modeValue],
  );
  const changeMode = useCallback(
    (next: string) => onModeChange(id, next === PROVIDER_DEFAULT ? null : next),
    [id, onModeChange],
  );
  const showMode = modes.length > 0 || defaultModeId !== null;
  const acceptDefault = useCallback(
    (next: boolean) => onAcceptDefaultModeChange(id, next),
    [id, onAcceptDefaultModeChange],
  );
  // Shown where a switch would otherwise be refused, and kept while saved so it can be turned off.
  const showAcceptDefault = row.offersNoModes || row.acceptsProviderDefaultMode;

  return (
    <View
      style={[styles.row, index > 0 && styles.divider, compact && styles.rowCompact]}
      testID={`amble-routing-row-${id}`}
      accessibilityLabel={`${index + 1}. ${model}, ${connection}, ${status.label}`}
    >
      <View style={styles.main}>
        {dragHandleProps ? (
          <DragGrip
            dragHandleProps={dragHandleProps}
            index={index}
            label={t("ambleRouting.row.reorder", { model })}
          />
        ) : null}
        <Text
          style={styles.position}
          accessibilityLabel={t("ambleRouting.row.position", { index: index + 1 })}
        >
          {index + 1}
        </Text>
        <View style={styles.text}>
          <Text style={[settingsStyles.rowTitle, !row.enabled && styles.dim]} numberOfLines={2}>
            {model}
          </Text>
          <View style={styles.meta}>
            <Text style={styles.metaText} numberOfLines={1}>
              {row.serviceLabel ? `${connection} · ${row.serviceLabel}` : connection}
            </Text>
            {row.subscription ? (
              <StatusBadge label={t("ambleRouting.row.subscription")} size="xs" />
            ) : null}
            {row.manualOnly ? (
              <StatusBadge label={t("ambleRouting.row.manualOnly")} size="xs" variant="warning" />
            ) : null}
          </View>
          {showMode ? (
            <View style={styles.modeRow}>
              <Text style={styles.metaText}>{t("ambleRouting.mode.short")}</Text>
              <View style={styles.modeField}>
                <SelectField
                  label={t("ambleRouting.mode.label", { model })}
                  value={modeValue}
                  selectedDisplay={modeDisplay}
                  options={modeOptions}
                  onChange={changeMode}
                  placeholder={t("ambleRouting.mode.providerDefault")}
                  emptyText={t("ambleRouting.mode.providerDefault")}
                  field={false}
                  size="sm"
                  disabled={!row.enabled}
                  testID={`amble-routing-mode-${id}`}
                  triggerTestID={`amble-routing-mode-trigger-${id}`}
                />
              </View>
            </View>
          ) : null}
          {showAcceptDefault ? (
            <View style={styles.acceptBlock} testID={`amble-routing-accept-default-${id}`}>
              <View style={styles.modeRow}>
                <Switch
                  value={row.acceptsProviderDefaultMode}
                  onValueChange={acceptDefault}
                  accessibilityLabel={t("ambleRouting.mode.acceptDefaultLabel", { model })}
                  testID={`amble-routing-accept-default-switch-${id}`}
                />
                <Text style={styles.metaText}>{t("ambleRouting.mode.acceptDefault")}</Text>
              </View>
              <Text style={styles.metaText}>{t("ambleRouting.mode.acceptDefaultHint")}</Text>
            </View>
          ) : null}
          {row.warnings.map((message) => (
            <Text key={message} style={styles.warningText} testID={`amble-routing-warning-${id}`}>
              {message}
            </Text>
          ))}
          {row.policyNote ? (
            <Text style={styles.metaText} testID={`amble-routing-policy-${id}`}>
              {row.policyNote}
            </Text>
          ) : null}
          {row.freeTier ? (
            <Text style={styles.metaText}>
              {t("ambleRouting.disclosure.freeTier", { service: row.serviceLabel ?? "" })}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={[styles.controls, compact && styles.controlsCompact]}>
        <View testID={`amble-routing-status-${id}`}>
          <StatusBadge label={status.label} variant={status.variant} size="sm" />
        </View>
        <View style={styles.actions}>
          <Switch
            value={row.enabled}
            onValueChange={toggle}
            accessibilityLabel={t("ambleRouting.row.use", { model })}
            testID={`amble-routing-toggle-${id}`}
          />
          <Button
            variant="ghost"
            size="sm"
            leftIcon={moveUpIcon}
            onPress={moveUp}
            disabled={index === 0}
            accessibilityLabel={t("ambleRouting.row.moveUp", { model })}
            testID={`amble-routing-move-up-${id}`}
          />
          <Button
            variant="ghost"
            size="sm"
            leftIcon={moveDownIcon}
            onPress={moveDown}
            disabled={index === count - 1}
            accessibilityLabel={t("ambleRouting.row.moveDown", { model })}
            testID={`amble-routing-move-down-${id}`}
          />
          <Button
            variant="ghost"
            size="sm"
            leftIcon={removeIcon}
            onPress={remove}
            accessibilityLabel={t("ambleRouting.row.remove", { model })}
            testID={`amble-routing-remove-${id}`}
          />
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    backgroundColor: theme.colors.surface1,
  },
  divider: { borderTopWidth: 1, borderTopColor: theme.colors.border },
  rowCompact: { flexDirection: "column", alignItems: "stretch", gap: theme.spacing[2] },
  main: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  position: {
    width: theme.spacing[6],
    textAlign: "center",
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  text: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  meta: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: theme.spacing[2] },
  modeRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: theme.spacing[2] },
  modeField: { minWidth: 160, maxWidth: "100%" },
  acceptBlock: { gap: theme.spacing[1] },
  metaText: { flexShrink: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  warningText: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
  dim: { color: theme.colors.foregroundMuted },
  controls: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3], flexShrink: 0 },
  controlsCompact: {
    flexShrink: 1,
    flexDirection: "column",
    alignItems: "flex-start",
    gap: theme.spacing[2],
  },
  actions: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
}));
