import { serviceSignInIsOneClick } from "./model";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { LayoutChangeEvent, PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Plus from "lucide-react-native/icons/plus";
import type {
  ConnectionsAccessTokenSaveResult,
  ServiceConnectionClientSaveResult,
  ServiceConnectionSummary,
} from "@getpaseo/protocol/messages";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { CARD_GRID_GAP, cardGridColumns, cardGridWidth } from "@/components/fluid-grid";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import {
  SettingsSubpageOverview,
  SettingsSubpages,
  useSettingsSubpageState,
} from "@/components/settings/subpage";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useIntegrationConnections } from "@/desktop/hooks/use-integration-connections";
import {
  AppMarkTile,
  CARD_ACTION_SIZE,
  ConnectionCardActions,
  ConnectionToolsSheet,
  ConnectorSheet,
  SignInCard,
  useContinueWithLabel,
  connectorStatus,
  connectorText,
  AccountToolGroups,
  AppToolNames,
  useAgentApps,
  type AgentApps,
} from "@/features/connections/connectors";
import { ChatAppsSection } from "./chat-apps";
import { ConnectedList } from "./connected-list";
import { useConnectedItems, type ConnectedItems } from "./use-connected-items";
import { connectedEmptyKey, useConnectedView } from "./use-connected-view";
import { ApiKeysSection, SignInsSection } from "./saved-sections";
import type { Theme } from "@/styles/theme";
import { useSessionStore } from "@/stores/session-store";
import { buildSettingsHostSectionRoute, buildSettingsSectionRoute } from "@/utils/host-routes";
import { confirmDialog } from "@/utils/confirm-dialog";
import {
  CONNECTION_VIEWS,
  isInstalledConnection,
  needsOAuthClientSetup,
  serviceConnectionAction,
  serviceConnectionBadge,
  serviceConnectionUnavailableReasonKey,
  SERVICE_CONNECTION_SEARCH_THRESHOLD,
  toIntegrationConnectionProvider,
  type ConnectionView,
} from "./model";
import {
  filterConnectionEntries,
  groupConnectionEntries,
  initialSurface,
  isInstalledEntry,
  mergeConnectionEntries,
  popularEntries,
  previewConnectionEntries,
  type ConnectionEntry,
  type ConnectionEntryGroup,
} from "./directory-model";
import {
  connectedApplicationDescriptionKey,
  connectedApplicationSetupUrl,
  connectedApplicationTokenCopy,
  connectedApplicationVendor,
} from "./providers";
import {
  useServiceConnections,
  type ServiceConnectionAgentTools,
  type ServiceConnectionAttempt,
} from "./use-service-connections";

/** Cards need room for a name, two description lines and a trailing action. */
const MIN_CARD_WIDTH = 340;

/** Same catalog search treatment as the Extensions list beside it. */
const ConnectionSearchInput = withUnistyles(FormTextInput, (theme) => ({
  placeholderTextColor: theme.colors.foregroundMuted,
  selectionColor: theme.colors.accent,
}));

const ThemedPlus = withUnistyles(Plus);
const plusIconProps = (theme: Theme) => ({
  size: theme.iconSize.sm,
  color: theme.colors.foreground,
});

function oauthFailureKey(code: string): string {
  switch (code) {
    case "oauth_not_configured":
      return "serviceConnections.unavailableReasons.oauthNotConfigured";
    case "already_pending":
      return "serviceConnections.oauth.alreadyPending";
    case "denied":
      return "serviceConnections.oauth.denied";
    case "expired":
      return "serviceConnections.oauth.expired";
    case "failed":
      return "serviceConnections.oauth.failed";
    case "client_rejected":
      return "serviceConnections.oauth.clientRejected";
    case "open_failed":
      return "serviceConnections.oauth.openFailed";
    default:
      return "serviceConnections.oauth.startFailed";
  }
}

function clientSaveFailureKey(code: string): string {
  switch (code) {
    case "invalid_client":
      return "serviceConnections.clientSetup.invalid";
    case "storage_unavailable":
      return "serviceConnections.clientSetup.storageFailed";
    default:
      return "serviceConnections.clientSetup.failed";
  }
}

function pendingAttempt(
  attempt: ServiceConnectionAttempt | null,
  providerId: string,
): ServiceConnectionAttempt | null {
  return attempt?.providerId === providerId ? attempt : null;
}

interface ConnectionCardProps {
  entry: ConnectionEntry;
  width: number | "100%";
  onOpen: (entry: ConnectionEntry) => void;
  /** The suggested row repeats cards; its own prefix keeps every test id unique. */
  testIDPrefix?: string;
  /** Opens the card's tool list; absent for a card that has nothing to list. */
  onShowTools?: (entry: ConnectionEntry) => void;
}

/** The setup guide of the side of an app being shown, or of its other side if it has none. */
function guideUrlFor(entry: ConnectionEntry, surface: "agent" | "account"): string | null {
  const account = entry.connection ? connectedApplicationSetupUrl(entry.id) : null;
  const agent = entry.agentApp?.definition.docsUrl || null;
  return surface === "account" ? (account ?? agent) : (agent ?? account);
}

/** The chip an app earns: never "connected" unless its owner reports it. */
function entryBadge(entry: ConnectionEntry, t: ReturnType<typeof useTranslation>["t"]) {
  if (entry.connection && isInstalledConnection(entry.connection)) {
    const badge = serviceConnectionBadge(entry.connection.status, false);
    return { label: t(badge.labelKey), variant: badge.variant };
  }
  const account = entry.agentApp?.account;
  if (!account || account.state === "not-connected") return null;
  const status = connectorStatus(account);
  return { label: connectorText(t, status.key), variant: status.tone };
}

function ConnectionCard({
  entry,
  width,
  onOpen,
  testIDPrefix = "service-connection",
  onShowTools,
}: ConnectionCardProps) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const { connection } = entry;
  const description = connection
    ? t(connectedApplicationDescriptionKey(entry.id), { service: entry.name })
    : (entry.agentApp?.definition.description ?? "");
  const accountCount = entry.agentApp?.account.accounts?.length ?? 0;
  const vendor = connection ? connectedApplicationVendor(entry.id) : null;
  const open = useCallback(() => onOpen(entry), [entry, onOpen]);
  const cardStyle = useCallback(
    ({ hovered, pressed }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.card,
      Boolean(hovered || pressed) && styles.cardActive,
    ],
    [],
  );
  const frameStyle = useMemo(() => ({ width }), [width]);
  const badge = entryBadge(entry, t);
  const guideUrl = guideUrlFor(entry, initialSurface(entry));
  const showTools = useMemo(
    () => (onShowTools ? () => onShowTools(entry) : undefined),
    [entry, onShowTools],
  );
  const actionCount = Number(Boolean(guideUrl)) + Number(Boolean(showTools));
  const actionSpace = useMemo(
    () => [styles.actionSpace, { width: actionCount * CARD_ACTION_SIZE - 12 }],
    [actionCount],
  );
  // The corner buttons are the card's sibling, not its child: a press never does both.
  const card = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={entry.name}
      accessibilityHint={description}
      onPress={open}
      style={cardStyle}
      testID={`${testIDPrefix}-${entry.id}`}
    >
      <AppMarkTile id={entry.id} name={entry.name} size="card" />
      <View style={styles.cardBody}>
        <Text style={styles.cardName} numberOfLines={1}>
          {entry.name}
        </Text>
        <Text style={styles.cardDescription} numberOfLines={2}>
          {description}
        </Text>
        {vendor ? (
          <Text style={styles.cardVendor} numberOfLines={1}>
            {t("serviceConnections.card.vendorBy", { vendor })}
          </Text>
        ) : null}
        {accountCount > 1 ? (
          <Text style={styles.cardVendor} numberOfLines={1}>
            {connectorText(t, "accountCountBadge", { count: accountCount })}
          </Text>
        ) : null}
      </View>
      <View style={styles.cardTrailing}>
        {actionCount > 0 ? <View style={actionSpace} /> : null}
        {badge ? (
          <StatusBadge label={badge.label} variant={badge.variant} />
        ) : (
          // The whole card is the button; a nested Button would render <button> in <button>.
          <View
            style={isCompact ? styles.addAffordanceCompact : styles.addAffordance}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            testID={`${testIDPrefix}-${entry.id}-open`}
          >
            {entry.agentApp ? (
              <Text style={styles.cardAction}>{connectorText(t, "cardConnect")}</Text>
            ) : (
              <ThemedPlus uniProps={plusIconProps} />
            )}
          </View>
        )}
      </View>
    </Pressable>
  );
  return (
    <View style={frameStyle}>
      {card}
      <View style={styles.cardCorner}>
        <ConnectionCardActions
          name={entry.name}
          guideUrl={guideUrl}
          onShowTools={showTools}
          testIDPrefix={`${testIDPrefix}-${entry.id}`}
        />
      </View>
    </View>
  );
}

