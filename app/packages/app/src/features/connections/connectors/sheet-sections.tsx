import { useCallback, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronRight, MoreHorizontal } from "lucide-react-native";
import type { ConnectorDefinition } from "@getpaseo/protocol/connectors";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Theme } from "@/styles/theme";
import { openExternalUrl } from "@/utils/open-external-url";
import {
  connectorHost,
  connectorPermissionKinds,
  connectorScopeLabel,
  connectorText,
  permissionTextKey,
  type ConnectorAuthMode,
  type ConnectorMenuAction,
} from "./model";

type Translate = ReturnType<typeof useTranslation>["t"];
const tx = (t: Translate, key: string, values?: Record<string, unknown>) =>
  connectorText(t, key, values);

const ThemedMore = withUnistyles(MoreHorizontal);
const ThemedDown = withUnistyles(ChevronDown);
const ThemedRight = withUnistyles(ChevronRight);
const iconProps = (theme: Theme) => ({
  size: theme.iconSize.sm,
  color: theme.colors.foregroundMuted,
});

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
  const Chevron = open ? ThemedDown : ThemedRight;
  return (
    <View style={styles.block}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={accessibilityState}
        accessibilityLabel={tx(t, open ? "detailsHide" : "detailsShow")}
        onPress={toggle}
        style={styles.detailsToggle}
        testID="connector-details-toggle"
      >
        <Chevron uniProps={iconProps} />
        <Text style={styles.muted}>{tx(t, open ? "detailsHide" : "detailsShow")}</Text>
      </Pressable>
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
  detailsToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    minHeight: 44,
  },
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
