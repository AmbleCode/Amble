import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ConnectorRow } from "@getpaseo/protocol/connectors";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { StatusBadge } from "@/components/ui/status-badge";
import { confirmDialog } from "@/utils/confirm-dialog";
import { AppMarkTile } from "./icons";
import { ConnectionCardActions } from "./card-actions";
import {
  connectorAuthModes,
  connectorClientKept,
  connectorConnectRequest,
  connectorErrorText,
  connectorInitialMode,
  connectorMenuActions,
  connectorPrimaryAction,
  connectorSetupIsAdvanced,
  connectorSignInIsOneClick,
  connectorStage,
  connectorStatus,
  connectorText,
  parseCallbackPort,
  type ConnectorAuthMode,
  type ConnectorMenuAction,
} from "./model";
import {
  ConnectorDetails,
  ConnectorFooter,
  ConnectorPermissions,
  ConnectorSignInCard,
  ConnectorAdvanced,
  connectorHint,
} from "./sheet-sections";
import { ConnectorDeviceCode, ConnectorRepositoryAccess } from "./device-sign-in";
import { ConnectorSetup } from "./setup-steps";
import type { ConnectorFeedback } from "./use-agent-apps";
import type { ConnectorsManageInput } from "./use-connectors";

type Translate = ReturnType<typeof useTranslation>["t"];
const tx = (t: Translate, key: string, values?: Record<string, unknown>) =>
  connectorText(t, key, values);

/** While a sign-in is open in the host's browser the sheet re-reads the app this often. */
export const SIGN_IN_POLL_MS = 3000;

function ConnectorStatusNotices({
  feedback,
  hint,
  stage,
  formOpen,
  deviceSignIn,
}: {
  feedback: ConnectorFeedback | null;
  hint: string | null;
  stage: ReturnType<typeof connectorStage>;
  formOpen: boolean;
  deviceSignIn: ConnectorRow["account"]["deviceSignIn"];
}) {
  const { t } = useTranslation();
  return (
    <>
      {feedback && !feedback.ok && feedback.code ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {connectorErrorText(t, feedback.code)}
        </Text>
      ) : null}
      {hint ? <Text style={styles.muted}>{hint}</Text> : null}
      {stage === "waiting" && !formOpen && deviceSignIn?.prompt ? (
        <ConnectorDeviceCode prompt={deviceSignIn.prompt} />
      ) : null}
      {stage === "connected" && !formOpen && deviceSignIn?.installUrl ? (
        <ConnectorRepositoryAccess url={deviceSignIn.installUrl} />
      ) : null}
    </>
  );
}

/**
 * One app, one next step. The footer carries the single main action for the app's state
 * (Connect, Check sign-in, Sign in again, Test connection) and a menu for everything else.
 * Server and scope detail stays behind a toggle.
 */
