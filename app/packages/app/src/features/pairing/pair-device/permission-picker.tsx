// Choosing what one paired device may do: presets, a plain summary, then grouped rows with
// levels. Design notes (patterns only, no code copied): Gitea's per-category No access / Read /
// Write choice; Mantine's segmented control. The computer enforces every choice.
import ShieldAlert from "lucide-react-native/icons/shield-alert";
import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import {
  PERMISSION_GROUPS,
  PERMISSION_ROWS,
  activeLevels,
  hasDangerousGrant,
  levelOf,
  requiredRows,
  rowsIn,
  unknownPermissions,
  withLevel,
  type PermissionRow,
} from "@/devices/permission-model";
import { FULL_ACCESS_PERMISSIONS } from "@/devices/scope-summary";
import type { Theme } from "@/styles/theme";
import { VIEWER_PERMISSIONS } from "@/stores/access-templates-store";

export const COLLABORATOR_PERMISSIONS = ["daemon.read", "workspace.read", "workspace.write"];

type PresetId = "viewer" | "collaborator" | "full" | "custom";

const PRESETS: readonly { id: Exclude<PresetId, "custom">; permissions: readonly string[] }[] = [
  { id: "viewer", permissions: VIEWER_PERMISSIONS },
  { id: "collaborator", permissions: COLLABORATOR_PERMISSIONS },
  { id: "full", permissions: FULL_ACCESS_PERMISSIONS },
];

export function presetOf(held: readonly string[]): PresetId {
  const found = PRESETS.find(
    (preset) =>
      preset.permissions.length === held.length &&
      preset.permissions.every((permission) => held.includes(permission)),
  );
  return found?.id ?? "custom";
}

const rowTitle = (row: PermissionRow, t: TFunction) => t(`deviceAccess.row.${row.id}`);
const levelName = (id: string, t: TFunction) => t(`deviceAccess.level.${id}`);
const isSwitch = (row: PermissionRow) => row.levels.length === 2;

const WarningIcon = withUnistyles(ShieldAlert, (theme: Theme) => ({
  color: theme.colors.statusWarning,
}));

/** A kind of access that is not a set of permissions, such as sharing only apps. */
export interface OtherAccessChoice {
  value: string;
  label: string;
  hint: string;
  testID: string;
}

export interface PermissionPickerProps {
  held: readonly string[];
  /** Absent for a read-only view of what the device holds. */
  onChange?: (permissions: string[]) => void;
  disabled?: boolean;
  /** Undefined for a computer that does not report the setting. */
  accounts?: boolean;
  onAccountsChange?: (value: boolean) => void;
  /** What the computer can grant. Levels it cannot grant are shown off, and never saved. */
  available?: readonly string[];
  /** Offered beside the presets. While one is active, the permission list is not shown. */
  others?: readonly OtherAccessChoice[];
  activeOther?: string | null;
  onOther?: (value: string) => void;
}

export function PermissionPicker({
  held,
  onChange: onChangeProp,
  available,
  disabled = false,
  accounts,
  onAccountsChange,
  others = NO_OTHERS,
  activeOther = null,
  onOther,
}: PermissionPickerProps) {
  const { t } = useTranslation();
  const onChange = useMemo(
    () =>
      onChangeProp && available
        ? (next: string[]) => onChangeProp(next.filter((p) => available.includes(p)))
        : onChangeProp,
    [onChangeProp, available],
  );
  const editing = onChange !== undefined;
  const preset = presetOf(held);
  const other = others.find((item) => item.value === activeOther);
  const custom = preset === "custom";
  const options = useMemo(
    () => [
      ...(["viewer", "collaborator", "full"] as const).map((id) => ({
        value: id as string,
        label: t(`deviceAccess.preset.${id}`),
        testID: `permission-preset-${id}`,
        disabled,
      })),
      ...others.map(({ value, label, testID }) => ({ value, label, testID, disabled })),
      // Only the name of what is already ticked below, so it never looks like a dead button.
      ...(custom && !other
        ? [
            {
              value: "custom",
              label: t("deviceAccess.preset.custom"),
              testID: "permission-preset-custom",
              disabled,
            },
          ]
        : []),
    ],
    [t, others, custom, other, disabled],
  );
  const choose = useCallback(
    (id: string) => {
      const chosen = PRESETS.find((item) => item.id === id);
      if (!chosen) {
        if (id !== "custom") onOther?.(id);
        return;
      }
      onChange?.(FULL_ACCESS_PERMISSIONS.filter((p) => chosen.permissions.includes(p)));
    },
    [onChange, onOther],
  );
  const heading = (
    <Text style={styles.heading} accessibilityRole="header">
      {t("deviceAccess.heading")}
    </Text>
  );
  const selector = editing ? (
    <View style={styles.presets}>
      <SegmentedControl
        options={options}
        value={other?.value ?? preset}
        onValueChange={choose}
        variant="grouped"
        wrap
        testID="permission-presets"
      />
      <Text style={styles.hint}>{other?.hint ?? t(`deviceAccess.preset.${preset}Hint`)}</Text>
    </View>
  ) : null;
  return (
    <View style={styles.root} testID="permission-picker">
      {heading}
      {selector}
      {other ? null : (
        <PermissionDetails
          held={held}
          onChange={onChange}
          available={available}
          disabled={disabled}
          accounts={accounts}
          onAccountsChange={onAccountsChange}
        />
      )}
    </View>
  );
}

