import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ConnectorRow } from "@getpaseo/protocol/connectors";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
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
import {
  accountItemsForRow,
  ConnectorAccountsCard,
  ConnectorAvailabilityCard,
  ConnectorHero,
  ConnectorToolPermissionsCard,
} from "./sheet-parts";
import { AppToolNames } from "./tool-preview";
import { ConnectorDeviceCode, ConnectorRepositoryAccess } from "./device-sign-in";
import { ConnectorSetup } from "./setup-steps";
import {
  connectorServerNames,
  deniedToolsForConnector,
  groupToolsByPermission,
  type ToolPermissionCategory,
} from "./tool-permissions";
import { useConnectorAvailability } from "./use-connector-availability";
import { useConnectorToolPermissions } from "./use-connector-tool-permissions";
import { useConnectorTools } from "./use-connector-tools";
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

function useConnectorSheetPermissions({
  row,
  serverId,
  enabled,
}: {
  row: ConnectorRow;
  serverId: string;
  enabled: boolean;
}) {
  const serverNames = useMemo(() => connectorServerNames(row), [row]);
  const toolsState = useConnectorTools({
    serverId,
    connectorId: row.definition.id,
    epoch: String(row.account.connectedAt ?? ""),
    enabled,
  });
  const toolPerms = useConnectorToolPermissions({ serverId, serverNames, enabled });
  const loadedTools = toolsState.state.kind === "ready" ? toolsState.state.tools : null;
  const deniedTools = useMemo(
    () =>
      loadedTools
        ? deniedToolsForConnector(toolPerms.rules, serverNames, loadedTools)
        : new Set<string>(),
    [loadedTools, serverNames, toolPerms.rules],
  );
  const groups = useMemo(
    () => (loadedTools ? groupToolsByPermission(loadedTools, deniedTools) : []),
    [deniedTools, loadedTools],
  );
  const toggleCategory = useCallback(
    (category: ToolPermissionCategory, nextEnabled: boolean) => {
      const group = groups.find((entry) => entry.category === category);
      if (!group || group.tools.length === 0) return;
      toolPerms.setToolsEnabled(
        group.tools.map((tool) => tool.name),
        nextEnabled,
      );
    },
    [groups, toolPerms],
  );
  return {
    toolsLoading: toolsState.state.kind === "loading",
    tools: loadedTools,
    totalTools: loadedTools?.length ?? 0,
    groups,
    rulesSupported: toolPerms.supported,
    rulesUnreadable: toolPerms.fileState === "unreadable",
    rulesPending: toolPerms.pending,
    rulesError: toolPerms.error,
    toggleCategory,
  };
}

function ConnectorConnectedSection({
  row,
  badge,
  feedback,
  stage,
  formOpen,
  mode,
  busy,
  multiAccount,
  availability,
  perms,
  onAccountAction,
  onAddAccount,
  onShowTools,
}: {
  row: ConnectorRow;
  badge: { label: string; variant: "success" | "warning" | "muted" | "error" };
  feedback: ConnectorFeedback | null;
  stage: ReturnType<typeof connectorStage>;
  formOpen: boolean;
  mode: ConnectorAuthMode;
  busy: boolean;
  multiAccount: boolean;
  availability: ReturnType<typeof useConnectorAvailability>;
  perms: ReturnType<typeof useConnectorSheetPermissions>;
  onAccountAction(accountId: string, action: ConnectorMenuAction): void;
  onAddAccount(): void;
  onShowTools?(): void;
}) {
  return (
    <>
      <ConnectorHero definition={row.definition} badge={badge} />
      <ConnectorStatusNotices
        feedback={feedback}
        hint={null}
        stage={stage}
        formOpen={formOpen}
        deviceSignIn={row.account.deviceSignIn}
      />
      <ConnectorAvailabilityCard state={availability} needsReload={stage === "connected"} />
      <ConnectorAccountsCard
        row={row}
        mode={mode}
        disabled={busy}
        multiAccount={multiAccount}
        onAction={onAccountAction}
        onAddAccount={onAddAccount}
      />
      {!formOpen ? (
        perms.totalTools > 0 || perms.toolsLoading ? (
          <ConnectorToolPermissionsCard
            groups={perms.groups}
            totalTools={perms.totalTools}
            toolsLoading={perms.toolsLoading}
            rulesSupported={perms.rulesSupported}
            rulesUnreadable={perms.rulesUnreadable}
            rulesPending={perms.rulesPending}
            rulesError={perms.rulesError}
            onToggleCategory={perms.toggleCategory}
            onReviewAll={onShowTools}
          />
        ) : (
          <ConnectorPermissions definition={row.definition} />
        )
      ) : null}
    </>
  );
}