export function ConnectorSheet({
  row,
  computerName,
  oauthOptions = false,
  active,
  pending,
  feedback,
  onClose,
  onManage,
  onRecheck,
  onOpenAccount,
  accountOneClick = false,
  onShowTools,
}: {
  row: ConnectorRow;
  computerName: string;
  /**
   * COMPAT(connectorOauthOptions): the host takes a fixed return port and reuses the client it
   * kept. Without it the sheet never offers or sends either.
   */
  oauthOptions?: boolean;
  active: boolean;
  pending: boolean;
  feedback: ConnectorFeedback | null;
  onClose(): void;
  onManage(input: Omit<ConnectorsManageInput, "connectorId">): void;
  /** Re-reads the app list without changing anything; used while a sign-in is open. */
  onRecheck?(): void;
  /** Present when this app also has an account connection on the same page. */
  onOpenAccount?(): void;
  /** That account connection signs in with one click, so it is the main action here. */
  accountOneClick?: boolean;
  /** Opens the app's tool list, from the card's "i" button. */
  onShowTools?(): void;
}) {
  const { t } = useTranslation();
  const { definition, account } = row;
  const stage = connectorStage(account);
  const status = connectorStatus(account);
  const modes = useMemo(() => connectorAuthModes(definition, account), [definition, account]);
  const [mode, setMode] = useState<ConnectorAuthMode>(() => connectorInitialMode(row));
  const [reconnecting, setReconnecting] = useState(false);
  const [key, setKey] = useState("");
  // The host reports the client ID it kept (never a secret), so the field starts filled.
  const [clientId, setClientId] = useState(() => (oauthOptions ? (account.clientId ?? "") : ""));
  const [clientSecret, setClientSecret] = useState("");
  const [portText, setPortText] = useState(() =>
    oauthOptions && account.callbackPort ? String(account.callbackPort) : "",
  );
  const kept = connectorClientKept(definition, account, oauthOptions);
  const [differentClient, setDifferentClient] = useState(false);
  const reusingKeptClient = kept && !differentClient;
  const chooseDifferentClient = useCallback(() => setDifferentClient(true), []);
  const port = useMemo(() => parseCallbackPort(portText), [portText]);
  const header = useMemo(() => ({ title: definition.name }), [definition.name]);
  const busy = pending || !active;
  const formOpen = stage === "setup" || stage === "reconnect" || reconnecting;
  const primary = connectorPrimaryAction(account, mode, reconnecting);
  const menuActions = useMemo(() => connectorMenuActions(account), [account]);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const toggleAdvanced = useCallback(() => setAdvancedOpen((open) => !open), []);
  const advanced = connectorSetupIsAdvanced(definition, stage, mode, reusingKeptClient);
  const folded = advanced && !advancedOpen;
  const signInWithAccount = folded && accountOneClick ? onOpenAccount : undefined;
  // A key connection keeps the plain sheet; so does anything that needs typing first.
  const signInCard =
    connectorSignInIsOneClick(definition) &&
    mode === "oauth2" &&
    (stage === "setup" || account.authKind === "oauth2" || !account.authKind);

  const request = useMemo(
    () =>
      connectorConnectRequest(definition, {
        mode,
        key,
        clientId,
        clientSecret,
        port,
        reusingKeptClient,
        oauthOptions,
      }),
    [clientId, clientSecret, definition, key, mode, oauthOptions, port, reusingKeptClient],
  );
  const ready = request !== null;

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
    if (request) manage(request);
  }, [manage, request]);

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
    if (signInWithAccount) signInWithAccount();
    else if (primary.kind === "check") onRecheck?.();
    else if (primary.kind === "test") manage({ action: "test" });
    else submit();
  }, [manage, onRecheck, primary.kind, signInWithAccount, submit]);

  const primaryDisabled =
    busy ||
    (primary.kind !== "check" && primary.kind !== "test" && !ready && !signInWithAccount) ||
    (primary.kind === "check" && !onRecheck);
  const primaryLabel =
    primary.kind === "none" ? "" : tx(t, primary.labelKey, { name: definition.name });
  // Folded with no one-click sign-in there is nothing a main button could do yet.
  const footerKind = signInCard || (folded && !signInWithAccount) ? "none" : primary.kind;
  const footer = useMemo(
    () =>
      footerKind === "none" && menuActions.length === 0 ? undefined : (
        <ConnectorFooter
          primaryKind={footerKind}
          primaryLabel={primaryLabel}
          primaryDisabled={primaryDisabled}
          loading={pending}
          onPrimary={runPrimary}
          menuActions={menuActions}
          mode={mode}
          title={definition.name}
          menuDisabled={busy}
          onMenuSelect={selectMenu}
        />
      ),
    [
      busy,
      definition.name,
      menuActions,
      mode,
      pending,
      footerKind,
      primaryDisabled,
      primaryLabel,
      runPrimary,
      selectMenu,
    ],
  );
  const disconnect = useCallback(() => void confirmAndManage("disconnect"), [confirmAndManage]);

  const hint = connectorHint(t, {
    stage,
    account,
    reconnecting,
    name: definition.name,
    computer: computerName,
  });

  const error =
    feedback && !feedback.ok && feedback.code ? connectorErrorText(t, feedback.code) : null;

  const corner = useMemo(
    () => (
      <ConnectionCardActions
        name={definition.name}
        guideUrl={definition.docsUrl || null}
        onShowTools={onShowTools}
        testIDPrefix={`connector-card-${definition.id}`}
      />
    ),
    [definition, onShowTools],
  );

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
        {signInCard ? (
          <ConnectorSignInCard
            definition={definition}
            stage={stage}
            primary={primary.kind}
            badge={{ label: tx(t, status.key), variant: status.tone }}
            message={stage === "setup" ? tx(t, "oauthOn", { computer: computerName }) : hint}
            error={error}
            primaryLabel={primaryLabel}
            primaryDisabled={primaryDisabled}
            loading={pending}
            onPrimary={runPrimary}
            onDisconnect={disconnect}
            disabled={busy}
            corner={corner}
          />
        ) : (
          <>
            <View style={styles.identity}>
              <AppMarkTile id={definition.id} name={definition.name} size="sheet" />
              <View style={styles.identityText}>
                <StatusBadge label={tx(t, status.key)} variant={status.tone} />
                <Text style={styles.body}>{definition.description}</Text>
              </View>
              {corner}
            </View>
            <ConnectorStatusNotices
              feedback={feedback}
              hint={hint}
              stage={stage}
              formOpen={formOpen}
              deviceSignIn={account.deviceSignIn}
            />
          </>
        )}
        {formOpen ? (
          <ConnectorAdvanced
            enabled={advanced}
            open={advancedOpen}
            onToggle={toggleAdvanced}
            unavailable={!signInWithAccount}
          >
            <ConnectorSetup
              definition={definition}
              mode={mode}
              modes={modes}
              onMode={setMode}
              computerName={computerName}
              busy={busy}
              clientId={clientId}
              keptClientId={reusingKeptClient ? account.clientId : undefined}
              onUseDifferentClient={chooseDifferentClient}
              oauthOptions={oauthOptions}
              portText={portText}
              portInvalid={port.kind === "invalid"}
              fixedPort={port.kind === "port" ? port.port : undefined}
              onPort={setPortText}
              onClientId={setClientId}
              onClientSecret={setClientSecret}
              onKey={setKey}
              onSubmit={submit}
              choiceOnly={signInCard}
            />
          </ConnectorAdvanced>
        ) : null}
        <ConnectorPermissions definition={definition} />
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