const NO_OTHERS: readonly OtherAccessChoice[] = [];

/** What the chosen permissions come to: a summary, the warning and every row. */
function PermissionDetails({
  held,
  onChange,
  available,
  disabled,
  accounts,
  onAccountsChange,
}: Pick<
  PermissionPickerProps,
  "held" | "onChange" | "available" | "accounts" | "onAccountsChange"
> & {
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const editing = onChange !== undefined;
  return (
    <>
      <Summary held={held} />
      {hasDangerousGrant(held) ? (
        <View style={styles.danger} testID="permission-danger">
          <WarningIcon size={18} />
          <View style={styles.dangerText}>
            <Text style={styles.dangerTitle}>{t("deviceAccess.dangerTitle")}</Text>
            <Text style={styles.hint}>{t("deviceAccess.dangerBody")}</Text>
          </View>
        </View>
      ) : null}
      {PERMISSION_GROUPS.map((group) => (
        <View key={group} style={styles.group}>
          <Text style={styles.groupTitle}>{t(`deviceAccess.group.${group}`)}</Text>
          <View style={styles.card}>
            {rowsIn(group).map((row, index) => (
              <PickerRow
                key={row.id}
                row={row}
                held={held}
                available={available}
                first={index === 0}
                disabled={disabled}
                onChange={onChange}
              />
            ))}
          </View>
        </View>
      ))}
      {unknownPermissions(held).length ? (
        <Text style={styles.hint} testID="permission-unknown">
          {t("deviceAccess.unknown", { list: unknownPermissions(held).join(", ") })}
        </Text>
      ) : null}
      {accounts !== undefined ? (
        <View style={styles.group}>
          <Text style={styles.groupTitle}>{t("deviceAccess.group.agents")}</Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <View style={styles.rowHead}>
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle}>{t("deviceAccess.row.accounts")}</Text>
                  <Text style={styles.hint}>
                    {t(`deviceAccess.desc.accounts.${accounts ? "on" : "off"}`)}
                  </Text>
                </View>
                {editing ? (
                  <Switch
                    value={accounts}
                    onValueChange={onAccountsChange}
                    disabled={disabled}
                    accessibilityLabel={t("deviceAccess.row.accounts")}
                    testID="permission-accounts"
                  />
                ) : (
                  <Text style={styles.badge}>{levelName(accounts ? "on" : "none", t)}</Text>
                )}
              </View>
            </View>
          </View>
        </View>
      ) : null}
    </>
  );
}

