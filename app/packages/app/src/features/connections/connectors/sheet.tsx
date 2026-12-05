import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ConnectorRow } from "@getpaseo/protocol/connectors";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { confirmDialog } from "@/utils/confirm-dialog";
import { AppMarkTile } from "./icons";
import {
  connectorAuthModes,
  connectorErrorText,
  connectorMenuActions,
  connectorPrimaryAction,
  connectorStage,
  connectorStatus,
  connectorText,
  type ConnectorAuthMode,
  type ConnectorMenuAction,
} from "./model";
import { ConnectorDetails, ConnectorMenu, ConnectorPermissions } from "./sheet-sections";
import { ConnectorSetup } from "./setup-steps";
import type { ConnectorFeedback } from "./use-agent-apps";
import type { ConnectorsManageInput } from "./use-connectors";
import { ConnectorTools } from "./tools-section";

type Translate = ReturnType<typeof useTranslation>["t"];
const tx = (t: Translate, key: string, values?: Record<string, unknown>) =>
  connectorText(t, key, values);

/** While a sign-in is open in the host's browser the sheet re-reads the app this often. */
export const SIGN_IN_POLL_MS = 3000;

function initialMode(row: ConnectorRow): ConnectorAuthMode {
  const { account, definition } = row;
  const modes = connectorAuthModes(definition);
  if (account.authKind) {
    const own: ConnectorAuthMode = account.authKind === "oauth2" ? "oauth2" : "key";
    if (modes.includes(own)) return own;
  }
  return modes[0] ?? "oauth2";
}

/**
 * One app, one next step. The footer carries the single main action for the app's state
 * (Connect, Check sign-in, Sign in again, Test connection) and a menu for everything else.
 * Server and scope detail stays behind a toggle.
 */