/** Which cards have a tool list, and how to open it. */
interface ToolListAccess {
  has: (entry: ConnectionEntry) => boolean;
  show: (entry: ConnectionEntry) => void;
}

function CardGrid({
  entries,
  onOpen,
  testIDPrefix,
  testID = "service-connections-grid",
  tools,
}: {
  entries: readonly ConnectionEntry[];
  onOpen: (entry: ConnectionEntry) => void;
  testIDPrefix?: string;
  testID?: string;
  tools: ToolListAccess;
}) {
  const [gridWidth, setGridWidth] = useState(0);
  const measure = useCallback(
    (event: LayoutChangeEvent) => setGridWidth(event.nativeEvent.layout.width),
    [],
  );
  const columns = cardGridColumns(gridWidth, MIN_CARD_WIDTH);
  const cardWidth = cardGridWidth(gridWidth, columns);
  return (
    <View style={styles.grid} onLayout={measure} testID={testID}>
      {entries.map((entry) => (
        <ConnectionCard
          key={entry.id}
          entry={entry}
          width={cardWidth}
          onOpen={onOpen}
          testIDPrefix={testIDPrefix}
          onShowTools={tools.has(entry) ? tools.show : undefined}
        />
      ))}
    </View>
  );
}

interface ConnectionSheetNotesProps {
  connection: ServiceConnectionSummary;
  description: string;
  action: ReturnType<typeof serviceConnectionAction>;
  pending: ServiceConnectionAttempt | null;
  waiting: boolean;
  openFailed: boolean;
  unavailableReason: string | null;
}

type SignInRoute = ReturnType<typeof useServiceConnections>["signInRoute"];

/** The redirect goes to the computer's own browser, so say where to go instead. */
function RemoteSignInWarning({ providerId, route }: { providerId: string; route: SignInRoute }) {
  const { t } = useTranslation();
  const computer = { computer: route.computerName };
  let descriptionKey = "serviceConnections.remoteSignIn.network";
  if (route.viaRelay) descriptionKey = "serviceConnections.remoteSignIn.relay";
  if (route.appOnComputer) descriptionKey = "serviceConnections.remoteSignIn.onComputer";
  return (
    <Alert
      variant="warning"
      size="sm"
      title={t("serviceConnections.remoteSignIn.title", computer)}
      description={t(descriptionKey, computer)}
      testID={`service-connection-${providerId}-remote-sign-in`}
    />
  );
}

/** Identity-adjacent prose: what the service authorizes and what is blocking it. */
function ConnectionSheetNotes({
  connection,
  description,
  action,
  pending,
  waiting,
  openFailed,
  unavailableReason,
}: ConnectionSheetNotesProps) {
  const { t } = useTranslation();
  return (
    <>
      <Text style={styles.sheetDescription}>{description}</Text>
      {connection.contentReadable === false && connection.authKind === "oauth" ? (
        <Text style={styles.sheetNote}>{t("serviceConnections.sheet.authorizationOnly")}</Text>
      ) : null}
      {connection.accountLabel ? (
        <Text style={styles.sheetNote}>
          {t("serviceConnections.hints.account", { account: connection.accountLabel })}
        </Text>
      ) : null}
      {connection.status === "needs_reauth" ? (
        <Text style={styles.sheetNote}>{t("serviceConnections.hints.needsReauth")}</Text>
      ) : null}
      {action === "unavailable" && unavailableReason ? (
        <Text style={styles.sheetError}>{t(unavailableReason)}</Text>
      ) : null}
      {pending?.kind === "failed" ? (
        <Text style={styles.sheetError}>{t(oauthFailureKey(pending.code))}</Text>
      ) : null}
      {waiting ? (
        <Text accessibilityLiveRegion="polite" style={styles.sheetNote}>
          {t("serviceConnections.status.waiting")}
        </Text>
      ) : null}
      {openFailed ? (
        <Text style={styles.sheetError}>{t("serviceConnections.oauth.openFailed")}</Text>
      ) : null}
    </>
  );
}

interface ConnectionFooterActionProps {
  connection: ServiceConnectionSummary;
  action: ReturnType<typeof serviceConnectionAction>;
  installed: boolean;
  waiting: boolean;
  busy: boolean;
  tokenReady: boolean;
  controlSize: "sm" | "md";
  starting: boolean;
  canStartOAuthOnThisDevice: boolean;
  /** The host needs its OAuth client first; that form owns the action. */
  hidden: boolean;
  onSave: () => void;
  onRemove: () => void;
  onReopen: () => void;
  onConnect: () => void;
}

function ConnectionFooterAction({
  connection,
  action,
  installed,
  waiting,
  busy,
  tokenReady,
  controlSize,
  starting,
  canStartOAuthOnThisDevice,
  hidden,
  onSave,
  onRemove,
  onReopen,
  onConnect,
}: ConnectionFooterActionProps) {
  const { t } = useTranslation();
  if (hidden) return null;
  if (installed) {
    const id = `service-connection-${connection.providerId}`;
    const disconnect = (
      <Button
        variant="outline"
        size={controlSize}
        loading={busy}
        disabled={busy}
        onPress={onRemove}
        textStyle={styles.destructiveText}
        testID={`service-connection-${connection.providerId}-disconnect`}
      >
        {t("serviceConnections.actions.disconnect")}
      </Button>
    );
    if (connection.authKind !== "oauth") return disconnect;
    return (
      <>
        {waiting ? (
          <Button size={controlSize} variant="outline" onPress={onReopen} testID={`${id}-action`}>
            {t("serviceConnections.actions.openSignIn")}
          </Button>
        ) : (
          <Button
            size={controlSize}
            variant="outline"
            loading={starting}
            disabled={busy || starting || !canStartOAuthOnThisDevice}
            onPress={onConnect}
            testID={`${id}-switch-account`}
          >
            {t("serviceConnections.actions.switchAccount")}
          </Button>
        )}
        {disconnect}
      </>
    );
  }
  if (connection.authKind === "token") {
    return (
      <Button
        size={controlSize}
        loading={busy}
        disabled={busy || !tokenReady}
        onPress={onSave}
        testID={`service-connection-${connection.providerId}-save`}
      >
        {busy
          ? t("settings.integrations.connection.saving")
          : t("settings.integrations.connection.save")}
      </Button>
    );
  }
  if (waiting) {
    return (
      <Button
        size={controlSize}
        variant="outline"
        onPress={onReopen}
        testID={`service-connection-${connection.providerId}-action`}
      >
        {t("serviceConnections.actions.openSignIn")}
      </Button>
    );
  }
  return (
    <Button
      size={controlSize}
      loading={starting}
      disabled={action === "unavailable" || !canStartOAuthOnThisDevice || starting}
      onPress={onConnect}
      testID={`service-connection-${connection.providerId}-action`}
    >
      {action === "reconnect"
        ? t("serviceConnections.actions.reconnect")
        : t("serviceConnections.actions.connect")}
    </Button>
  );
}

interface AccountSignInCardProps {
  connection: ServiceConnectionSummary;
  pending: ServiceConnectionAttempt | null;
  error: string | null;
  busy: boolean;
  starting: boolean;
  canStartOAuthOnThisDevice: boolean;
  onRemove: () => void;
  onReopen: () => void;
  onConnect: () => void;
  corner: ReactNode;
}

function accountSignInError(
  t: ReturnType<typeof useTranslation>["t"],
  pending: ServiceConnectionAttempt | null,
  error: string | null,
): string | null {
  if (pending?.kind === "failed") return t(oauthFailureKey(pending.code));
  if (pending?.kind === "waiting" && pending.openFailed)
    return t("serviceConnections.oauth.openFailed");
  return error;
}