function ConnectorAddAccountFields({
  accountLabel,
  onLabel,
  onCancel,
}: {
  accountLabel: string;
  onLabel(value: string): void;
  onCancel(): void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <View style={styles.addAccountHeader}>
        <Text style={styles.addAccountTitle}>{tx(t, "addAnotherAccount")}</Text>
        <Button size="sm" variant="ghost" onPress={onCancel}>
          {tx(t, "cancelAddAccount")}
        </Button>
      </View>
      <Field label={tx(t, "accountLabelPrompt")}>
        <FormTextInput
          initialValue={accountLabel}
          onChangeText={onLabel}
          placeholder={tx(t, "accountLabelPlaceholder")}
          maxLength={80}
          testID="connector-account-label-input"
        />
      </Field>
    </>
  );
}

function useConnectorRequest(input: {
  definition: ConnectorRow["definition"];
  mode: ConnectorAuthMode;
  key: string;
  clientId: string;
  clientSecret: string;
  port: ReturnType<typeof parseCallbackPort>;
  reusingKeptClient: boolean;
  oauthOptions: boolean;
  accountLabel: string;
  addingAccount: boolean;
  targetAccountId: string | undefined;
}) {
  return useMemo(() => {
    const base = connectorConnectRequest(input.definition, input);
    if (!base) return null;
    const trimmedLabel = input.accountLabel.trim();
    const target = input.addingAccount
      ? { addAccount: true }
      : input.targetAccountId
        ? { accountId: input.targetAccountId }
        : {};
    return { ...base, ...target, ...(trimmedLabel ? { accountLabel: trimmedLabel } : {}) };
  }, [input]);
}

function ConnectorSheetIdentityBody({
  row,
  status,
  feedback,
  hint,
  stage,
  formOpen,
  corner,
  savedAccountCount,
  mode,
  busy,
  multiAccount,
  onAccountAction,
  onAddAccount,
}: {
  row: ConnectorRow;
  status: ReturnType<typeof connectorStatus>;
  feedback: ConnectorFeedback | null;
  hint: string | null;
  stage: ReturnType<typeof connectorStage>;
  formOpen: boolean;
  corner: React.ReactNode;
  savedAccountCount: number;
  mode: ConnectorAuthMode;
  busy: boolean;
  multiAccount: boolean;
  onAccountAction(accountId: string, action: ConnectorMenuAction): void;
  onAddAccount(): void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <View style={styles.identity}>
        <AppMarkTile id={row.definition.id} name={row.definition.name} size="sheet" />
        <View style={styles.identityText}>
          <StatusBadge label={tx(t, status.key)} variant={status.tone} />
          <Text style={styles.body}>{row.definition.description}</Text>
        </View>
        {corner}
      </View>
      <ConnectorStatusNotices
        feedback={feedback}
        hint={hint}
        stage={stage}
        formOpen={formOpen}
        deviceSignIn={row.account.deviceSignIn}
      />
      {savedAccountCount > 1 ? (
        <ConnectorAccountsCard
          row={row}
          mode={mode}
          disabled={busy}
          multiAccount={multiAccount}
          onAction={onAccountAction}
          onAddAccount={onAddAccount}
        />
      ) : null}
    </>
  );
}

function usesSignInCard(
  definition: ConnectorRow["definition"],
  account: ConnectorRow["account"],
  stage: ReturnType<typeof connectorStage>,
  mode: ConnectorAuthMode,
  blocked: boolean,
): boolean {
  if (blocked || mode !== "oauth2" || !connectorSignInIsOneClick(definition)) return false;
  return stage === "setup" || account.authKind === "oauth2" || !account.authKind;
}

