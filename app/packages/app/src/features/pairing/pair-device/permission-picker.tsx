// Choosing what one paired device may do: presets, a plain summary, then grouped rows with
// levels. Design notes (patterns only, no code copied): Gitea's per-category No access / Read /
// Write choice; Mantine's segmented control. The computer enforces every choice.
import ShieldAlert from "lucide-react-native/icons/shield-alert";
import { useCallback, useMemo, useState, type ReactNode } from "react";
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
import { COLLABORATOR_PERMISSIONS } from "@/stores/access-templates-store";

type PresetId = "collaborator" | "full" | "custom";

/** Which template these permissions are, among those this computer can grant. */
export function presetOf(held: readonly string[], available?: readonly string[]): PresetId {
  const same = (wanted: readonly string[]) => {
    const granted = wanted.filter((p) => !available || available.includes(p));
    return (
      granted.length > 0 &&
      granted.length === held.length &&
      granted.every((permission) => held.includes(permission))
    );
  };
  if (same(FULL_ACCESS_PERMISSIONS)) return "full";
  return same(COLLABORATOR_PERMISSIONS) ? "collaborator" : "custom";
}

const rowTitle = (row: PermissionRow, t: TFunction) => t(`deviceAccess.row.${row.id}`);
const levelName = (id: string, t: TFunction) => t(`deviceAccess.level.${id}`);
const isSwitch = (row: PermissionRow) => row.levels.length === 2;

const WarningIcon = withUnistyles(ShieldAlert, (theme: Theme) => ({
  color: theme.colors.statusWarning,
}));

/** Sharing only chosen apps. It is its own kind of invitation, not a set of permissions. */
export interface AppsChoice {
  active: boolean;
  onChoose: () => void;
}

/** Single switches: a stricter kind of grant the computer keeps apart from permissions. */
export interface SingleSwitchesChoice {
  on: boolean;
  onChange: (on: boolean) => void;
  /** Shown in place of the permission list while on. */
  children: ReactNode;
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
  /** Offered as "Viewer" where apps can be shared. */
  apps?: AppsChoice;
  /** Offered under Custom where the computer supports it. */
  single?: SingleSwitchesChoice;
}

export function PermissionPicker({
  held,
  onChange: onChangeProp,
  available,
  disabled = false,
  accounts,
  onAccountsChange,
  apps,
  single,
}: PermissionPickerProps) {
  const { t } = useTranslation();
  /** Set by tapping Custom, which keeps it highlighted until something changes. */
  const [tapped, setTapped] = useState<string | null>(null);
  const onChange = useMemo(
    () =>
      onChangeProp
        ? (next: string[]) => {
            setTapped(null);
            onChangeProp(available ? next.filter((p) => available.includes(p)) : next);
          }
        : undefined,
    [onChangeProp, available],
  );
  const editing = onChange !== undefined;
  const viewer = apps?.active === true;
  const singleOn = !viewer && single?.on === true;
  let highlighted: PresetId | "viewer" = presetOf(held, available);
  if (viewer) highlighted = "viewer";
  else if (singleOn || tapped === keyOf(held)) highlighted = "custom";
  const hasApps = apps !== undefined;
  const options = useMemo(
    () =>
      (["viewer", "collaborator", "full", "custom"] as const)
        .filter((id) => id !== "viewer" || hasApps)
        .map((id) => ({
          value: id,
          label: t(`deviceAccess.preset.${id}`),
          testID: `permission-preset-${id}`,
          disabled,
        })),
    [t, hasApps, disabled],
  );
  const choose = useCallback(
    (id: PresetId | "viewer") => {
      if (id === "viewer") {
        setTapped(null);
        apps?.onChoose();
        return;
      }
      if (id === "custom") {
        // Keeps what is selected. Coming from Viewer nothing is, so nothing is granted.
        if (viewer) onChange?.([]);
        setTapped(keyOf(viewer ? [] : held));
        return;
      }
      const wanted = id === "full" ? FULL_ACCESS_PERMISSIONS : COLLABORATOR_PERMISSIONS;
      onChange?.(FULL_ACCESS_PERMISSIONS.filter((p) => wanted.includes(p)));
    },
    [apps, viewer, held, onChange],
  );
  const heading = (
    <Text style={styles.heading} accessibilityRole="header">
      {t(editing ? "deviceAccess.defaults" : "deviceAccess.heading")}
    </Text>
  );
  const selector = editing ? (
    <View style={styles.presets}>
      <SegmentedControl
        options={options}
        value={highlighted}
        onValueChange={choose}
        variant="grouped"
        wrap
        testID="permission-presets"
      />
      <Text style={styles.hint}>{t(`deviceAccess.preset.${highlighted}Hint`)}</Text>
    </View>
  ) : null;
  let details: ReactNode = null;
  if (singleOn) {
    details = (
      <>
        <NotInSingleSwitches held={held} />
        {single?.children}
      </>
    );
  } else if (!viewer) {
    details = (
      <PermissionDetails
        held={held}
        onChange={onChange}
        available={available}
        disabled={disabled}
        accounts={accounts}
        onAccountsChange={onAccountsChange}
      />
    );
  }
  return (
    <View style={styles.root} testID="permission-picker">
      {heading}
      {selector}
      {editing && single && highlighted === "custom" ? (
        <SingleSwitchesRow single={single} disabled={disabled} />
      ) : null}
      {details}
    </View>
  );
}

const keyOf = (permissions: readonly string[]) => [...permissions].sort().join(" ");

function SingleSwitchesRow({
  single,
  disabled,
}: {
  single: SingleSwitchesChoice;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={styles.rowHead}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>{t("deviceAccess.singleOnly")}</Text>
            <Text style={styles.hint}>{t("deviceAccess.singleOnlyHint")}</Text>
          </View>
          <Switch
            value={single.on}
            onValueChange={single.onChange}
            disabled={disabled}
            accessibilityLabel={t("deviceAccess.singleOnly")}
            testID="permission-single-switches"
          />
        </View>
      </View>
    </View>
  );
}

/** Names what was ticked that single switches cannot give, so nothing goes missing unsaid. */
function NotInSingleSwitches({ held }: { held: readonly string[] }) {
  const { t } = useTranslation();
  const dropped = activeLevels(held)
    .filter(({ row, level }) => row.id !== "workspace" || level.id === "manage")
    .map(({ row, level }) =>
      t("deviceAccess.chip", { row: rowTitle(row, t), level: levelName(level.id, t) }),
    );
  if (!dropped.length) return null;
  return (
    <Text style={styles.hint} testID="permission-single-dropped">
      {t("deviceAccess.singleDropped", { list: dropped.join(", ") })}
    </Text>
  );
}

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
