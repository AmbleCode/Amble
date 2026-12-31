// Hermes-inspired connection detail cards built with Amble's own components and theme tokens.
// Layout reference: NousResearch/hermes-agent `apps/desktop/src/app/capabilities/connectors/redesign/`
// (MIT License, Copyright (c) 2025 Nous Research), commit bee1abee6ca7f595dfdffc8789cf8ef8aef62fbf.
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import Info from "lucide-react-native/icons/info";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import Plus from "lucide-react-native/icons/plus";
import type {
  ConnectorAccountItem,
  ConnectorDefinition,
  ConnectorRow,
} from "@getpaseo/protocol/connectors";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import type { Theme } from "@/styles/theme";
import { AppMarkTile } from "./icons";
import {
  connectorMenuActions,
  connectorStatus,
  connectorText,
  type ConnectorAuthMode,
  type ConnectorMenuAction,
} from "./model";
import type { ToolPermissionCategory, ToolPermissionGroupSummary } from "./tool-permissions";
import type { ConnectorAgentAvailabilityState } from "./use-connector-availability";

type Translate = ReturnType<typeof useTranslation>["t"];
const tx = (t: Translate, key: string, values?: Record<string, unknown>) =>
  connectorText(t, key, values);

const ThemedMore = withUnistyles(MoreHorizontal);
const ThemedPlus = withUnistyles(Plus);
const ThemedInfo = withUnistyles(Info);

const mutedIconProps = (theme: Theme) => ({
  size: theme.iconSize.sm,
  color: theme.colors.foregroundMuted,
});
const accentIconProps = (theme: Theme) => ({
  size: theme.iconSize.xs,
  color: theme.colors.accent,
});
const infoIconProps = (theme: Theme) => ({
  size: theme.iconSize.xs,
  color: theme.colors.foregroundMuted,
});

function formatConnectedDate(timestamp: number | undefined): string | null {
  if (!timestamp || !Number.isFinite(timestamp)) return null;
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(new Date(timestamp));
  } catch {
    return null;
  }
}

/** Hero identity row matching Hermes's connection sheet header: tile, name, badge, description. */
export function ConnectorHero({
  definition,
  badge,
}: {
  definition: ConnectorDefinition;
  badge: { label: string; variant: "success" | "warning" | "muted" | "error" };
}) {
  return (
    <View style={styles.hero}>
      <AppMarkTile id={definition.id} name={definition.name} size="sheet" />
      <View style={styles.heroText}>
        <View style={styles.heroTitleRow}>
          <Text style={styles.heroName} numberOfLines={1}>
            {definition.name}
          </Text>
          <StatusBadge label={badge.label} variant={badge.variant} />
        </View>
        <Text style={styles.heroDescription} numberOfLines={2}>
          {definition.description}
        </Text>
      </View>
    </View>
  );
}

/**
 * Host-enforced "Available to this agent" switch. Hidden when no agent is in scope or the host
 * does not support `connectorAgentAvailability`. When not enforceable, shows an honest note with
 * no inert toggle.
 */
export function ConnectorAvailabilityCard({
  state,
  needsReload,
}: {
  state: ConnectorAgentAvailabilityState;
  /** True when turning off on an already-running session (calls blocked now; reload hides list). */
  needsReload?: boolean;
}) {
  const { t } = useTranslation();
  if (!state.supported) return null;

  const unavailableText =
    state.reason === "withheld"
      ? tx(t, "availabilityWithheld")
      : state.reason === "unsupported_provider"
        ? tx(t, "availabilityUnsupported")
        : tx(t, "availabilityUnknownAgent");

  return (
    <View style={styles.card} testID="connector-availability-card">
      <View style={styles.availabilityRow}>
        <View style={styles.rowText}>
          <Text style={styles.cardTitle}>{tx(t, "availabilityTitle")}</Text>
          <Text style={styles.cardHint}>
            {state.loading
              ? tx(t, "availabilityLoading")
              : state.fileState === "unreadable"
                ? tx(t, "availabilityUnreadable")
                : !state.enforceable
                  ? unavailableText
                  : tx(t, "availabilityHint")}
          </Text>
          {state.enforceable && !state.enabled && needsReload ? (
            <Text style={styles.cardHint}>{tx(t, "availabilityReloadNote")}</Text>
          ) : null}
          {state.error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {tx(t, "availabilityError", { code: state.error })}
            </Text>
          ) : null}
        </View>
        {state.enforceable && state.fileState !== "unreadable" ? (
          <Switch
            value={state.loading ? null : state.enabled}
            onValueChange={state.setEnabled}
            disabled={state.loading || state.pending}
            accessibilityLabel={tx(t, "availabilityTitle")}
            testID="connector-availability-switch"
          />
        ) : null}
      </View>
    </View>
  );
}