/** The account sign-in of one service: connect, wait, try again, or see who is connected. */
function AccountSignInCard({
  connection,
  pending,
  error,
  busy,
  starting,
  canStartOAuthOnThisDevice,
  onRemove,
  onReopen,
  onConnect,
  corner,
}: AccountSignInCardProps) {
  const { t } = useTranslation();
  const id = connection.providerId;
  const vendor = connectedApplicationVendor(id);
  const continueWith = useContinueWithLabel(vendor ?? connection.displayName);
  const installed = isInstalledConnection(connection);
  const waiting = pending?.kind === "waiting";
  const badge = serviceConnectionBadge(connection.status, waiting);
  const notes = [
    connection.contentReadable === false ? t("serviceConnections.sheet.authorizationOnly") : null,
    connection.status === "needs_reauth" ? t("serviceConnections.hints.needsReauth") : null,
  ].filter(Boolean);
  let secondary = null;
  if (installed) {
    secondary = {
      label: t("serviceConnections.actions.disconnect"),
      onPress: onRemove,
      disabled: busy,
      loading: busy,
      testID: `service-connection-${id}-disconnect`,
    };
  } else if (waiting) {
    secondary = {
      label: t("serviceConnections.actions.openSignIn"),
      onPress: onReopen,
      testID: `service-connection-${id}-action`,
    };
  }
  return (
    <SignInCard
      id={id}
      name={connection.displayName}
      caption={vendor ? t("serviceConnections.card.vendorBy", { vendor }) : null}
      badge={{ label: t(badge.labelKey), variant: badge.variant }}
      access={t(connectedApplicationDescriptionKey(id), { service: connection.displayName })}
      account={
        connection.accountLabel
          ? t("serviceConnections.hints.account", { account: connection.accountLabel })
          : null
      }
      message={notes.length > 0 ? notes.join(" ") : null}
      error={accountSignInError(t, pending, error)}
      primary={
        installed || waiting
          ? null
          : {
              label:
                connection.status === "needs_reauth"
                  ? t("serviceConnections.actions.reconnect")
                  : continueWith,
              onPress: onConnect,
              disabled: !canStartOAuthOnThisDevice || starting,
              loading: starting,
              testID: `service-connection-${id}-action`,
            }
      }
      secondary={secondary}
      destructive={installed}
      corner={corner}
    >
      {installed && !waiting ? (
        <Button
          variant="outline"
          loading={starting}
          disabled={busy || starting || !canStartOAuthOnThisDevice}
          onPress={onConnect}
          testID={`service-connection-${id}-switch-account`}
        >
          {t("serviceConnections.actions.switchAccount")}
        </Button>
      ) : null}
    </SignInCard>
  );
}

function tokenSaveFailureKey(code: string): string {
  switch (code) {
    case "invalid_token":
      return "serviceConnections.tokenSetup.invalid";
    case "storage_unavailable":
      return "serviceConnections.tokenSetup.storageFailed";
    default:
      return "serviceConnections.tokenSetup.failed";
  }
}

interface OAuthTokenSetupProps {
  connection: ServiceConnectionSummary;
  controlSize: "sm" | "md";
  installed: boolean;
  onSaveAccessToken: (
    connection: ServiceConnectionSummary,
    accessToken: string,
  ) => Promise<ConnectionsAccessTokenSaveResult>;
}

/** The manual path: paste a token the provider issued. It expires within the hour. */
function OAuthTokenSetup({
  connection,
  controlSize,
  installed,
  onSaveAccessToken,
}: OAuthTokenSetupProps) {
  const { t } = useTranslation();
  const [token, setToken] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = useCallback(async () => {
    const value = token.trim();
    if (busy || value.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const result = await onSaveAccessToken(connection, value);
      if (result.status === "error") {
        setError(t(tokenSaveFailureKey(result.code)));
        return;
      }
      setToken("");
      setRevealed(false);
    } catch {
      setError(t("serviceConnections.tokenSetup.failed"));
    } finally {
      setBusy(false);
    }
  }, [busy, connection, onSaveAccessToken, t, token]);

  const handleSavePress = useCallback(() => {
    void save();
  }, [save]);
  const toggleReveal = useCallback(() => setRevealed((value) => !value), []);

  if (installed || connection.authKind !== "oauth") return null;

  return (
    <SettingsDisclosureRow
      title={t("serviceConnections.tokenSetup.advanced")}
      testID={`service-connection-${connection.providerId}-advanced`}
    >
      <View
        style={styles.tokenForm}
        testID={`service-connection-${connection.providerId}-access-token-form`}
      >
        <Text style={styles.sheetNote}>{t("serviceConnections.tokenSetup.hint")}</Text>
        <Field
          label={t("serviceConnections.tokenSetup.label")}
          error={error}
          testID={`service-connection-${connection.providerId}-access-token`}
        >
          <FormTextInput
            size={controlSize}
            initialValue=""
            onChangeText={setToken}
            secureTextEntry={!revealed}
            editable={!busy}
            autoComplete="off"
            autoCorrect={false}
            autoCapitalize="none"
            placeholder={t("serviceConnections.tokenSetup.placeholder")}
            returnKeyType="done"
            onSubmitEditing={handleSavePress}
            accessibilityLabel={t("serviceConnections.tokenSetup.label")}
            testID={`service-connection-${connection.providerId}-access-token-input`}
          />
        </Field>
        <View style={styles.sheetFooter}>
          <Button
            variant="ghost"
            size={controlSize}
            onPress={toggleReveal}
            disabled={busy}
            testID={`service-connection-${connection.providerId}-access-token-reveal`}
          >
            {revealed
              ? t("settings.integrations.connection.hideToken")
              : t("settings.integrations.connection.showToken")}
          </Button>
          <Button
            variant="secondary"
            size={controlSize}
            loading={busy}
            disabled={busy || token.trim().length === 0}
            onPress={handleSavePress}
            testID={`service-connection-${connection.providerId}-access-token-save`}
          >
            {busy
              ? t("serviceConnections.tokenSetup.saving")
              : t("serviceConnections.tokenSetup.save")}
          </Button>
        </View>
      </View>
    </SettingsDisclosureRow>
  );
}

interface OAuthClientSetupProps {
  connection: ServiceConnectionSummary;
  controlSize: "sm" | "md";
  needed: boolean;
  onSaveClient: (
    connection: ServiceConnectionSummary,
    clientId: string,
    clientSecret: string,
  ) => Promise<ServiceConnectionClientSaveResult>;
}

/**
 * The host has no OAuth client for this vendor. The owner registers one and
 * pastes its ID here; Amble writes the host file, so nobody edits JSON by hand.
 */
function OAuthClientSetup({
  connection,
  controlSize,
  needed,
  onSaveClient,
}: OAuthClientSetupProps) {
  const { t } = useTranslation();
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = useCallback(async () => {
    const id = clientId.trim();
    if (busy || id.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const result = await onSaveClient(connection, id, clientSecret.trim());
      if (result.status === "error") {
        setError(t(clientSaveFailureKey(result.code)));
        return;
      }
      setClientId("");
      setClientSecret("");
    } catch {
      setError(t("serviceConnections.clientSetup.failed"));
    } finally {
      setBusy(false);
    }
  }, [busy, clientId, clientSecret, connection, onSaveClient, t]);

  const handleSavePress = useCallback(() => {
    void save();
  }, [save]);

  if (!needed) return null;

  return (
    <View
      style={styles.tokenForm}
      testID={`service-connection-${connection.providerId}-client-form`}
    >
      <Text style={styles.sheetNote}>{t("serviceConnections.clientSetup.hint")}</Text>
      <Field
        label={t("serviceConnections.clientSetup.clientIdLabel")}
        error={error}
        testID={`service-connection-${connection.providerId}-client-id`}
      >
        <FormTextInput
          size={controlSize}
          initialValue=""
          onChangeText={setClientId}
          editable={!busy}
          autoFocus
          autoComplete="off"
          autoCorrect={false}
          autoCapitalize="none"
          placeholder={t("serviceConnections.clientSetup.clientIdPlaceholder")}
          returnKeyType="done"
          onSubmitEditing={handleSavePress}
          accessibilityLabel={t("serviceConnections.clientSetup.clientIdLabel")}
          testID={`service-connection-${connection.providerId}-client-id-input`}
        />
      </Field>
      <Field
        label={t("serviceConnections.clientSetup.clientSecretLabel")}
        hint={t("serviceConnections.clientSetup.clientSecretHint")}
        testID={`service-connection-${connection.providerId}-client-secret`}
      >
        <FormTextInput
          size={controlSize}
          initialValue=""
          onChangeText={setClientSecret}
          secureTextEntry
          editable={!busy}
          autoComplete="off"
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="done"
          onSubmitEditing={handleSavePress}
          accessibilityLabel={t("serviceConnections.clientSetup.clientSecretLabel")}
          testID={`service-connection-${connection.providerId}-client-secret-input`}
        />
      </Field>
      <View style={styles.sheetFooter}>
        <Button
          size={controlSize}
          loading={busy}
          disabled={busy || clientId.trim().length === 0}
          onPress={handleSavePress}
          testID={`service-connection-${connection.providerId}-client-save`}
        >
          {busy
            ? t("serviceConnections.clientSetup.saving")
            : t("serviceConnections.clientSetup.save")}
        </Button>
      </View>
    </View>
  );
}

