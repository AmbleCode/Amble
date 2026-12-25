import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import type { ConnectorAccountSummary, ConnectorDefinition } from "@getpaseo/protocol/connectors";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Theme } from "@/styles/theme";
import { SignInCard, useContinueWithLabel, type SignInCardAction } from "./sign-in-card";
import { openExternalUrl } from "@/utils/open-external-url";
import {
  connectorHost,
  connectorPermissionKinds,
  connectorScopeLabel,
  connectorText,
  permissionTextKey,
  type ConnectorAuthMode,
  type ConnectorMenuAction,
  type ConnectorPrimaryKind,
  type ConnectorStage,
} from "./model";

type Translate = ReturnType<typeof useTranslation>["t"];
const tx = (t: Translate, key: string, values?: Record<string, unknown>) =>
  connectorText(t, key, values);

const ThemedMore = withUnistyles(MoreHorizontal);
const iconProps = (theme: Theme) => ({
  size: theme.iconSize.sm,
  color: theme.colors.foregroundMuted,
});

const ThemedDrawerDown = withUnistyles(ChevronDown);
const ThemedDrawerRight = withUnistyles(ChevronRight);

/**
 * Keeps the bring-your-own-client setup folded under Advanced. When not `enabled` it renders its
 * children as they are.
 */
export function ConnectorAdvanced({
  enabled,
  open,
  onToggle,
  unavailable,
  children,
}: {
  enabled: boolean;
  open: boolean;
  onToggle(): void;
  /** There is no one-click sign-in to offer above the drawer, so say so. */
  unavailable: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  if (!enabled) return children;
  const Chevron = open ? ThemedDrawerDown : ThemedDrawerRight;
  return (
    <View style={advancedStyles.root}>
      {unavailable && !open ? (
        <Text style={advancedStyles.note}>{tx(t, "oneClickUnavailable")}</Text>
      ) : null}
      <View style={advancedStyles.row}>
        <Button
          size="sm"
          variant="ghost"
          onPress={onToggle}
          accessibilityState={open ? EXPANDED : COLLAPSED}
          testID="connector-advanced"
        >
          {tx(t, "advanced")}
        </Button>
        <Chevron uniProps={iconProps} />
      </View>
      {open ? children : null}
    </View>
  );
}

const EXPANDED = { expanded: true };
const COLLAPSED = { expanded: false };

const advancedStyles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3] },
  row: { flexDirection: "row", alignItems: "center" },
  note: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
}));

/** The sentence under the status for the app's current stage; none while it needs setup. */
export function connectorHint(
  t: Translate,
  input: {
    stage: ConnectorStage;
    account: ConnectorAccountSummary;
    reconnecting: boolean;
    name: string;
    computer: string;
  },
): string | null {
  const { stage, account, reconnecting, name, computer } = input;
  if (stage === "waiting")
    return reconnecting || account.deviceSignIn?.prompt ? null : tx(t, "waitingHint", { computer });
  if (stage === "reconnect") {
    return tx(t, account.authKind === "oauth2" ? "reconnectOauth" : "reconnectKey", { name });
  }
  if (stage === "connected") {
    return account.verified ? tx(t, "connectedHint", { name, computer }) : tx(t, "testUnsupported");
  }
  return null;
}

/** The sheet footer: the one main action, then the menu. Either may be absent. */
export function ConnectorFooter({
  primaryKind,
  primaryLabel,
  primaryDisabled,
  loading,
  onPrimary,
  menuActions,
  mode,
  title,
  menuDisabled,
  onMenuSelect,
}: {
  primaryKind: ConnectorPrimaryKind;
  primaryLabel: string;
  primaryDisabled: boolean;
  loading: boolean;
  onPrimary(): void;
  menuActions: readonly ConnectorMenuAction[];
  mode: ConnectorAuthMode;
  title: string;
  menuDisabled: boolean;
  onMenuSelect(action: ConnectorMenuAction): void;
}) {
  return (
    <View style={styles.footer}>
      {primaryKind === "none" ? (
        <View style={styles.footerSpacer} />
      ) : (
        <View style={styles.footerPrimary}>
          <Button
            onPress={onPrimary}
            disabled={primaryDisabled}
            loading={loading}
            testID="connector-primary"
          >
            {primaryLabel}
          </Button>
        </View>
      )}
      <ConnectorMenu
        actions={menuActions}
        mode={mode}
        title={title}
        disabled={menuDisabled}
        onSelect={onMenuSelect}
      />
    </View>
  );
}

