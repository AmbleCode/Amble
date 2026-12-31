import { memo, useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Check from "lucide-react-native/icons/check";
import Clock from "lucide-react-native/icons/clock";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import type { PoolConnectionSummary, PoolEntrySummary } from "@getpaseo/protocol/credential-pool";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { MissingAgent } from "./missing-agent";
import { settingsStyles } from "@/styles/settings";
import type { Theme } from "@/styles/theme";
import {
  canRefresh,
  canReplaceSignIn,
  canReset,
  duplicateLabel,
  formatCooldownTime,
  moveTarget,
  reasonTranslationKey,
  sourceNote,
  statusView,
} from "./model";

export type RowAction = "up" | "down" | "refresh" | "reset" | "remove";

/**
 * What the saved connection behind a row can do. The Connections screen owns those flows (key
 * check, CLI sign-in); the list only offers them.
 */
export interface PoolConnectionActions {
  /**
   * Whether turning this connection on is possible, whether Amble can check its key, and the
   * agent program it needs when the computer reports that program is not installed.
   */
  describe(connection: PoolConnectionSummary): {
    canTurnOn: boolean;
    checked: boolean;
    missingAgent?: MissingAgent;
  };
  toggle(connection: PoolConnectionSummary): void;
  edit(connection: PoolConnectionSummary): void;
  signIn(connection: PoolConnectionSummary): void;
  /** Replace a saved login with a new one. Absent on a computer that cannot. */
  signInAgain?(entry: PoolEntrySummary): void;
  /** Stop what is running for a connection that is about to be removed. */
  removing?(connection: PoolConnectionSummary): Promise<void>;
  /** Open the agent's setup, which explains how to install it. */
  setUpAgent?(connection: PoolConnectionSummary, agent: MissingAgent): void;
}

export interface PoolRowProps {
  connections?: PoolConnectionActions;
  entry: PoolEntrySummary;
  all: readonly PoolEntrySummary[];
  /** Position among this provider's entries. */
  index: number;
  count: number;
  disabled: boolean;
  onAction: (entry: PoolEntrySummary, action: RowAction) => void;
}

const ThemedMore = withUnistyles(MoreHorizontal, (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
}));
const ThemedOk = withUnistyles(Check, (theme: Theme) => ({ color: theme.colors.statusSuccess }));
const ThemedClock = withUnistyles(Clock, (theme: Theme) => ({ color: theme.colors.statusWarning }));
const ThemedWarn = withUnistyles(TriangleAlert, (theme: Theme) => ({
  color: theme.colors.statusDanger,
}));