interface ConnectionSheetProps {
  connection: ServiceConnectionSummary;
  attempt: ServiceConnectionAttempt | null;
  startingProviderId: string | null;
  onClose: () => void;
  onDisconnect: (connection: ServiceConnectionSummary) => Promise<void>;
  onStartOAuth: (providerId: string) => Promise<void>;
  onReopenSignIn: () => Promise<void>;
  onSaveToken: (connection: ServiceConnectionSummary, token: string) => Promise<void>;
  onSaveClient: (
    connection: ServiceConnectionSummary,
    clientId: string,
    clientSecret: string,
  ) => Promise<ServiceConnectionClientSaveResult>;
  onSaveAccessToken: (
    connection: ServiceConnectionSummary,
    accessToken: string,
  ) => Promise<ConnectionsAccessTokenSaveResult>;
  tokenEditorAvailable: boolean;
  canStartOAuthOnThisDevice: boolean;
  signInRoute: SignInRoute;
  /** The sheet's card corner: its tool list, when it has one, and its setup guide. */
  help: CardHelp;
}

interface CardHelp {
  guideUrl: string | null;
  onShowTools?: () => void;
  /** The app's tool names, listed on its sheet. */
  tools?: ReactNode;
}

function SheetIdentity({
  connection,
  waiting,
  corner,
}: {
  connection: ServiceConnectionSummary;
  waiting: boolean;
  corner: ReactNode;
}) {
  const { t } = useTranslation();
  const vendor = connectedApplicationVendor(connection.providerId);
  const badge = serviceConnectionBadge(connection.status, waiting);
  return (
    <View style={styles.sheetIdentity}>
      <AppMarkTile id={connection.providerId} name={connection.displayName} size="sheet" />
      <View style={styles.sheetIdentityText}>
        <Text style={styles.sheetVendor}>
          {vendor ? t("serviceConnections.card.vendorBy", { vendor }) : connection.displayName}
        </Text>
        <StatusBadge label={t(badge.labelKey)} variant={badge.variant} />
      </View>
      <View style={styles.sheetCorner}>{corner}</View>
    </View>
  );
}

function usesSignInCard(connection: ServiceConnectionSummary): boolean {
  return (
    connection.authKind === "oauth" &&
    !needsOAuthClientSetup(connection) &&
    serviceConnectionAction(connection) !== "unavailable"
  );
}

/** The top of a service's sheet: its sign-in card, or its identity and what is blocking it. */
function AccountSheetHead({
  card,
  errorShownInForm,
  signInAction,
  help,
  ...props
}: Omit<AccountSignInCardProps, "corner"> & {
  card: boolean;
  errorShownInForm: boolean;
  signInAction: ReactNode;
  help: CardHelp;
}) {
  const { t } = useTranslation();
  const { connection, pending, error } = props;
  const corner = useMemo(
    () => (
      <ConnectionCardActions
        name={connection.displayName}
        guideUrl={help.guideUrl}
        onShowTools={help.onShowTools}
        testIDPrefix={`service-connection-card-${connection.providerId}`}
      />
    ),
    [connection, help],
  );
  if (card) return <AccountSignInCard {...props} corner={corner} />;
  return (
    <>
      <SheetIdentity
        connection={connection}
        waiting={pending?.kind === "waiting"}
        corner={corner}
      />
      <ConnectionSheetNotes
        connection={connection}
        description={t(connectedApplicationDescriptionKey(connection.providerId), {
          service: connection.displayName,
        })}
        action={serviceConnectionAction(connection)}
        pending={pending}
        waiting={pending?.kind === "waiting"}
        openFailed={pending?.kind === "waiting" && Boolean(pending.openFailed)}
        unavailableReason={serviceConnectionUnavailableReasonKey(connection.unavailableReason)}
      />
      {signInAction}
      {error && !errorShownInForm ? <Text style={styles.sheetError}>{error}</Text> : null}
    </>
  );
}

function ConnectionSheet({
  help,
  connection,
  attempt,
  startingProviderId,
  onClose,
  onDisconnect,
  onStartOAuth,
  onReopenSignIn,
  onSaveToken,
  onSaveClient,
  onSaveAccessToken,
  tokenEditorAvailable,
  canStartOAuthOnThisDevice,
  signInRoute,
}: ConnectionSheetProps) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const controlSize = isCompact ? "md" : "sm";
  const [token, setToken] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const action = serviceConnectionAction(connection);
  const installed = isInstalledConnection(connection);
  const pending = pendingAttempt(attempt, connection.providerId);
  const waiting = pending?.kind === "waiting";
  const provider = toIntegrationConnectionProvider(connection.providerId);
  const canEditToken = connection.authKind === "token" && tokenEditorAvailable && provider !== null;
  const tokenCopy = connectedApplicationTokenCopy(connection.providerId);
  const tokenLabel = t(tokenCopy.labelKey);
  const tokenHint = t(tokenCopy.hintKey);
  const needsClient = needsOAuthClientSetup(connection);
  // Sign-in sits in the body, above the manual token. A pinned footer would put it below.
  const signingIn = connection.authKind === "oauth" && !installed;
  const signInCard = usesSignInCard(connection);

  const save = useCallback(async () => {
    if (busy || token.trim().length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await onSaveToken(connection, token);
      setToken("");
      setRevealed(false);
      onClose();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : t("settings.integrations.connection.saveFailed"),
      );
    } finally {
      setBusy(false);
    }
  }, [busy, connection, onClose, onSaveToken, t, token]);

  const remove = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await onDisconnect(connection);
      onClose();
    } catch {
      setError(t("serviceConnections.disconnect.failed"));
    } finally {
      setBusy(false);
    }
  }, [connection, onClose, onDisconnect, t]);

  const connect = useCallback(async () => {
    if (!canStartOAuthOnThisDevice) return;
    setError(null);
    try {
      await onStartOAuth(connection.providerId);
    } catch {
      setError(t("serviceConnections.oauth.startFailed"));
    }
  }, [canStartOAuthOnThisDevice, connection.providerId, onStartOAuth, t]);

  const header = useMemo(() => ({ title: connection.displayName }), [connection.displayName]);
  const handleSavePress = useCallback(() => {
    void save();
  }, [save]);
  const handleRemovePress = useCallback(() => {
    void remove();
  }, [remove]);
  const handleReopenPress = useCallback(() => {
    void onReopenSignIn();
  }, [onReopenSignIn]);
  const handleConnectPress = useCallback(() => {
    void connect();
  }, [connect]);
  const toggleReveal = useCallback(() => setRevealed((value) => !value), []);

  const footer = useMemo(
    () => (
      <View style={styles.sheetFooter}>
        <ConnectionFooterAction
          connection={connection}
          action={action}
          installed={installed}
          waiting={waiting}
          busy={busy}
          tokenReady={token.trim().length > 0}
          controlSize={controlSize}
          starting={startingProviderId === connection.providerId}
          canStartOAuthOnThisDevice={canStartOAuthOnThisDevice}
          hidden={needsClient}
          onSave={handleSavePress}
          onRemove={handleRemovePress}
          onReopen={handleReopenPress}
          onConnect={handleConnectPress}
        />
      </View>
    ),
    [
      connection,
      action,
      installed,
      waiting,
      busy,
      token,
      controlSize,
      startingProviderId,
      canStartOAuthOnThisDevice,
      needsClient,
      handleSavePress,
      handleRemovePress,
      handleReopenPress,
      handleConnectPress,
    ],
  );
  const revealControl = useMemo(
    () => (
      <Button
        variant="ghost"
        size={controlSize}
        onPress={toggleReveal}
        disabled={busy}
        testID={`service-connection-${connection.providerId}-reveal`}
      >
        {revealed
          ? t("settings.integrations.connection.hideToken")
          : t("settings.integrations.connection.showToken")}
      </Button>
    ),
    [controlSize, toggleReveal, busy, connection.providerId, revealed, t],
  );

  return (
    <AdaptiveModalSheet
      header={header}
      visible
      onClose={onClose}
      footer={signingIn || signInCard ? undefined : footer}
      desktopMaxWidth={520}
      testID={`service-connection-sheet-${connection.providerId}`}
    >
      <View style={styles.sheetBody}>
        {signingIn && !canStartOAuthOnThisDevice ? (
          <RemoteSignInWarning providerId={connection.providerId} route={signInRoute} />
        ) : null}
        <AccountSheetHead
          card={signInCard}
          connection={connection}
          pending={pending}
          error={error}
          errorShownInForm={canEditToken}
          busy={busy}
          starting={startingProviderId === connection.providerId}
          canStartOAuthOnThisDevice={canStartOAuthOnThisDevice}
          onRemove={handleRemovePress}
          onReopen={handleReopenPress}
          onConnect={handleConnectPress}
          signInAction={signingIn ? footer : null}
          help={help}
        />
        <OAuthClientSetup
          connection={connection}
          controlSize={controlSize}
          needed={needsClient}
          onSaveClient={onSaveClient}
        />
        <OAuthTokenSetup
          connection={connection}
          controlSize={controlSize}
          installed={installed}
          onSaveAccessToken={onSaveAccessToken}
        />
        {!installed && canEditToken ? (
          <View
            style={styles.tokenForm}
            testID={`service-connection-${connection.providerId}-form`}
          >
            <Field
              label={tokenLabel}
              hint={tokenHint}
              error={error}
              testID={`service-connection-${connection.providerId}-token`}
              trailing={revealControl}
            >
              <FormTextInput
                size={controlSize}
                initialValue=""
                onChangeText={setToken}
                secureTextEntry={!revealed}
                editable={!busy}
                autoFocus
                autoComplete="off"
                autoCorrect={false}
                autoCapitalize="none"
                placeholder={t("settings.integrations.connection.tokenPlaceholder")}
                returnKeyType="done"
                onSubmitEditing={handleSavePress}
                accessibilityLabel={tokenLabel}
                testID={`service-connection-${connection.providerId}-token-input`}
              />
            </Field>
          </View>
        ) : null}
        {!installed && connection.authKind === "token" && !canEditToken ? (
          <Text style={styles.sheetNote}>{t("settings.integrations.connection.updateHost")}</Text>
        ) : null}
        {help.tools}
      </View>
    </AdaptiveModalSheet>
  );
}