const MENU_LABEL_KEYS: Record<ConnectorMenuAction, string> = {
  test: "testConnection",
  refresh: "refreshSignIn",
  reconnect: "signInAgain",
  "start-over": "startOver",
  "cancel-sign-in": "cancelSignIn",
  disconnect: "disconnect",
  remove: "remove",
};

function AccountOverflowItem({
  action,
  mode,
  disabled,
  accountId,
  onSelect,
}: {
  action: ConnectorMenuAction;
  mode: ConnectorAuthMode;
  disabled: boolean;
  accountId: string;
  onSelect(accountId: string, action: ConnectorMenuAction): void;
}) {
  const { t } = useTranslation();
  const handleSelect = useCallback(
    () => onSelect(accountId, action),
    [accountId, action, onSelect],
  );
  const labelKey =
    action === "reconnect" && mode === "key" ? "replaceKey" : MENU_LABEL_KEYS[action];
  return (
    <DropdownMenuItem
      disabled={disabled}
      destructive={action === "disconnect" || action === "remove"}
      onSelect={handleSelect}
      testID={`connector-account-${accountId}-menu-${action}`}
    >
      {tx(t, labelKey)}
    </DropdownMenuItem>
  );
}

function AccountRowItem({
  item,
  index,
  connectorName,
  mode,
  disabled,
  onAction,
}: {
  item: ConnectorAccountItem;
  index: number;
  connectorName: string;
  mode: ConnectorAuthMode;
  disabled: boolean;
  onAction(accountId: string, action: ConnectorMenuAction): void;
}) {
  const { t } = useTranslation();
  const status = connectorStatus({
    connectorId: "",
    state: item.state,
    verified: item.verified,
    keySaved: item.keySaved,
    managedServer: item.managedServer,
    authKind: item.authKind,
  });
  const actions = useMemo(
    () =>
      connectorMenuActions({
        connectorId: "",
        state: item.state,
        verified: item.verified,
        keySaved: item.keySaved,
        managedServer: item.managedServer,
        authKind: item.authKind,
      }),
    [item],
  );
  const dateText = formatConnectedDate(item.connectedAt);
  const title =
    item.label ?? (index === 0 ? connectorName : tx(t, "accountNumber", { number: index + 1 }));
  const subtitle = dateText ? tx(t, "connectedOn", { date: dateText }) : tx(t, status.key);

  return (
    <View style={styles.accountRow} testID={`connector-account-row-${item.accountId}`}>
      <View style={styles.rowText}>
        <View style={styles.accountTitleRow}>
          <Text style={styles.itemTitle} numberOfLines={1}>
            {title}
          </Text>
          {item.state !== "connected" || !item.verified ? (
            <StatusBadge label={tx(t, status.key)} variant={status.tone} />
          ) : null}
        </View>
        <Text style={styles.cardHint} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {actions.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            accessibilityRole="button"
            accessibilityLabel={tx(t, "moreActions")}
            disabled={disabled}
            style={styles.accountMenuTrigger}
            testID={`connector-account-${item.accountId}-menu`}
          >
            <ThemedMore uniProps={mutedIconProps} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" width={220} sheetTitle={title}>
            {actions.map((action) => (
              <AccountOverflowItem
                key={action}
                action={action}
                mode={mode}
                disabled={disabled}
                accountId={item.accountId}
                onSelect={onAction}
              />
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </View>
  );
}

/** Fallback list when connected to an older host that omits `account.accounts`. */
export function accountItemsForRow(row: ConnectorRow): ConnectorAccountItem[] {
  const { account } = row;
  if (account.accounts && account.accounts.length > 0) return account.accounts;
  if (account.state === "not-connected" && !account.keySaved && !account.managedServer) return [];
  return [
    {
      accountId: "default",
      isDefault: true,
      state: account.state,
      authKind: account.authKind,
      connectedAt: account.connectedAt,
      lastTestedAt: account.lastTestedAt,
      verified: account.verified,
      keySaved: account.keySaved,
      managedServer: account.managedServer,
      serverName: `amble-connector-${row.definition.id}`,
      clientId: account.clientId,
      clientReusable: account.clientReusable,
      callbackPort: account.callbackPort,
      deviceSignIn: account.deviceSignIn,
    },
  ];
}

/** Hermes-style "Account" card listing every saved account and "+ Add another account". */
export function ConnectorAccountsCard({
  row,
  mode,
  disabled,
  multiAccount,
  onAction,
  onAddAccount,
}: {
  row: ConnectorRow;
  mode: ConnectorAuthMode;
  disabled: boolean;
  multiAccount: boolean;
  onAction(accountId: string, action: ConnectorMenuAction): void;
  onAddAccount?(): void;
}) {
  const { t } = useTranslation();
  const items = useMemo(() => accountItemsForRow(row), [row]);
  if (items.length === 0) return null;

  return (
    <View style={styles.card} testID="connector-accounts-card">
      <Text style={styles.cardTitle} accessibilityRole="header">
        {items.length > 1 ? tx(t, "accountsHeading") : tx(t, "accountHeading")}
      </Text>
      <View style={styles.dividedList}>
        {items.map((item, index) => (
          <View key={item.accountId} style={index > 0 ? styles.dividerTop : undefined}>
            <AccountRowItem
              item={item}
              index={index}
              connectorName={row.definition.name}
              mode={mode}
              disabled={disabled}
              onAction={onAction}
            />
          </View>
        ))}
      </View>
      {multiAccount && onAddAccount ? (
        <View style={styles.addAccountRow}>
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            onPress={onAddAccount}
            style={styles.addAccountButton}
            testID="connector-add-account"
          >
            <ThemedPlus uniProps={accentIconProps} />
            <Text style={styles.addAccountLabel}>{tx(t, "addAnotherAccount")}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const CATEGORY_META: Record<
  ToolPermissionCategory,
  { titleKey: string; hintKey: string; destructive?: boolean }
> = {
  read: { titleKey: "permGroupRead", hintKey: "permGroupReadHint" },
  write: { titleKey: "permGroupWrite", hintKey: "permGroupWriteHint" },
  destructive: {
    titleKey: "permGroupDestructive",
    hintKey: "permGroupDestructiveHint",
    destructive: true,
  },
};

function PermissionCategoryRow({
  group,
  writable,
  disabled,
  onToggle,
}: {
  group: ToolPermissionGroupSummary;
  writable: boolean;
  disabled: boolean;
  onToggle(category: ToolPermissionCategory, nextEnabled: boolean): void;
}) {
  const { t } = useTranslation();
  const meta = CATEGORY_META[group.category];
  const handleToggle = useCallback(
    (next: boolean) => onToggle(group.category, next),
    [group.category, onToggle],
  );
  const countText = tx(t, group.totalCount === 1 ? "toolCountOne" : "toolCountMany", {
    count: group.totalCount,
  });
  const detailText = group.mixed
    ? tx(t, "permGroupMixed", {
        enabled: group.enabledCount,
        total: group.totalCount,
        hint: tx(t, meta.hintKey),
      })
    : `${countText} · ${tx(t, meta.hintKey)}`;

  return (
    <View style={styles.permissionRow} testID={`connector-perm-group-${group.category}`}>
      <View style={styles.rowText}>
        <Text style={meta.destructive ? styles.destructiveTitle : styles.itemTitle}>
          {tx(t, meta.titleKey)}
        </Text>
        <Text style={styles.cardHint}>{detailText}</Text>
      </View>
      {writable ? (
        <Switch
          value={group.anyEnabled}
          onValueChange={handleToggle}
          disabled={disabled || group.totalCount === 0}
          accessibilityLabel={tx(t, meta.titleKey)}
          testID={`connector-perm-switch-${group.category}`}
        />
      ) : null}
    </View>
  );
}

/**
 * Hermes-style "Tool permissions" card with Read / Write / Destructive switches backed by host
 * `tool-approval-rules.json` deny entries on the exact underlying MCP tool names.
 * Never shows inert controls: switches appear only when real tools are listed and the host
 * supports writable `toolApprovalRules`.
 */
export function ConnectorToolPermissionsCard({
  groups,
  totalTools,
  toolsLoading,
  rulesSupported,
  rulesUnreadable,
  rulesPending,
  rulesError,
  onToggleCategory,
  onReviewAll,
}: {
  groups: readonly ToolPermissionGroupSummary[];
  totalTools: number;
  toolsLoading: boolean;
  rulesSupported: boolean;
  rulesUnreadable: boolean;
  rulesPending: boolean;
  rulesError: string | null;
  onToggleCategory(category: ToolPermissionCategory, nextEnabled: boolean): void;
  onReviewAll?(): void;
}) {
  const { t } = useTranslation();
  const [infoOpen, setInfoOpen] = useState(false);
  const toggleInfo = useCallback(() => setInfoOpen((open) => !open), []);
  const writable = rulesSupported && !rulesUnreadable;
  const visibleGroups = groups.filter((group) => group.totalCount > 0);

  return (
    <View style={styles.card} testID="connector-tool-permissions-card">
      <View style={styles.permissionsHeader}>
        <View style={styles.permissionsTitleRow}>
          <Text style={styles.cardTitle} accessibilityRole="header">
            {tx(t, "toolPermissionsHeading")}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx(t, "toolPermissionsInfo")}
            onPress={toggleInfo}
            style={styles.infoButton}
            testID="connector-tool-permissions-info"
          >
            <ThemedInfo uniProps={infoIconProps} />
          </Pressable>
        </View>
        {onReviewAll && totalTools > 0 ? (
          <Button
            size="sm"
            variant="ghost"
            onPress={onReviewAll}
            testID="connector-review-all-tools"
          >
            {tx(t, "reviewAllTools", { count: totalTools })}
          </Button>
        ) : null}
      </View>

      {infoOpen ? <Text style={styles.cardHint}>{tx(t, "toolPermissionsExplain")}</Text> : null}
      {rulesUnreadable ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {tx(t, "toolPermissionsUnreadable")}
        </Text>
      ) : null}
      {rulesError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {tx(t, "toolPermissionsError")}
        </Text>
      ) : null}

      {toolsLoading ? (
        <Text style={styles.cardHint}>{tx(t, "toolsLoadingShort")}</Text>
      ) : visibleGroups.length > 0 ? (
        <View style={styles.dividedList}>
          {visibleGroups.map((group, index) => (
            <View key={group.category} style={index > 0 ? styles.dividerTop : undefined}>
              <PermissionCategoryRow
                group={group}
                writable={writable}
                disabled={rulesPending}
                onToggle={onToggleCategory}
              />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  hero: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  heroText: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[1],
  },
  heroTitleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  heroName: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
  },
  heroDescription: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
  card: {
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    padding: theme.spacing[4],
    gap: theme.spacing[3],
  },
  cardTitle: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  cardHint: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
  itemTitle: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  destructiveTitle: {
    color: theme.colors.statusDanger,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  availabilityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  rowText: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[1],
  },
  dividedList: {
    gap: 0,
  },
  dividerTop: {
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  accountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
  },
  accountTitleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  accountMenuTrigger: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
  },
  addAccountRow: {
    paddingTop: theme.spacing[1],
    alignItems: "flex-start",
  },
  addAccountButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    minHeight: 36,
    paddingVertical: theme.spacing[1],
  },
  addAccountLabel: {
    color: theme.colors.accent,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  permissionsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  permissionsTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  infoButton: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  permissionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
  },
  error: {
    color: theme.colors.statusDanger,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
}));