function Summary({ held }: { held: readonly string[] }) {
  const { t } = useTranslation();
  const active = activeLevels(held);
  const off = PERMISSION_ROWS.filter((row) => levelOf(row, held).id === "none");
  return (
    <View style={styles.summary} testID="permission-summary" accessible>
      {active.length === 0 ? (
        <Text style={styles.hint}>{t("deviceAccess.summaryEmpty")}</Text>
      ) : (
        <>
          <Text style={styles.summaryLabel}>{t("deviceAccess.summaryCan")}</Text>
          <View style={styles.chips}>
            {active.map(({ row, level }) => (
              <Text
                key={row.id}
                style={[styles.chip, level.danger && styles.chipDanger]}
                testID={`permission-chip-${row.id}`}
              >
                {t("deviceAccess.chip", {
                  row: rowTitle(row, t),
                  level: levelName(level.id, t),
                })}
              </Text>
            ))}
          </View>
        </>
      )}
      {active.length > 0 && off.length > 0 ? (
        <Text style={styles.hint}>
          {t("deviceAccess.summaryCannot", { list: off.map((row) => rowTitle(row, t)).join(", ") })}
        </Text>
      ) : null}
    </View>
  );
}

function PickerRow({
  row,
  held,
  available,
  first,
  disabled,
  onChange,
}: {
  row: PermissionRow;
  held: readonly string[];
  available?: readonly string[];
  first: boolean;
  disabled: boolean;
  onChange?: (permissions: string[]) => void;
}) {
  const { t } = useTranslation();
  const level = levelOf(row, held);
  const title = rowTitle(row, t);
  const choose = useCallback(
    (id: string) => onChange?.(withLevel(held, row.id, id)),
    [onChange, held, row.id],
  );
  const toggle = useCallback(
    (value: boolean) => onChange?.(withLevel(held, row.id, value ? "on" : "none")),
    [onChange, held, row.id],
  );
  const options = useMemo(
    () =>
      row.levels.map((item) => ({
        value: item.id,
        label: levelName(item.id, t),
        testID: `permission-${row.id}-${item.id}`,
        disabled: !item.permissions.every((p) => !available || available.includes(p)),
      })),
    [row.levels, row.id, t, available],
  );
  const needs = requiredRows(row.id, level.id)
    .filter(() => level.id !== "none")
    .map((need) => {
      const needed = PERMISSION_ROWS.find((r) => r.id === need.row)!;
      return t("deviceAccess.needsItem", {
        row: rowTitle(needed, t),
        level: levelName(need.level, t),
      });
    });
  return (
    <View style={[styles.row, !first && styles.rowDivider]} testID={`permission-row-${row.id}`}>
      <View style={styles.rowHead}>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle}>{title}</Text>
          <Text style={[styles.hint, level.danger && styles.hintDanger]}>
            {t(`deviceAccess.desc.${row.id}.${level.id}`)}
          </Text>
          {needs.length ? (
            <Text style={styles.hint}>{t("deviceAccess.needs", { list: needs.join(", ") })}</Text>
          ) : null}
        </View>
        {!onChange ? (
          <Text style={[styles.badge, level.danger && styles.badgeDanger]}>
            {levelName(level.id, t)}
          </Text>
        ) : isSwitch(row) ? (
          <Switch
            value={level.id === "on"}
            onValueChange={toggle}
            disabled={
              disabled ||
              !row.levels[1]!.permissions.every((p) => !available || available.includes(p))
            }
            accessibilityLabel={title}
            testID={`permission-${row.id}-switch`}
          />
        ) : null}
      </View>
      {onChange && !isSwitch(row) ? (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={title}
          pointerEvents={disabled ? "none" : "auto"}
          style={disabled ? styles.disabled : undefined}
        >
          <SegmentedControl
            options={options}
            value={level.id}
            onValueChange={choose}
            variant="grouped"
            fill
            wrap
            testID={`permission-${row.id}-levels`}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[4] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  presets: { gap: theme.spacing[2] },
  summary: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  summaryLabel: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  chip: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: 2,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  chipDanger: {
    color: theme.colors.statusWarning,
    borderColor: theme.colors.statusWarning,
    backgroundColor: theme.colors.statusWarningTint,
  },
  danger: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.statusWarning,
    backgroundColor: theme.colors.statusWarningTint,
  },
  dangerText: { flex: 1, minWidth: 0, gap: 2 },
  dangerTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  group: { gap: theme.spacing[2] },
  groupTitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  card: {
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  row: { gap: theme.spacing[2], padding: theme.spacing[3] },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.colors.border },
  rowHead: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  hintDanger: { color: theme.colors.statusWarning },
  badge: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  badgeDanger: { color: theme.colors.statusWarning },
  disabled: { opacity: 0.5 },
}));