function ConnectionViewButton({
  view,
  selected,
  label,
  onSelect,
}: {
  view: ConnectionView;
  selected: boolean;
  label: string;
  onSelect: (view: ConnectionView) => void;
}) {
  const isCompact = useIsCompactFormFactor();
  const select = useCallback(() => onSelect(view), [onSelect, view]);
  const state = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      variant={selected ? "secondary" : "ghost"}
      size={isCompact ? "md" : "sm"}
      accessibilityRole="tab"
      accessibilityState={state}
      aria-selected={selected}
      onPress={select}
      testID={`service-connections-view-${view}`}
    >
      {label}
    </Button>
  );
}

export function ServiceConnectionsPage({
  serverId,
  setup,
  discovery,
  agentId,
  initialConnectorId,
}: {
  serverId: string;
  /** Setup sections composed by Settings; listed under All connections only. */
  setup?: ReactNode;
  /** Explore owns search and its installed filter. Details still open here. */
  discovery?: { query: string; installed: boolean };
  /** Optional agent in scope for the host-enforced "Available to this agent" switch. */
  agentId?: string;
  /** Optional connector id whose detail sheet opens immediately. */
  initialConnectorId?: string;
}) {
  // The host decides; its tier also reads "free" on a computer that never learned a plan.
  const blocked = useSessionStore((state) => {
    const info = state.sessions[serverId]?.serverInfo;
    const included = info?.features?.connectionsIncluded;
    return included === undefined ? info?.hostTier === "free" : !included;
  });
  const [view, setView] = useState<ConnectionView>("all");
  const Content = blocked ? ServiceConnectionsGate : ServiceConnectionsContent;
  return (
    <Content
      serverId={serverId}
      view={discovery ? (discovery.installed ? "connected" : "all") : view}
      onView={setView}
      setup={setup}
      discovery={discovery}
      agentId={agentId}
      initialConnectorId={initialConnectorId}
    />
  );
}

interface ServiceConnectionsViewProps {
  serverId: string;
  view: ConnectionView;
  onView: (view: ConnectionView) => void;
  setup: ReactNode;
  discovery?: { query: string; installed: boolean };
  agentId?: string;
  initialConnectorId?: string;
}

/** Hidden rather than unmounted, so a half-filled form survives a look at Connected. */
function AllOnly({ view, children }: { view: ConnectionView; children: ReactNode }) {
  return <View style={view === "all" ? undefined : styles.hidden}>{children}</View>;
}

/** Connections are paid. Below Premium only apps already connected are listed, to disconnect. */
function ServiceConnectionsGate({
  serverId,
  view,
  onView,
  discovery,
  agentId,
  initialConnectorId,
}: ServiceConnectionsViewProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const allAgentApps = useAgentApps(serverId);
  const agentApps = useMemo(
    () => ({
      ...allAgentApps,
      rows: allAgentApps.rows.filter((row) => row.account.state !== "not-connected"),
    }),
    [allAgentApps],
  );
  const openAccount = useCallback(
    () => router.push(buildSettingsSectionRoute("account")),
    [router],
  );
  return (
    <View testID="service-connections-page">
      <SettingsSection title={t("serviceConnections.title")} heading={false}>
        <SettingsCard testID="service-connections-paid-required">
          <SettingsRow
            label={t("serviceConnections.paidRequiredTitle", {
              defaultValue: "Connections are included in Amble Premium and above",
            })}
            hint={t("serviceConnections.paidRequiredHint", {
              defaultValue:
                "Upgrade the account signed in on this computer to add Google, Microsoft, Slack, GitHub and other connections.",
            })}
            stackOnCompact
          >
            <Button variant="outline" size="sm" onPress={openAccount}>
              {t("serviceConnections.paidRequiredAction", {
                defaultValue: "Open Account settings",
              })}
            </Button>
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>
      {agentApps.rows.length > 0 ? (
        <AppDirectory
          view={view}
          onView={onView}
          sharedSearch={discovery?.query}
          agentId={agentId}
          initialConnectorId={initialConnectorId}
          connections={NO_CONNECTIONS}
          agentApps={agentApps}
          agentTools={NO_AGENT_TOOLS}
        />
      ) : null}
    </View>
  );
}

const NO_CONNECTIONS: readonly ServiceConnectionSummary[] = [];
const NO_AGENT_TOOLS: ServiceConnectionAgentTools = {};

interface AccountSheetInput {
  connection: ServiceConnectionSummary;
  onClose: () => void;
  help: CardHelp;
}

function DirectoryToolbar({
  searchable,
  query,
  onQuery,
  view,
  onView,
  installedCount,
}: {
  searchable: boolean;
  query: string;
  onQuery: (query: string) => void;
  view: ConnectionView;
  onView: (view: ConnectionView) => void;
  /** Null until every source has answered, so no short count is shown. */
  installedCount: number | null;
}) {
  const { t } = useTranslation();
  const connectedLabel = t("serviceConnections.filters.connected");
  return (
    <View style={styles.toolbar}>
      {searchable ? (
        <View style={styles.search}>
          <ConnectionSearchInput
            accessibilityLabel={t("serviceConnections.searchPlaceholder")}
            placeholder={t("serviceConnections.searchPlaceholder")}
            initialValue={query}
            onChangeText={onQuery}
            maxLength={128}
            autoCorrect={false}
            autoCapitalize="none"
            style={styles.searchInput}
            testID="service-connections-search"
          />
        </View>
      ) : null}
      <View style={styles.filters} accessibilityRole="tablist">
        {CONNECTION_VIEWS.map((candidate) => (
          <ConnectionViewButton
            key={candidate}
            view={candidate}
            selected={view === candidate}
            label={
              candidate === "connected"
                ? [connectedLabel, installedCount].filter((part) => part !== null).join(" · ")
                : t("serviceConnections.filters.all")
            }
            onSelect={onView}
          />
        ))}
      </View>
    </View>
  );
}