/** The one-click sign-in of an app's agent tools, in whichever state it is. */
export function ConnectorSignInCard({
  definition,
  stage,
  primary,
  badge,
  message,
  error,
  primaryLabel,
  primaryDisabled,
  loading,
  onPrimary,
  onDisconnect,
  disabled,
}: {
  definition: ConnectorDefinition;
  stage: ConnectorStage;
  primary: ConnectorPrimaryKind;
  badge: { label: string; variant: "success" | "warning" | "muted" | "error" };
  message: string | null;
  error: string | null;
  primaryLabel: string;
  primaryDisabled: boolean;
  loading: boolean;
  onPrimary(): void;
  onDisconnect(): void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const continueWith = useContinueWithLabel(definition.name);
  const signIn = primary === "connect-oauth" || primary === "sign-in-again";
  const main: SignInCardAction | null =
    primary === "none"
      ? null
      : {
          label: signIn ? continueWith : primaryLabel,
          onPress: onPrimary,
          disabled: primaryDisabled,
          loading,
          testID: "connector-primary",
        };
  const connected = stage === "connected" && !signIn;
  return (
    <SignInCard
      id={definition.id}
      name={definition.name}
      badge={badge}
      access={definition.description}
      message={message}
      error={error}
      primary={primary === "check" ? null : main}
      secondary={
        connected
          ? {
              label: tx(t, "disconnect"),
              onPress: onDisconnect,
              disabled,
              testID: "connector-disconnect",
            }
          : primary === "check"
            ? main
            : null
      }
      destructive={connected}
    />
  );
}

/** What agents can do through this app, safest first. Amble asks before each one. */
export function ConnectorPermissions({ definition }: { definition: ConnectorDefinition }) {
  const { t } = useTranslation();
  const kinds = useMemo(() => connectorPermissionKinds(definition), [definition]);
  return (
    <View style={styles.block} testID="connector-permissions">
      <Text accessibilityRole="header" style={styles.heading}>
        {tx(t, "permissionsHeading")}
      </Text>
      <View style={styles.list}>
        {kinds.map((kind) => (
          <Text key={kind} style={styles.body}>
            {`• ${tx(t, permissionTextKey(kind))}`}
          </Text>
        ))}
      </View>
      <Text style={styles.muted}>{tx(t, "permissionsAsk")}</Text>
    </View>
  );
}

/**
 * Developer detail behind one toggle: the server host, the access the vendor is asked for at
 * sign-in, the vendor guide and the account link. Closed until asked for.
 */
export function ConnectorDetails({
  definition,
  onOpenAccount,
}: {
  definition: ConnectorDefinition;
  onOpenAccount?: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const accessibilityState = useMemo(() => ({ expanded: open }), [open]);
  const openGuide = useCallback(() => void openExternalUrl(definition.docsUrl), [definition]);
  const scopes = useMemo(() => definition.scopes.map(connectorScopeLabel), [definition.scopes]);
  return (
    <View style={styles.block}>
      <View style={styles.linkRow}>
        <Button
          size="sm"
          variant="ghost"
          leftIcon={open ? ChevronDown : ChevronRight}
          accessibilityState={accessibilityState}
          onPress={toggle}
          testID="connector-details-toggle"
        >
          {tx(t, open ? "detailsHide" : "detailsShow")}
        </Button>
      </View>
      {open ? (
        <View style={styles.block} testID="connector-details">
          <Text style={styles.muted}>{tx(t, "endpoint", { host: connectorHost(definition) })}</Text>
          {scopes.length > 0 ? (
            <View style={styles.list}>
              <Text accessibilityRole="header" style={styles.subheading}>
                {tx(t, "scopesHeading")}
              </Text>
              {scopes.map((scope) => (
                <Text key={scope.raw} style={styles.body}>
                  {`• ${scope.key ? tx(t, scope.key) : tx(t, "scopeOther", { scope: scope.raw })}`}
                </Text>
              ))}
            </View>
          ) : null}
          <View style={styles.linkRow}>
            <Button size="sm" variant="ghost" onPress={openGuide}>
              {tx(t, "docs")}
            </Button>
            {onOpenAccount ? (
              <Button size="sm" variant="ghost" onPress={onOpenAccount}>
                {tx(t, "openAccount")}
              </Button>
            ) : null}
          </View>
        </View>
      ) : null}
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

function MenuRow({
  action,
  mode,
  disabled,
  onSelect,
}: {
  action: ConnectorMenuAction;
  mode: ConnectorAuthMode;
  disabled: boolean;
  onSelect(action: ConnectorMenuAction): void;
}) {
  const { t } = useTranslation();
  const select = useCallback(() => onSelect(action), [action, onSelect]);
  const labelKey =
    action === "reconnect" && mode === "key" ? "replaceKey" : MENU_LABEL_KEYS[action];
  return (
    <DropdownMenuItem
      disabled={disabled}
      destructive={action === "disconnect" || action === "remove"}
      onSelect={select}
      testID={`connector-menu-${action}`}
    >
      {tx(t, labelKey)}
    </DropdownMenuItem>
  );
}

/** Every secondary action in one menu. Nothing in it runs without a press. */
export function ConnectorMenu({
  actions,
  mode,
  title,
  disabled,
  onSelect,
}: {
  actions: readonly ConnectorMenuAction[];
  mode: ConnectorAuthMode;
  title: string;
  disabled: boolean;
  onSelect(action: ConnectorMenuAction): void;
}) {
  const { t } = useTranslation();
  if (actions.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        accessibilityRole="button"
        accessibilityLabel={tx(t, "moreActions")}
        disabled={disabled}
        style={styles.menuTrigger}
        testID="connector-menu"
      >
        <ThemedMore uniProps={iconProps} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" width={220} sheetTitle={title}>
        {actions.map((action) => (
          <MenuRow
            key={action}
            action={action}
            mode={mode}
            disabled={disabled}
            onSelect={onSelect}
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const styles = StyleSheet.create((theme) => ({
  block: { gap: theme.spacing[2] },
  list: { gap: theme.spacing[1] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  subheading: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  body: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
  footer: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  footerPrimary: { flex: 1 },
  footerSpacer: { flex: 1 },
  linkRow: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  menuTrigger: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
}));