function computeSheetView(input: {
  row: ConnectorRow;
  serverId: string | undefined;
  mode: ConnectorAuthMode;
  reconnecting: boolean;
  addingAccount: boolean;
  differentClient: boolean;
  advancedOpen: boolean;
  oauthOptions: boolean;
  accountOneClick: boolean;
  onOpenAccount: (() => void) | undefined;
  active: boolean;
  pending: boolean;
}) {
  const { definition, account } = input.row;
  const stage = connectorStage(account);
  const status = connectorStatus(account);
  const editing = input.reconnecting || input.addingAccount;
  const kept = connectorClientKept(definition, account, input.oauthOptions);
  const reusingKeptClient = kept && !input.differentClient && !input.addingAccount;
  const formOpen = stage === "setup" || stage === "reconnect" || editing;
  const primary = connectorPrimaryAction(account, input.mode, editing);
  const advanced = connectorSetupIsAdvanced(
    definition,
    input.addingAccount ? "setup" : stage,
    input.mode,
    reusingKeptClient,
  );
  const folded = advanced && !input.advancedOpen;
  const signInWithAccount =
    folded && input.accountOneClick && !input.addingAccount ? input.onOpenAccount : undefined;
  const hasConnectedLayout = stage === "connected" && Boolean(input.serverId);
  const signInCard = usesSignInCard(
    definition,
    account,
    stage,
    input.mode,
    hasConnectedLayout || input.addingAccount,
  );
  const busy = input.pending || !input.active;
  const footerKind = signInCard || (folded && !signInWithAccount) ? "none" : primary.kind;
  return {
    stage,
    status,
    reusingKeptClient,
    formOpen,
    primary,
    advanced,
    signInWithAccount,
    hasConnectedLayout,
    signInCard,
    busy,
    footerKind,
  };
}

function isPrimaryDisabled(input: {
  busy: boolean;
  kind: ReturnType<typeof connectorPrimaryAction>["kind"];
  ready: boolean;
  signInWithAccount: (() => void) | undefined;
  onRecheck: (() => void) | undefined;
}): boolean {
  if (input.busy) return true;
  if (input.kind === "check") return !input.onRecheck;
  if (input.kind === "test") return false;
  return !input.ready && !input.signInWithAccount;
}

/**
 * One app, one next step. When connected, renders Hermes-inspired cards for per-agent
 * availability, saved accounts and grouped tool permissions (all host-enforced).
 */