function AgentAppsNotice({ notice }: { notice: NonNullable<AgentApps["notice"]> }) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  return (
    <SettingsCard testID="service-connections-agent-apps-notice">
      <SettingsRow label={notice.text} stackOnCompact>
        {notice.retry ? (
          <Button variant="outline" size={isCompact ? "md" : "sm"} onPress={notice.retry}>
            {connectorText(t, "retry")}
          </Button>
        ) : null}
      </SettingsRow>
    </SettingsCard>
  );
}

function AgentSheet({
  row,
  agentApps,
  agentId,
  onClose,
  onOpenAccount,
  accountOneClick,
  onShowTools,
}: {
  row: NonNullable<ConnectionEntry["agentApp"]>;
  agentApps: AgentApps;
  agentId?: string;
  onClose: () => void;
  onOpenAccount?: () => void;
  accountOneClick: boolean;
  onShowTools: () => void;
}) {
  const { manage, feedback } = agentApps;
  const handleManage = useCallback(
    (input: Parameters<AgentApps["manage"]>[1]) => manage(row, input),
    [manage, row],
  );
  return (
    <ConnectorSheet
      row={row}
      serverId={agentApps.serverId}
      agentId={agentId}
      multiAccount={agentApps.multiAccount}
      onShowTools={onShowTools}
      computerName={agentApps.computerName}
      oauthOptions={agentApps.oauthOptions}
      active={agentApps.active}
      pending={agentApps.pendingId === row.definition.id}
      feedback={feedback?.connectorId === row.definition.id ? feedback : null}
      onClose={onClose}
      onManage={handleManage}
      onRecheck={agentApps.refresh}
      onOpenAccount={onOpenAccount}
      accountOneClick={accountOneClick}
    />
  );
}

/** A short row of apps worth connecting first, above the full list. */
function PopularRow({
  entries,
  onOpen,
  tools,
}: {
  entries: readonly ConnectionEntry[];
  onOpen: (entry: ConnectionEntry) => void;
  tools: ToolListAccess;
}) {
  const { t } = useTranslation();
  if (entries.length === 0) return null;
  return (
    <SettingsSection title={connectorText(t, "popular")} testID="service-connections-popular">
      <CardGrid
        entries={entries}
        onOpen={onOpen}
        testIDPrefix="service-connection-popular"
        testID="service-connections-popular-grid"
        tools={tools}
      />
    </SettingsSection>
  );
}

function DirectoryGroups({
  groups,
  emptyText,
  collapsible,
  onOpen,
  tools,
}: {
  tools: ToolListAccess;
  groups: readonly ConnectionEntryGroup[];
  /** Shown instead of the groups when the view has nothing at all to list. */
  emptyText: string | null;
  /** False while searching or filtering: every match is shown. */
  collapsible: boolean;
  onOpen: (entry: ConnectionEntry) => void;
}) {
  const { t } = useTranslation();
  if (emptyText !== null) {
    return (
      <SettingsSection title={t("serviceConnections.title")} heading={false}>
        <SettingsCard testID="service-connections-no-results">
          <SettingsRow label={emptyText} />
        </SettingsCard>
      </SettingsSection>
    );
  }
  return groups.map((group) => (
    <DirectoryGroup
      key={group.key}
      group={group}
      collapsible={collapsible}
      onOpen={onOpen}
      tools={tools}
    />
  ));
}

function DirectoryGroup({
  group,
  collapsible,
  onOpen,
  tools,
}: {
  tools: ToolListAccess;
  group: ConnectionEntryGroup;
  collapsible: boolean;
  onOpen: (entry: ConnectionEntry) => void;
}) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const [expanded, setExpanded] = useState(false);
  const expand = useCallback(() => setExpanded(true), []);
  const shown = useMemo(
    () => (collapsible && !expanded ? previewConnectionEntries(group.entries) : group.entries),
    [collapsible, expanded, group.entries],
  );
  return (
    <SettingsSection
      title={group.category ? t(`serviceConnections.categories.${group.category}`) : group.title}
      testID={`service-connections-group-${group.key}`}
    >
      <CardGrid entries={shown} onOpen={onOpen} tools={tools} />
      {shown.length < group.entries.length ? (
        <View style={styles.sheetGuide}>
          <Button
            variant="ghost"
            size={isCompact ? "md" : "sm"}
            onPress={expand}
            testID={`service-connections-show-all-${group.key}`}
          >
            {connectorText(t, "showAll", { count: group.entries.length })}
          </Button>
        </View>
      ) : null}
    </SettingsSection>
  );
}

/** The selected app's open surface: its agent tools or its account connection. */
function SelectedSheet({
  entry,
  surface,
  agentApps,
  agentId,
  onClose,
  onShowAccount,
  renderAccountSheet,
  onShowTools,
  agentTools,
}: {
  agentTools: ServiceConnectionAgentTools;
  onShowTools?: () => void;
  entry: ConnectionEntry;
  surface: "agent" | "account";
  agentApps: AgentApps;
  agentId?: string;
  onClose: () => void;
  onShowAccount: () => void;
  renderAccountSheet?: (input: AccountSheetInput) => ReactNode;
}) {
  const { agentApp, connection } = entry;
  if (surface === "agent") {
    return agentApp ? (
      <AgentSheet
        key={agentApp.definition.id}
        row={agentApp}
        agentApps={agentApps}
        agentId={agentId}
        onClose={onClose}
        onOpenAccount={connection && renderAccountSheet ? onShowAccount : undefined}
        accountOneClick={connection !== null && serviceSignInIsOneClick(connection)}
        onShowTools={onShowTools ?? noop}
      />
    ) : null;
  }
  if (!connection) return null;
  return renderAccountSheet?.({
    connection,
    onClose,
    help: {
      guideUrl: guideUrlFor(entry, "account"),
      onShowTools,
      tools: <SheetToolNames entry={entry} agentTools={agentTools} />,
    },
  });
}

function noop() {}

/** Every tool an app gives agents, listed on its account sheet whether or not it is connected. */
function SheetToolNames({
  entry,
  agentTools,
}: {
  entry: ConnectionEntry;
  agentTools: ServiceConnectionAgentTools;
}) {
  const { t } = useTranslation();
  const { connection, agentApp } = entry;
  const accountTools = agentTools[entry.id] ?? [];
  return (
    <View style={styles.sheetTools}>
      <AccountToolGroups
        name={entry.name}
        tools={accountTools}
        installed={Boolean(connection && isInstalledConnection(connection))}
      />
      {agentApp ? <AppToolNames connectorId={agentApp.definition.id} name={entry.name} /> : null}
      {!agentApp && accountTools.length === 0 ? (
        <Text style={styles.sheetVendor}>
          {connectorText(t, "toolsNone", { name: entry.name })}
        </Text>
      ) : null}
    </View>
  );
}

/** The tool list opened from a card's "i" button, over the list or over that app's sheet. */
function useToolList({
  entries,
  agentTools,
}: {
  entries: readonly ConnectionEntry[];
  agentTools: ServiceConnectionAgentTools;
}) {
  const [id, setId] = useState<string | null>(null);
  const has = useCallback(
    (entry: ConnectionEntry) =>
      entry.agentApp !== null ||
      (entry.connection !== null && (agentTools[entry.id]?.length ?? 0) > 0),
    [agentTools],
  );
  const show = useCallback((entry: ConnectionEntry) => setId(entry.id), []);
  const close = useCallback(() => setId(null), []);
  const access = useMemo(() => ({ has, show }), [has, show]);
  const entry = entries.find((candidate) => candidate.id === id) ?? null;
  return { access, entry, close };
}