export function ConnectorSheet({
  row,
  serverId,
  computerName,
  active,
  pending,
  feedback,
  onClose,
  onManage,
  onRecheck,
  onOpenAccount,
}: {
  row: ConnectorRow;
  /** The selected computer; its tool list is shown once the app is connected (ADR-0334). */
  serverId?: string;
  computerName: string;
  active: boolean;
  pending: boolean;
  feedback: ConnectorFeedback | null;
  onClose(): void;
  onManage(input: Omit<ConnectorsManageInput, "connectorId">): void;
  /** Re-reads the app list without changing anything; used while a sign-in is open. */
  onRecheck?(): void;
  /** Present when this app also has an account connection on the same page. */
  onOpenAccount?(): void;
}) {
  const { t } = useTranslation();
  const { definition, account } = row;
  const stage = connectorStage(account);
  const status = connectorStatus(account);
  const modes = useMemo(() => connectorAuthModes(definition), [definition]);
  const [mode, setMode] = useState<ConnectorAuthMode>(() => initialMode(row));
  const [reconnecting, setReconnecting] = useState(false);
  const [key, setKey] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const header = useMemo(() => ({ title: definition.name }), [definition.name]);
  const busy = pending || !active;
  const formOpen = stage === "setup" || stage === "reconnect" || reconnecting;
  const primary = connectorPrimaryAction(account, mode, reconnecting);
  const menuActions = useMemo(() => connectorMenuActions(account), [account]);

  const ready =
    mode === "oauth2"
      ? !definition.requiresOwnOAuthClient || clientId.trim().length > 0
      : key.trim().length > 0;

  const manage = useCallback(
    (input: Omit<ConnectorsManageInput, "connectorId">) => {
      if (active && !pending) onManage(input);
    },
    [active, pending, onManage],
  );

  // A saved result closes the form and forgets what was typed; a failed one keeps both.
  useEffect(() => {
    if (!feedback?.ok) return;
    setReconnecting(false);
    setKey("");
    setClientSecret("");
  }, [feedback]);

  // Sign-in finishes on the computer, outside this sheet, so watch for it while it is open.
  useEffect(() => {
    if (stage !== "waiting" || !active || !onRecheck) return undefined;
    const timer = setInterval(onRecheck, SIGN_IN_POLL_MS);
    return () => clearInterval(timer);
  }, [stage, active, onRecheck]);

  const submit = useCallback(() => {
    if (!ready) return;
    if (mode === "oauth2") {
      manage({
        action: "connect",
        ...(clientId.trim() ? { clientId: clientId.trim() } : {}),
        ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
      });
    } else {
      manage({ action: "connect", key: key.trim() });
    }
  }, [clientId, clientSecret, key, manage, mode, ready]);

  const confirmAndManage = useCallback(
    async (action: "disconnect" | "delete") => {
      const remove = action === "delete";
      const confirmed = await confirmDialog({
        title: tx(t, remove ? "removeConfirmTitle" : "disconnectConfirmTitle", {
          name: definition.name,
        }),
        message: remove
          ? tx(t, "removeConfirmBody")
          : tx(t, "disconnectConfirmBody", { name: definition.name }),
        confirmLabel: tx(t, remove ? "remove" : "disconnect"),
        destructive: true,
      });
      if (confirmed) onManage({ action });
    },
    [definition.name, onManage, t],
  );

  const selectMenu = useCallback(
    (action: ConnectorMenuAction) => {
      switch (action) {
        case "test":
        case "refresh":
          manage({ action });
          return;
        case "reconnect":
        case "start-over":
          setReconnecting(true);
          return;
        case "cancel-sign-in":
          manage({ action: "disconnect" });
          return;
        case "disconnect":
          void confirmAndManage("disconnect");
          return;
        case "remove":
          void confirmAndManage("delete");
          return;
      }
    },
    [confirmAndManage, manage],
  );

  const runPrimary = useCallback(() => {
    if (primary.kind === "check") onRecheck?.();
    else if (primary.kind === "test") manage({ action: "test" });
    else submit();
  }, [manage, onRecheck, primary.kind, submit]);

  const primaryDisabled =
    busy ||
    (primary.kind !== "check" && primary.kind !== "test" && !ready) ||
    (primary.kind === "check" && !onRecheck);
  const footer =
    primary.kind === "none" && menuActions.length === 0 ? undefined : (
      <View style={styles.footer}>
        {primary.kind === "none" ? (
          <View style={styles.footerSpacer} />
        ) : (
          <View style={styles.footerPrimary}>
            <Button
              onPress={runPrimary}
              disabled={primaryDisabled}
              loading={pending}
              testID="connector-primary"
            >
              {tx(t, primary.labelKey, { name: definition.name })}
            </Button>
          </View>
        )}
        <ConnectorMenu
          actions={menuActions}
          mode={mode}
          title={definition.name}
          disabled={busy}
          onSelect={selectMenu}
        />
      </View>
    );

  const hint = ((): string | null => {
    if (stage === "waiting" && !reconnecting)
      return tx(t, "waitingHint", { computer: computerName });
    if (stage === "reconnect")
      return tx(t, account.authKind === "oauth2" ? "reconnectOauth" : "reconnectKey", {
        name: definition.name,
      });
    if (stage === "connected")
      return account.verified
        ? tx(t, "connectedHint", {
            name: definition.name,
            computer: computerName,
          })
        : tx(t, "testUnsupported");
    return null;
  })();

  return (
    <AdaptiveModalSheet
      header={header}
      visible
      onClose={onClose}
      footer={footer}
      desktopMaxWidth={560}
      testID={`connector-sheet-${definition.id}`}
    >
      <View style={styles.sheet} accessibilityLiveRegion="polite">
        <View style={styles.identity}>
          <AppMarkTile id={definition.id} name={definition.name} size="sheet" />
          <View style={styles.identityText}>
            <StatusBadge label={tx(t, status.key)} variant={status.tone} />
            <Text style={styles.body}>{definition.description}</Text>
          </View>
        </View>
        {feedback && !feedback.ok && feedback.code ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {connectorErrorText(t, feedback.code)}
          </Text>
        ) : null}
        {hint ? <Text style={styles.muted}>{hint}</Text> : null}
        {formOpen ? (
          <ConnectorSetup
            definition={definition}
            mode={mode}
            modes={modes}
            onMode={setMode}
            computerName={computerName}
            busy={busy}
            clientId={clientId}
            onClientId={setClientId}
            onClientSecret={setClientSecret}
            onKey={setKey}
            onSubmit={submit}
          />
        ) : null}
        <ConnectorPermissions definition={definition} />
        {serverId && stage === "connected" ? (
          <ConnectorTools serverId={serverId} row={row} computerName={computerName} />
        ) : null}
        <ConnectorDetails definition={definition} onOpenAccount={onOpenAccount} />
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  sheet: { gap: theme.spacing[4] },
  identity: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
  },
  identityText: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[2],
    alignItems: "flex-start",
  },
  footer: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  footerPrimary: { flex: 1 },
  footerSpacer: { flex: 1 },
  body: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: 20,
  },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
}));