export function ConnectorSheet({
  row,
  serverId,
  agentId,
  computerName,
  oauthOptions = false,
  multiAccount = false,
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
  serverId?: string;
  agentId?: string;
  computerName: string;
  oauthOptions?: boolean;
  multiAccount?: boolean;
  active: boolean;
  pending: boolean;
  feedback: ConnectorFeedback | null;
  onClose(): void;
  onManage(input: Omit<ConnectorsManageInput, "connectorId">): void;
  onRecheck?(): void;
  onOpenAccount?(): void;
  accountOneClick?: boolean;
  onShowTools?(): void;
}) {
  const { t } = useTranslation();
  const { definition, account } = row;
  const modes = useMemo(() => connectorAuthModes(definition, account), [definition, account]);
  const [mode, setMode] = useState<ConnectorAuthMode>(() => connectorInitialMode(row));
  const [reconnecting, setReconnecting] = useState(false);
  const [addingAccount, setAddingAccount] = useState(false);
  const [targetAccountId, setTargetAccountId] = useState<string | undefined>(undefined);
  const [accountLabel, setAccountLabel] = useState("");
  const [key, setKey] = useState("");
  const [clientId, setClientId] = useState(() => (oauthOptions ? (account.clientId ?? "") : ""));
  const [clientSecret, setClientSecret] = useState("");
  const [portText, setPortText] = useState(() =>
    oauthOptions && account.callbackPort ? String(account.callbackPort) : "",
  );
  const [differentClient, setDifferentClient] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const chooseDifferentClient = useCallback(() => setDifferentClient(true), []);
  const toggleAdvanced = useCallback(() => setAdvancedOpen((open) => !open), []);
  const port = useMemo(() => parseCallbackPort(portText), [portText]);
  const header = useMemo(() => ({ title: definition.name }), [definition.name]);
  const menuActions = useMemo(() => connectorMenuActions(account), [account]);
  const savedAccounts = useMemo(() => accountItemsForRow(row), [row]);
  const view = computeSheetView({
    row,
    serverId,
    mode,
    reconnecting,
    addingAccount,
    differentClient,
    advancedOpen,
    oauthOptions,
    accountOneClick,
    onOpenAccount,
    active,
    pending,
  });

  const availability = useConnectorAvailability({
    serverId: serverId ?? "",
    agentId,
    connectorId: definition.id,
    enabled: Boolean(serverId && agentId),
  });
  const perms = useConnectorSheetPermissions({
    row,
    serverId: serverId ?? "",
    enabled: view.hasConnectedLayout,
  });
  const request = useConnectorRequest({
    definition,
    mode,
    key,
    clientId,
    clientSecret,
    port,
    reusingKeptClient: view.reusingKeptClient,
    oauthOptions,
    accountLabel,
    addingAccount,
    targetAccountId,
  });
  const manage = useCallback(
    (input: Omit<ConnectorsManageInput, "connectorId">) => {
      if (active && !pending) onManage(input);
    },
    [active, pending, onManage],
  );

  useEffect(() => {
    if (!feedback?.ok) return;
    setReconnecting(false);
    setAddingAccount(false);
    setTargetAccountId(undefined);
    setAccountLabel("");
    setKey("");
    setClientSecret("");
  }, [feedback]);

  useEffect(() => {
    if (view.stage !== "waiting" || !active || !onRecheck) return undefined;
    const timer = setInterval(onRecheck, SIGN_IN_POLL_MS);
    return () => clearInterval(timer);
  }, [view.stage, active, onRecheck]);

  const submit = useCallback(() => {
    if (request) manage(request);
  }, [manage, request]);

  const confirmAndManage = useCallback(
    async (action: "disconnect" | "delete", accountId?: string) => {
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
      if (confirmed) onManage({ action, ...(accountId ? { accountId } : {}) });
    },
    [definition.name, onManage, t],
  );

  const selectMenu = useCallback(
    (action: ConnectorMenuAction, accountId?: string) => {
      const target = accountId ? { accountId } : {};
      if (action === "test" || action === "refresh") manage({ action, ...target });
      else if (action === "cancel-sign-in") manage({ action: "disconnect", ...target });
      else if (action === "disconnect") void confirmAndManage("disconnect", accountId);
      else if (action === "remove") void confirmAndManage("delete", accountId);
      else {
        setAddingAccount(false);
        setTargetAccountId(accountId);
        setReconnecting(true);
      }
    },
    [confirmAndManage, manage],
  );

  const handleAccountAction = useCallback(
    (accountId: string, action: ConnectorMenuAction) => selectMenu(action, accountId),
    [selectMenu],
  );
  const startAddAccount = useCallback(() => {
    setReconnecting(false);
    setTargetAccountId(undefined);
    setAccountLabel("");
    setKey("");
    setClientSecret("");
    setAddingAccount(true);
  }, []);
  const cancelAddAccount = useCallback(() => {
    setAddingAccount(false);
    setAccountLabel("");
  }, []);

  const { signInWithAccount, primary } = view;
  const runPrimary = useCallback(() => {
    if (signInWithAccount) signInWithAccount();
    else if (primary.kind === "check") onRecheck?.();
    else if (primary.kind === "test") manage({ action: "test" });
    else submit();
  }, [manage, onRecheck, primary.kind, signInWithAccount, submit]);

  const primaryDisabled = isPrimaryDisabled({
    busy: view.busy,
    kind: view.primary.kind,
    ready: request !== null,
    signInWithAccount: view.signInWithAccount,
    onRecheck,
  });
  const primaryLabel =
    view.primary.kind === "none" ? "" : tx(t, view.primary.labelKey, { name: definition.name });
  const footer = useMemo(
    () =>
      view.footerKind === "none" &&
      (view.hasConnectedLayout || menuActions.length === 0) ? undefined : (
        <ConnectorFooter
          primaryKind={view.footerKind}
          primaryLabel={primaryLabel}
          primaryDisabled={primaryDisabled}
          loading={pending}
          onPrimary={runPrimary}
          menuActions={view.hasConnectedLayout ? [] : menuActions}
          mode={mode}
          title={definition.name}
          menuDisabled={view.busy}
          onMenuSelect={selectMenu}
        />
      ),
    [
      definition.name,
      menuActions,
      mode,
      pending,
      primaryDisabled,
      primaryLabel,
      runPrimary,
      selectMenu,
      view.busy,
      view.footerKind,
      view.hasConnectedLayout,
    ],
  );
  const disconnect = useCallback(() => void confirmAndManage("disconnect"), [confirmAndManage]);
  const hint = connectorHint(t, {
    stage: view.stage,
    account,
    reconnecting,
    name: definition.name,
    computer: computerName,
  });
  const error =
    feedback && !feedback.ok && feedback.code ? connectorErrorText(t, feedback.code) : null;
  const badge = useMemo(
    () => ({ label: tx(t, view.status.key), variant: view.status.tone }),
    [t, view.status],
  );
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
        {view.signInCard ? (
          <ConnectorSignInCard
            definition={definition}
            stage={view.stage}
            primary={view.primary.kind}
            badge={badge}
            message={view.stage === "setup" ? tx(t, "oauthOn", { computer: computerName }) : hint}
            error={error}
            primaryLabel={primaryLabel}
            primaryDisabled={primaryDisabled}
            loading={pending}
            onPrimary={runPrimary}
            onDisconnect={disconnect}
            disabled={view.busy}
            corner={corner}
          />
        ) : view.hasConnectedLayout ? (
          <ConnectorConnectedSection
            row={row}
            badge={badge}
            feedback={feedback}
            stage={view.stage}
            formOpen={view.formOpen}
            mode={mode}
            busy={view.busy}
            multiAccount={multiAccount}
            availability={availability}
            perms={perms}
            onAccountAction={handleAccountAction}
            onAddAccount={startAddAccount}
            onShowTools={onShowTools}
          />
        ) : (
          <ConnectorSheetIdentityBody
            row={row}
            status={view.status}
            feedback={feedback}
            hint={hint}
            stage={view.stage}
            formOpen={view.formOpen}
            corner={corner}
            savedAccountCount={savedAccounts.length}
            mode={mode}
            busy={view.busy}
            multiAccount={multiAccount}
            onAccountAction={handleAccountAction}
            onAddAccount={startAddAccount}
          />
        )}
        {view.formOpen ? (
          <View style={styles.formBlock}>
            {addingAccount ? (
              <ConnectorAddAccountFields
                accountLabel={accountLabel}
                onLabel={setAccountLabel}
                onCancel={cancelAddAccount}
              />
            ) : null}
            <ConnectorAdvanced
              enabled={view.advanced}
              open={advancedOpen}
              onToggle={toggleAdvanced}
              unavailable={!view.signInWithAccount}
            >
              <ConnectorSetup
                definition={definition}
                mode={mode}
                modes={modes}
                onMode={setMode}
                computerName={computerName}
                busy={view.busy}
                clientId={clientId}
                keptClientId={view.reusingKeptClient ? account.clientId : undefined}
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
                choiceOnly={view.signInCard}
              />
            </ConnectorAdvanced>
          </View>
        ) : null}
        {!view.hasConnectedLayout ? <ConnectorPermissions definition={definition} /> : null}
        <ConnectorDetails definition={definition} onOpenAccount={onOpenAccount} />
        <AppToolNames connectorId={definition.id} name={definition.name} liveTools={perms.tools} />
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  sheet: { gap: theme.spacing[4] },
  formBlock: { gap: theme.spacing[3] },
  addAccountHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  addAccountTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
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