/** Draws the tool list over whatever is showing, with the way on to the app's own sheet. */
function ToolListSheet({
  entry,
  agentTools,
  agentApps,
  openSheet,
  onOpenAgentApp,
  onClose,
}: {
  entry: ConnectionEntry | null;
  agentTools: ServiceConnectionAgentTools;
  agentApps: AgentApps;
  openSheet: { id: string; surface: "agent" | "account" } | null;
  onOpenAgentApp: (id: string) => void;
  onClose: () => void;
}) {
  const openAgentApp = useCallback(() => {
    if (!entry) return;
    onOpenAgentApp(entry.id);
    onClose();
  }, [entry, onClose, onOpenAgentApp]);
  if (!entry) return null;
  const { connection, agentApp } = entry;
  const underneath = openSheet?.id === entry.id && openSheet.surface === "agent";
  return (
    <ConnectionToolsSheet
      id={entry.id}
      name={entry.name}
      accountTools={connection ? (agentTools[entry.id] ?? []) : []}
      accountInstalled={Boolean(connection && isInstalledConnection(connection))}
      agentApp={agentApp}
      serverId={agentApps.serverId}
      computerName={agentApps.computerName}
      onOpenAgentApp={agentApp && !underneath ? openAgentApp : undefined}
      onClose={onClose}
    />
  );
}

/** Which app's sheet is open, and on which of its two surfaces. */
function useSheetSelection() {
  const [selection, setSelection] = useState<{ id: string; surface: "agent" | "account" } | null>(
    null,
  );
  const open = useCallback((entry: ConnectionEntry) => {
    setSelection({ id: entry.id, surface: initialSurface(entry) });
  }, []);
  const close = useCallback(() => setSelection(null), []);
  const showAgent = useCallback((id: string) => setSelection({ id, surface: "agent" }), []);
  const showAccount = useCallback(
    () => setSelection((current) => (current ? { ...current, surface: "account" } : current)),
    [],
  );
  return { selection, open, close, showAgent, showAccount };
}

/** What to say instead of the list; null when there is something to show. */
function emptyListKey(input: {
  listed: number;
  total: number;
  view: ConnectionView;
  installedCount: number;
  checking: boolean;
  unchecked: boolean;
}): string | null {
  if (input.listed > 0) return null;
  if (input.view === "connected" && input.installedCount === 0) {
    return connectedEmptyKey(input.checking, input.unchecked);
  }
  return input.total > 0 ? "serviceConnections.noSearchResults" : null;
}

function directoryChrome(input: {
  sharedSearch: string | undefined;
  entryCount: number;
  itemCount: number;
  view: ConnectionView;
  query: string;
  installedCount: number;
  checking: boolean;
  unchecked: boolean;
  listed: number;
}) {
  const showToolbar = input.sharedSearch === undefined && input.entryCount + input.itemCount > 0;
  const showUnchecked =
    input.view === "connected" && input.unchecked && !input.checking && input.installedCount > 0;
  const showPopular =
    input.sharedSearch === undefined &&
    input.view === "all" &&
    !input.query.trim() &&
    input.installedCount === 0;
  const collapsible = input.view === "all" && !input.query.trim();
  const emptyKey = emptyListKey({
    listed: input.listed,
    total: input.entryCount + input.itemCount,
    view: input.view,
    installedCount: input.installedCount,
    checking: input.checking,
    unchecked: input.unchecked,
  });
  return { showToolbar, showUnchecked, showPopular, collapsible, emptyKey };
}

function useInitialConnectorSelection(
  entries: readonly ConnectionEntry[],
  initialConnectorId: string | undefined,
  open: (entry: ConnectionEntry) => void,
) {
  const [appliedInitialId, setAppliedInitialId] = useState<string | null>(null);
  useEffect(() => {
    if (!initialConnectorId || appliedInitialId === initialConnectorId) return;
    const match = entries.find((entry) => entry.id === initialConnectorId);
    if (!match) return;
    setAppliedInitialId(initialConnectorId);
    open(match);
  }, [appliedInitialId, entries, initialConnectorId, open]);
}

/** The one app list: search, filter, categories and whichever sheet the selected app needs. */
function AppDirectory({
  connections,
  agentApps,
  renderAccountSheet,
  view,
  onView,
  others,
  accountChecking = false,
  accountUnchecked = false,
  sharedSearch,
  onManageOther,
  agentId,
  initialConnectorId,
  agentTools,
}: {
  /** What each account connection gives agents, by providerId. */
  agentTools: ServiceConnectionAgentTools;
  connections: readonly ServiceConnectionSummary[];
  agentApps: AgentApps;
  renderAccountSheet?: (input: AccountSheetInput) => ReactNode;
  view: ConnectionView;
  onView: (view: ConnectionView) => void;
  /** What is connected besides apps; absent where the page holds nothing else. */
  others?: ConnectedItems;
  accountChecking?: boolean;
  accountUnchecked?: boolean;
  sharedSearch?: string;
  onManageOther?: () => void;
  agentId?: string;
  initialConnectorId?: string;
}) {
  const { t } = useTranslation();
  const [localQuery, setQuery] = useState("");
  const query = sharedSearch ?? localQuery;
  const { selection, open, close, showAgent, showAccount } = useSheetSelection();

  const entries = useMemo(
    () => mergeConnectionEntries(connections, agentApps.rows),
    [connections, agentApps.rows],
  );
  useInitialConnectorSelection(entries, initialConnectorId, open);
  const installedApps = useMemo(() => entries.filter(isInstalledEntry).length, [entries]);
  const { items, shownItems, installedCount, checking, unchecked, selectView, manage } =
    useConnectedView({
      installedApps,
      view,
      onView,
      query,
      agentApps,
      others,
      accountChecking,
      accountUnchecked,
    });
  const groups = useMemo(
    () => groupConnectionEntries(filterConnectionEntries(entries, view, query)),
    [entries, query, view],
  );
  const popular = useMemo(() => popularEntries(entries), [entries]);
  const selected = selection ? (entries.find((entry) => entry.id === selection.id) ?? null) : null;
  const toolList = useToolList({ entries, agentTools });
  const { show: showTools } = toolList.access;
  const showSelectedTools = useMemo(
    () => (selected && toolList.access.has(selected) ? () => showTools(selected) : undefined),
    [selected, showTools, toolList.access],
  );
  const chrome = directoryChrome({
    sharedSearch,
    entryCount: entries.length,
    itemCount: items.length,
    view,
    query,
    installedCount,
    checking,
    unchecked,
    listed: groups.length + shownItems.length,
  });

  return (
    <>
      {chrome.showToolbar ? (
        <DirectoryToolbar
          searchable={entries.length + items.length > SERVICE_CONNECTION_SEARCH_THRESHOLD}
          query={query}
          onQuery={setQuery}
          view={view}
          onView={selectView}
          installedCount={checking ? null : installedCount}
        />
      ) : null}

      {agentApps.notice ? <AgentAppsNotice notice={agentApps.notice} /> : null}

      {chrome.showUnchecked ? (
        <SettingsCard testID="service-connections-unchecked">
          <SettingsRow label={t("serviceConnections.connected.unchecked")} />
        </SettingsCard>
      ) : null}

      {chrome.showPopular ? (
        <PopularRow entries={popular} onOpen={open} tools={toolList.access} />
      ) : null}

      <DirectoryGroups
        groups={groups}
        emptyText={chrome.emptyKey ? t(chrome.emptyKey) : null}
        collapsible={chrome.collapsible}
        onOpen={open}
        tools={toolList.access}
      />

      <ConnectedList items={shownItems} onManage={onManageOther ?? manage} />

      {selected && selection ? (
        <SelectedSheet
          entry={selected}
          surface={selection.surface}
          agentApps={agentApps}
          agentId={agentId}
          onClose={close}
          onShowAccount={showAccount}
          renderAccountSheet={renderAccountSheet}
          onShowTools={showSelectedTools}
          agentTools={agentTools}
        />
      ) : null}

      <ToolListSheet
        entry={toolList.entry}
        agentTools={agentTools}
        agentApps={agentApps}
        openSheet={selection}
        onOpenAgentApp={showAgent}
        onClose={toolList.close}
      />
    </>
  );
}