function StatusChip({ entry }: { entry: PoolEntrySummary }) {
  const { t } = useTranslation();
  const view = statusView(entry);
  let text: string;
  let icon;
  if (view.kind === "ready") {
    text = t("credentialPool.status.ready");
    icon = <ThemedOk size={14} />;
  } else if (view.kind === "cooling") {
    text =
      view.until === null
        ? t("credentialPool.status.coolingNoTime")
        : t("credentialPool.status.cooling", { time: formatCooldownTime(view.until) });
    icon = <ThemedClock size={14} />;
  } else {
    const key = view.reason ? reasonTranslationKey(view.reason) : null;
    const reason = key ? t(`credentialPool.reason.${key}`) : view.reason;
    text = reason
      ? t("credentialPool.status.needsSignInReason", { reason })
      : t("credentialPool.status.needsSignIn");
    icon = <ThemedWarn size={14} />;
  }
  return (
    <View style={styles.statusLine}>
      <View style={styles.chip} testID={`credential-pool-status-${entry.id}`}>
        {icon}
        <Text style={styles.chipText}>{text}</Text>
      </View>
      {view.paused ? (
        <View style={styles.chip}>
          <Text style={styles.chipText}>{t("credentialPool.status.paused")}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** A connection the pool made from one of its own entries, not one saved by another flow. */
function isPoolMade(connection: PoolConnectionSummary): boolean {
  return /^(cli-account|direct-key)-pool-/.test(connection.id);
}

function ConnectionItems({
  entry,
  connection,
  actions,
}: {
  entry: PoolEntrySummary;
  connection: PoolConnectionSummary;
  actions: PoolConnectionActions;
}) {
  const { t } = useTranslation();
  const { canTurnOn, checked } = actions.describe(connection);
  // The pool keeps its own dead entries off, so turning one on would not last.
  const heldOff = entry.status === "dead" && isPoolMade(connection);
  // A borrowed key is read from its owner, so an edit here would be overwritten.
  const editable = !(entry.borrowed && connection.kind === "key");
  const toggle = useCallback(() => actions.toggle(connection), [actions, connection]);
  const edit = useCallback(() => actions.edit(connection), [actions, connection]);
  const signIn = useCallback(() => actions.signIn(connection), [actions, connection]);
  let toggleLabel: string | null = null;
  if (connection.enabled) toggleLabel = t("credentialPool.menu.turnOff");
  else if (canTurnOn && !heldOff)
    toggleLabel = t(checked ? "credentialPool.menu.checkAndTurnOn" : "credentialPool.menu.turnOn");
  return (
    <>
      {toggleLabel ? <DropdownMenuItem onSelect={toggle}>{toggleLabel}</DropdownMenuItem> : null}
      {connection.cliSignIn && !(actions.signInAgain && canReplaceSignIn(entry)) ? (
        <DropdownMenuItem onSelect={signIn}>{t("credentialPool.menu.signIn")}</DropdownMenuItem>
      ) : null}
      {editable ? (
        <DropdownMenuItem onSelect={edit}>
          {t(connection.kind === "key" ? "credentialPool.menu.edit" : "credentialPool.menu.rename")}
        </DropdownMenuItem>
      ) : null}
    </>
  );
}

function RowMenu({
  entry,
  index,
  count,
  disabled,
  connections,
  onAction,
}: Omit<PoolRowProps, "all">) {
  const { t } = useTranslation();
  const up = useCallback(() => onAction(entry, "up"), [entry, onAction]);
  const down = useCallback(() => onAction(entry, "down"), [entry, onAction]);
  const refresh = useCallback(() => onAction(entry, "refresh"), [entry, onAction]);
  const reset = useCallback(() => onAction(entry, "reset"), [entry, onAction]);
  const remove = useCallback(() => onAction(entry, "remove"), [entry, onAction]);
  const signInAgain = useCallback(() => connections?.signInAgain?.(entry), [connections, entry]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        testID={`credential-pool-menu-${entry.id}`}
        accessibilityRole="button"
        accessibilityLabel={t("credentialPool.menu.label", { label: entry.label })}
        disabled={disabled}
        style={styles.menuTrigger}
      >
        <ThemedMore size={20} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" width={220}>
        {connections && entry.connection ? (
          <ConnectionItems entry={entry} connection={entry.connection} actions={connections} />
        ) : null}
        {connections?.signInAgain && canReplaceSignIn(entry) ? (
          <DropdownMenuItem onSelect={signInAgain}>
            {t("credentialPool.menu.signInAgain")}
          </DropdownMenuItem>
        ) : null}
        {moveTarget(index, count, "up") !== null ? (
          <DropdownMenuItem onSelect={up}>{t("credentialPool.menu.moveUp")}</DropdownMenuItem>
        ) : null}
        {moveTarget(index, count, "down") !== null ? (
          <DropdownMenuItem onSelect={down}>{t("credentialPool.menu.moveDown")}</DropdownMenuItem>
        ) : null}
        {canRefresh(entry) ? (
          <DropdownMenuItem onSelect={refresh}>{t("credentialPool.menu.refresh")}</DropdownMenuItem>
        ) : null}
        {canReset(entry) ? (
          <DropdownMenuItem onSelect={reset}>{t("credentialPool.menu.reset")}</DropdownMenuItem>
        ) : null}
        <DropdownMenuItem destructive onSelect={remove}>
          {t("credentialPool.menu.remove")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** What the status chip cannot say: switched off, never checked, or copied from elsewhere. */
function ConnectionNotes({
  connection,
  actions,
}: {
  connection: PoolConnectionSummary;
  actions: PoolConnectionActions;
}) {
  const { t } = useTranslation();
  const { checked } = actions.describe(connection);
  return (
    <>
      {!connection.enabled ? (
        <Text style={styles.warning}>{t("credentialPool.connection.off")}</Text>
      ) : null}
      {connection.kind === "key" && !checked ? (
        <Text style={styles.muted}>{t("credentialPool.connection.unverified")}</Text>
      ) : null}
      {connection.copiedLogin ? (
        <Text style={styles.muted}>{t("credentialPool.connection.copiedLogin")}</Text>
      ) : null}
    </>
  );
}

/** The account cannot run until its agent program is installed; say so and offer the setup. */
function MissingAgentNote({
  connection,
  agent,
  actions,
}: {
  connection: PoolConnectionSummary;
  agent: MissingAgent;
  actions: PoolConnectionActions;
}) {
  const { t } = useTranslation();
  const setUp = useCallback(
    () => actions.setUpAgent?.(connection, agent),
    [actions, agent, connection],
  );
  return (
    <View style={styles.missing} testID={`credential-pool-missing-agent-${connection.id}`}>
      <View style={styles.chip}>
        <ThemedWarn size={14} />
        <Text style={styles.chipText}>
          {t("credentialPool.missingAgent.status", { agent: agent.name })}
        </Text>
      </View>
      <Text style={styles.muted}>
        {t("credentialPool.missingAgent.body", { agent: agent.name })}
      </Text>
      {actions.setUpAgent ? (
        <View style={styles.missingAction}>
          <Button size="sm" variant="secondary" onPress={setUp}>
            {t("credentialPool.missingAgent.setUp", { agent: agent.name })}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

/** A CLI's own account that is switched off may never have signed in, so it does not claim to. */
function kindKey(entry: PoolEntrySummary): string {
  if (entry.authType !== "oauth") return "credentialPool.kind.apiKey";
  if (entry.connection?.cliSignIn && !entry.connection.enabled)
    return "credentialPool.kind.account";
  return "credentialPool.kind.signedIn";
}

export const PoolRow = memo(function PoolRow(props: PoolRowProps) {
  const { entry, all } = props;
  const { t } = useTranslation();
  const note = sourceNote(entry);
  const duplicate = duplicateLabel(entry, all);
  const kind = t(kindKey(entry));
  const detail = note ? `${kind} · ${t(`credentialPool.source.${note}`)}` : kind;
  const missingAgent =
    props.connections && entry.connection
      ? props.connections.describe(entry.connection).missingAgent
      : undefined;
  // A switched-off account is not ready, whatever its last request said, and neither is one
  // whose agent program is missing.
  const hideChip =
    props.connections &&
    entry.status === "ok" &&
    (entry.connection?.enabled === false || missingAgent !== undefined);
  return (
    <View style={styles.row} testID={`credential-pool-row-${entry.id}`}>
      <View style={styles.text}>
        <Text style={settingsStyles.rowTitle} numberOfLines={2}>
          {entry.label}
        </Text>
        {entry.email && entry.email !== entry.label ? (
          <Text style={styles.muted} numberOfLines={1} testID={`credential-pool-email-${entry.id}`}>
            {entry.email}
          </Text>
        ) : null}
        <Text style={styles.muted}>{detail}</Text>
        {hideChip ? null : <StatusChip entry={entry} />}
        {missingAgent && props.connections && entry.connection ? (
          <MissingAgentNote
            connection={entry.connection}
            agent={missingAgent}
            actions={props.connections}
          />
        ) : null}
        {props.connections && entry.connection ? (
          <ConnectionNotes connection={entry.connection} actions={props.connections} />
        ) : null}
        {duplicate ? (
          <Text style={styles.warning} accessibilityRole="alert">
            {t("credentialPool.duplicate", { label: duplicate })}
          </Text>
        ) : null}
      </View>
      <RowMenu {...props} />
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
  },
  text: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  warning: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
  statusLine: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  chip: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  chipText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  missing: { gap: theme.spacing[1] },
  missingAction: { flexDirection: "row", paddingTop: theme.spacing[1] },
  menuTrigger: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
}));