function ServiceConnectionsContent({
  serverId,
  view,
  onView,
  setup,
  discovery,
  agentId,
  initialConnectorId,
}: ServiceConnectionsViewProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const openConnections = useCallback(
    () => router.push(buildSettingsHostSectionRoute(serverId, "integrations")),
    [router, serverId],
  );
  const isCompact = useIsCompactFormFactor();
  const controlSize = isCompact ? "md" : "sm";
  const {
    connections,
    agentTools,
    isLoading,
    isError,
    isConnected,
    supported,
    canStartOAuthOnThisDevice,
    signInRoute,
    startingProviderId,
    attempt,
    startOAuth,
    saveClient: saveOAuthClient,
    saveAccessToken: saveOAuthAccessToken,
    reopenSignIn,
    disconnect,
    refresh,
  } = useServiceConnections(serverId);
  const tokenConnections = useIntegrationConnections(serverId);
  const agentApps = useAgentApps(serverId);
  const others = useConnectedItems(serverId);
  const all = useMemo(() => connections ?? [], [connections]);

  const saveToken = useCallback(
    async (connection: ServiceConnectionSummary, token: string) => {
      const provider = toIntegrationConnectionProvider(connection.providerId);
      if (!provider) throw new Error(t("settings.integrations.connection.updateHost"));
      await tokenConnections.save(provider, token);
      await refresh();
    },
    [refresh, t, tokenConnections],
  );

  const disconnectConnection = useCallback(
    async (connection: ServiceConnectionSummary) => {
      const confirmed = await confirmDialog({
        title: t("serviceConnections.disconnect.title", { service: connection.displayName }),
        message: t("serviceConnections.disconnect.message"),
        confirmLabel: t("serviceConnections.disconnect.confirm"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      });
      if (!confirmed) return;
      if (connection.authKind === "token") {
        const provider = toIntegrationConnectionProvider(connection.providerId);
        if (!provider) throw new Error(t("settings.integrations.connection.updateHost"));
        await tokenConnections.remove(provider);
        await refresh();
        return;
      }
      await disconnect(connection);
    },
    [disconnect, refresh, t, tokenConnections],
  );

  const saveClient = useCallback(
    async (connection: ServiceConnectionSummary, clientId: string, clientSecret: string) =>
      saveOAuthClient(
        connection.providerId,
        clientId,
        clientSecret.length > 0 ? clientSecret : undefined,
      ),
    [saveOAuthClient],
  );

  const saveAccessToken = useCallback(
    async (connection: ServiceConnectionSummary, accessToken: string) =>
      saveOAuthAccessToken(connection.providerId, accessToken),
    [saveOAuthAccessToken],
  );

  const handleRefresh = useCallback(() => {
    void refresh();
  }, [refresh]);

  // Called as a function so the sheet keeps its identity while this page re-renders.
  const renderAccountSheet = useCallback(
    ({ connection, onClose, help }: AccountSheetInput) => (
      <ConnectionSheet
        key={connection.providerId}
        connection={connection}
        attempt={attempt}
        startingProviderId={startingProviderId}
        onClose={onClose}
        onDisconnect={disconnectConnection}
        onStartOAuth={startOAuth}
        onReopenSignIn={reopenSignIn}
        onSaveToken={saveToken}
        onSaveClient={saveClient}
        onSaveAccessToken={saveAccessToken}
        tokenEditorAvailable={tokenConnections.supported}
        canStartOAuthOnThisDevice={canStartOAuthOnThisDevice}
        signInRoute={signInRoute}
        help={help}
      />
    ),
    [
      attempt,
      startingProviderId,
      disconnectConnection,
      startOAuth,
      reopenSignIn,
      saveToken,
      saveClient,
      saveAccessToken,
      tokenConnections.supported,
      canStartOAuthOnThisDevice,
      signInRoute,
    ],
  );

  // Why account connections are missing; the apps agents use are listed either way.
  let accountState: ReactNode = null;
  if (!supported) {
    accountState = (
      <SettingsSection title={t("serviceConnections.title")} heading={false}>
        <SettingsCard testID="service-connections-unsupported">
          <SettingsRow
            label={t("serviceConnections.unsupportedTitle")}
            hint={t("serviceConnections.unsupportedHint")}
            stackOnCompact
          />
        </SettingsCard>
      </SettingsSection>
    );
  } else if (isLoading) {
    accountState = (
      <SettingsSection title={t("serviceConnections.title")} heading={false}>
        <SettingsCard testID="service-connections-loading">
          <SettingsRow label={t("serviceConnections.loading")} />
        </SettingsCard>
      </SettingsSection>
    );
  } else if (isError || !isConnected) {
    accountState = (
      <SettingsSection title={t("serviceConnections.title")} heading={false}>
        <SettingsCard testID="service-connections-error">
          <SettingsRow
            label={t("serviceConnections.errorTitle")}
            hint={t("serviceConnections.errorHint")}
            stackOnCompact
          >
            <Button variant="outline" size={controlSize} onPress={handleRefresh}>
              {t("serviceConnections.refresh")}
            </Button>
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>
    );
  } else if (all.length === 0) {
    accountState = (
      <SettingsSection title={t("serviceConnections.title")} heading={false}>
        <SettingsCard testID="service-connections-empty">
          <SettingsRow
            label={t("serviceConnections.emptyTitle")}
            hint={t("serviceConnections.emptyHint")}
            stackOnCompact
          >
            <Button variant="outline" size={controlSize} onPress={handleRefresh}>
              {t("serviceConnections.refresh")}
            </Button>
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>
    );
  }

  const pages = useSettingsSubpageState(serverId);

  // Connected keeps only the notices that explain a missing answer.
  const accountNotice = view === "all" || isLoading || isError || !isConnected;

  return (
    <View testID="service-connections-page">
      {/* An open chat app page takes over; the rest stays mounted behind it. */}
      <SettingsSubpages navigation={pages} parentLabel={t("serviceConnections.title")}>
        <SettingsSubpageOverview>
          {accountNotice ? accountState : null}
          <AppDirectory
            view={view}
            onView={onView}
            sharedSearch={discovery?.query}
            onManageOther={discovery ? openConnections : undefined}
            agentId={agentId}
            initialConnectorId={initialConnectorId}
            connections={accountState ? NO_CONNECTIONS : all}
            agentApps={agentApps}
            renderAccountSheet={renderAccountSheet}
            others={others}
            agentTools={agentTools}
            accountChecking={supported && isLoading}
            accountUnchecked={supported && (isError || !isConnected)}
          />
        </SettingsSubpageOverview>

        {discovery ? null : (
          <AllOnly view={view}>
            <ChatAppsSection serverId={serverId} />

            <SettingsSubpageOverview>
              {accountState ? null : (
                <>
                  <SignInsSection key={`sign-ins-${serverId}`} serverId={serverId} />
                  <ApiKeysSection key={`api-keys-${serverId}`} serverId={serverId} />
                </>
              )}
              {setup}
            </SettingsSubpageOverview>
          </AllOnly>
        )}
      </SettingsSubpages>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  toolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[3],
    marginBottom: theme.spacing[4],
  },
  search: { flexGrow: 1, flexShrink: 1, minWidth: 220 },
  searchInput: {
    minWidth: 0,
    minHeight: 44,
    backgroundColor: theme.colors.surface1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  filters: {
    flexDirection: "row",
    flexWrap: "wrap",
    flexShrink: 1,
    maxWidth: "100%",
    gap: theme.spacing[2],
    marginLeft: "auto",
  },
  hidden: { display: "none" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: CARD_GRID_GAP },
  card: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  cardActive: { backgroundColor: theme.colors.surface2 },
  // Clear of the corner buttons, which sit over the card's top right.
  actionSpace: { height: 32 },
  cardCorner: { position: "absolute", top: theme.spacing[1], right: theme.spacing[1] },
  cardBody: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  cardName: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  cardDescription: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
  cardVendor: {
    color: theme.colors.foregroundExtraMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  cardTrailing: { alignItems: "flex-end", justifyContent: "flex-start" },
  addAffordance: {
    minWidth: 32,
    height: 32,
    paddingHorizontal: theme.spacing[2],
    alignItems: "center",
    justifyContent: "center",
  },
  addAffordanceCompact: {
    minWidth: 44,
    height: 44,
    paddingHorizontal: theme.spacing[2],
    alignItems: "center",
    justifyContent: "center",
  },
  cardAction: {
    color: theme.colors.accent,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  sheetBody: { gap: theme.spacing[3] },
  sheetIdentity: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  sheetIdentityText: { gap: theme.spacing[2], alignItems: "flex-start" },
  sheetCorner: { marginLeft: "auto", alignSelf: "flex-start" },
  sheetVendor: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
  },
  sheetTools: { gap: theme.spacing[6] },
  sheetDescription: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
  },
  sheetNote: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
  sheetError: {
    color: theme.colors.statusDanger,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  sheetFooter: { flexDirection: "row", justifyContent: "flex-end", gap: theme.spacing[2] },
  sheetGuide: { alignItems: "flex-start" },
  tokenForm: { gap: theme.spacing[3] },
  destructiveText: { color: theme.colors.destructive },
}));
