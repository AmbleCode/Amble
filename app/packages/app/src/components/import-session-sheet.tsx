// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useHostFeatureAvailability } from "@/runtime/host-features";
import React, { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, type PressableStateCallbackType, Text, View } from "react-native";
import {
  queryOptions,
  useIsFetching,
  useMutation,
  useQueries,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type {
  DaemonClient,
  FetchRecentProviderSessionEntry,
} from "@getpaseo/client/internal/daemon-client";
import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Inbox from "lucide-react-native/icons/inbox";
import Layers from "lucide-react-native/icons/layers";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import { SearchField } from "@/components/ui/search-field";
import { ImportSessionList } from "@/components/import-session-list";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Combobox, ComboboxItem, type ComboboxOption } from "@/components/ui/combobox";
import { useProviderIcon } from "@/components/provider-icons";
import {
  ImportSessionSources,
  type ConversationImportSource,
} from "@/components/import-session-sources";
import { AddAllChats } from "@/features/providers/provider-history";
import {
  archivedChatsQueryKey,
  type ArchivedChatsClient,
} from "@/features/navigation/archived-chats";
import { ImportSessionArchived } from "@/components/import-session-archived";
import { AgentIntakeForm, type AgentIntakeClient } from "@/features/agent-session/agent-intake";
import {
  ConversationHandoffForm,
  type ConversationHandoffClient,
  type ConversationHandoffFormProps,
  type HandoffTarget,
} from "@/features/conversations/conversation-handoff";
import {
  canOfferIntake,
  conversationCatalogStatus,
  conversationHandoffScopeKey,
  useImportScope,
} from "@/features/conversations/conversation-handoff";
import { useBulkSessionImport } from "@/features/conversations/conversation-handoff";
import { useTimeAgo } from "@/hooks/use-time-ago";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useHostProjects } from "@/projects/host-projects";
import { useHostFeature } from "@/runtime/host-features";
import { useHosts } from "@/runtime/host-runtime";
import { i18n } from "@/i18n/i18next";
import {
  aggregateSessionEntries,
  ALL_FILTER_VALUE,
  buildProviderLabelMap,
  type BulkImportRun,
  collectProviderErrorRows,
  computeEmptyState,
  type DirectoryProject,
  entrySelectionKey,
  formatDirectoryLabel,
  getPromptPreview,
  getSessionTitle,
  hasMoreSessions,
  nextPageLimit,
  PER_PROVIDER_LIMIT,
  previousPageLimit,
  type ProviderErrorRow,
  resolveDirectoryLabel,
  resolveImportingSessionKey,
  type SessionsListing,
  resolveImportTarget,
  resolveProvidersToFetch,
  requiresImportSessionsHostUpgrade,
  sumFilteredAlreadyImportedCount,
} from "@/components/import-session-sheet-view-model";

const IMPORT_SHEET_SNAP_POINTS = ["70%", "92%"];
const DISABLED_ACCESSIBILITY_STATE = { disabled: true };
/** Long enough that a typed word is one request, short enough to feel live. */
const SEARCH_DEBOUNCE_MS = 200;

type RecentProviderSessionsClient = Pick<
  DaemonClient,
  "fetchRecentProviderSessions" | "importAgent"
>;

type ImportedAgent = Awaited<ReturnType<RecentProviderSessionsClient["importAgent"]>>;

interface ImportSessionSheetProps {
  visible: boolean;
  client: RecentProviderSessionsClient | null;
  serverId: string | null;
  cwd?: string | null;
  workspaceId?: string | null;
  /** Each import gets a fresh workspace instead of joining the one open at its directory. */
  newWorkspace?: boolean;
  onClose: () => void;
  /** The agent belongs to the workspace the sheet was opened from; open it here. */
  onImportedAgent?: (agentId: string) => void;
  /** The agent belongs to its own workspace; open that workspace and navigate. */
  onImported?: (agent: ImportedAgent) => void;
  /** Existing deep links can open the individual-session browser directly. */
  initialSource?: ImportSheetSource;
  /** Host client for archived and hidden chats. Omit it to hide the Archived source. */
  archiveClient?: ArchivedChatsClient | null;
  /** Opens a chat chosen from Archived. Omit it to hide the Archived source. */
  onOpenArchived?: (agentId: string, workspaceId?: string) => void;
  /**
   * Full host client used by the link/message intake affordance. Kept separate
   * from `client` so the session-import surface stays narrow; the daemon client
   * already satisfies it.
   */
  intakeClient?: AgentIntakeClient | null;
  /** Consumer chat history starts a new session through the existing create owner. */
  conversationClient?: ConversationHandoffClient | null;
  /** Workspace origin remote, used to anchor a pasted forge link. */
  remoteUrl?: string | null;
  /** The chat open beside the sheet, which message search can quote into. */
  excerptTargetAgentId?: string | null;
}

/** `provider` lists individual sessions; `conversation` is file handoff. */
type ImportSheetSource = ConversationImportSource;

type SessionsQueryKey = ReadonlyArray<string | number | null>;

function buildSessionsQueryRoot(serverId: string | null, cwd: string | null) {
  return ["recent-provider-sessions", serverId, cwd] as const;
}

function buildSessionsQueryKey(input: {
  serverId: string | null;
  cwd: string | null;
  query: string;
  limit: number;
  provider?: string;
}): SessionsQueryKey {
  return [
    ...buildSessionsQueryRoot(input.serverId, input.cwd),
    input.query,
    input.limit,
    ...(input.provider === undefined ? [] : [input.provider]),
  ];
}

function buildSessionsQueriesConfig(args: {
  queryClient: QueryClient;
  providersToFetch: AgentProvider[] | null;
  visible: boolean;
  client: RecentProviderSessionsClient | null;
  serverId: string | null;
  cwd: string | null;
  query: string;
  limit: number;
  hostDisconnectedMessage?: string;
}) {
  const { queryClient, providersToFetch, visible, client, serverId, cwd, query, limit } = args;
  const { hostDisconnectedMessage } = args;
  if (providersToFetch === null) return [];
  const enabled = visible && Boolean(client);
  const previousLimit = previousPageLimit(limit);
  const defaultStaleTime = queryClient.getDefaultOptions().queries?.staleTime;
  return providersToFetch.map((provider) => {
    const queryKey = buildSessionsQueryKey({ serverId, cwd, query, limit, provider });
    return queryOptions({
      queryKey,
      enabled,
      // Let the user retry a failed listing without an automatic retry loop.
      retry: false,
      // An import can invalidate an inactive host. Refresh its listing when observed again.
      refetchOnMount: true,
      // While Load more fetches the next page, keep showing the page it grew from. React Query's
      // keepPreviousData cannot do this here: useQueries gives a changed key a new observer, which
      // has no previous data, so the rows would vanish and the list would remount at the top.
      placeholderData: () => {
        if (previousLimit === null) return undefined;
        const previous = queryClient.getQueryData<SessionsListing>(
          buildSessionsQueryKey({ serverId, cwd, query, limit: previousLimit, provider }),
        );
        return previous?.response ? { response: previous.response, requestError: null } : undefined;
      },
      // Refetch failed listings when the sheet reopens.
      staleTime: (listingQuery) => {
        if (listingQuery.state.data?.requestError != null) return 0;
        if (typeof defaultStaleTime !== "function") return defaultStaleTime ?? 0;
        const cachedQuery = queryClient.getQueryCache().get(listingQuery.queryHash);
        return cachedQuery ? defaultStaleTime(cachedQuery) : 0;
      },
      queryFn: async (): Promise<SessionsListing> => {
        try {
          if (!client) {
            throw new Error(
              hostDisconnectedMessage ?? i18n.t("workspace.terminal.hostDisconnected"),
            );
          }
          const response = await client.fetchRecentProviderSessions({
            ...(cwd ? { cwd } : {}),
            providers: [provider],
            limit,
            ...(query ? { query } : {}),
          });
          return { response, requestError: null };
        } catch (error) {
          // Cache the last outcome so a new fetch cannot clear the error row.
          return {
            response: queryClient.getQueryData<SessionsListing>(queryKey)?.response,
            requestError: error instanceof Error ? error.message : String(error),
          };
        }
      },
    });
  });
}

/** True from the first time something is shown until the sheet around it closes. */
function useKeptOpen(active: boolean, visible: boolean): boolean {
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (!visible) setOpened(false);
    else if (active) setOpened(true);
  }, [active, visible]);
  return active || (visible && opened);
}

function ConversationImportPanel({
  client,
  kept,
  ...props
}: Omit<ConversationHandoffFormProps, "client"> & {
  client?: ConversationHandoffClient | null;
  /** Opened in this visit of the sheet: stays mounted, hidden, behind the other sources. */
  kept: boolean;
}) {
  const { t } = useTranslation();
  if (!kept || client === undefined) return null;
  return (
    <View style={props.active ? styles.conversationPanel : styles.conversationHidden}>
      {/* Why web and app chats arrive as a file or text: Amble cannot read them itself. */}
      <Text style={styles.statusText} testID="import-session-web-chats-note">
        {t("importSession.webApps.chatgptUnavailable")}
      </Text>
      <Text style={styles.statusText}>{t("importSession.webApps.claudeUnavailable")}</Text>
      <ConversationHandoffForm {...props} client={client} />
    </View>
  );
}

function ImportSessionIntakeForm({
  open,
  canOpen,
  intakeClient,
  providers,
  providerLabels,
  cwd,
  workspaceId,
  remoteUrl,
  onCreated,
}: {
  open: boolean;
  canOpen: boolean;
  intakeClient: AgentIntakeClient | null | undefined;
  providers: readonly AgentProvider[] | null;
  providerLabels: ReadonlyMap<string, string>;
  cwd: string | null | undefined;
  workspaceId?: string | null;
  remoteUrl?: string | null;
  onCreated: (agentId: string) => void;
}) {
  if (!open || !canOpen) {
    return null;
  }
  return (
    <AgentIntakeForm
      client={intakeClient ?? null}
      providers={providers ?? []}
      providerLabels={providerLabels}
      cwd={cwd ?? null}
      workspaceId={workspaceId}
      remoteUrl={remoteUrl ?? null}
      onCreated={onCreated}
    />
  );
}

function IntakeHeaderAction({
  canOpen,
  isOpen,
  onToggle,
}: {
  canOpen: boolean;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const accessibilityState = useMemo(() => ({ expanded: isOpen }), [isOpen]);
  if (!canOpen) {
    return null;
  }
  return (
    <Button
      variant={isOpen ? "secondary" : "ghost"}
      size="sm"
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      testID="import-session-intake-toggle"
    >
      {t("importSession.fromLink")}
    </Button>
  );
}

interface SheetHeaderActionsProps {
  canOpenIntake: boolean;
  isIntakeOpen: boolean;
  onToggleIntake: () => void;
  showSelectToggle: boolean;
  isSelectionMode: boolean;
  isBulkRunning: boolean;
  onToggleSelectionMode: () => void;
  isRefreshing: boolean;
  onRefresh: () => void;
}

function SheetHeaderActions({
  canOpenIntake,
  isIntakeOpen,
  onToggleIntake,
  showSelectToggle,
  isSelectionMode,
  isBulkRunning,
  onToggleSelectionMode,
  isRefreshing,
  onRefresh,
}: SheetHeaderActionsProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.headerActions}>
      {showSelectToggle ? (
        <Button
          variant="ghost"
          size="sm"
          onPress={onToggleSelectionMode}
          disabled={isBulkRunning}
          testID="import-session-select-toggle"
        >
          {isSelectionMode ? t("common.actions.cancel") : t("common.actions.select")}
        </Button>
      ) : null}
      <IntakeHeaderAction canOpen={canOpenIntake} isOpen={isIntakeOpen} onToggle={onToggleIntake} />
      <RefreshAction isRefreshing={isRefreshing} disabled={isBulkRunning} onPress={onRefresh} />
    </View>
  );
}

function BulkSelectionBar({
  run,
  selectedCount,
  canSelectAllShown,
  onSelectAllShown,
  onClearSelection,
  onImportSelected,
  onRetryFailed,
  onStop,
  onDone,
}: {
  run: BulkImportRun | null;
  selectedCount: number;
  canSelectAllShown: boolean;
  onSelectAllShown: () => void;
  onClearSelection: () => void;
  onImportSelected: () => void;
  onRetryFailed: () => void;
  onStop: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();

  if (run?.status === "running") {
    return (
      <View style={styles.bulkBar} testID="import-session-bulk-running">
        <Text style={styles.statusText} testID="import-session-bulk-progress">
          {t("importSession.bulk.importing", { completed: run.completed, total: run.total })}
        </Text>
        <View style={styles.bulkActions}>
          <Button variant="ghost" size="sm" onPress={onStop} testID="import-session-bulk-stop">
            {t("importSession.bulk.stop")}
          </Button>
        </View>
      </View>
    );
  }

  if (run?.status === "finished") {
    const summaryParts = [
      t("importSession.bulk.finished", { imported: run.imported, total: run.total }),
    ];
    if (run.failures.length > 0) {
      summaryParts.push(t("importSession.bulk.failed", { count: run.failures.length }));
    }
    if (run.stopped) {
      summaryParts.push(t("importSession.bulk.stopped"));
    }
    return (
      <View style={styles.bulkBar} testID="import-session-bulk-finished">
        <Text style={styles.statusText} testID="import-session-bulk-summary">
          {summaryParts.join(" · ")}
        </Text>
        <View style={styles.bulkActions}>
          {run.failures.length > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              onPress={onRetryFailed}
              testID="import-session-bulk-retry"
            >
              {t("importSession.bulk.retryFailed", { count: run.failures.length })}
            </Button>
          ) : null}
          <Button variant="default" size="sm" onPress={onDone} testID="import-session-bulk-done">
            {t("importSession.bulk.done")}
          </Button>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.bulkBar} testID="import-session-bulk-bar">
      <Text style={styles.statusText} testID="import-session-bulk-selected">
        {t("importSession.bulk.selected", { count: selectedCount })}
      </Text>
      <View style={styles.bulkActions}>
        <Button
          variant="ghost"
          size="sm"
          onPress={onSelectAllShown}
          disabled={!canSelectAllShown}
          testID="import-session-bulk-select-all"
        >
          {t("importSession.bulk.selectAllShown")}
        </Button>
        {selectedCount > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            onPress={onClearSelection}
            testID="import-session-bulk-clear"
          >
            {t("importSession.bulk.clear")}
          </Button>
        ) : null}
        <Button
          variant="default"
          size="sm"
          onPress={onImportSelected}
          disabled={selectedCount === 0}
          testID="import-session-bulk-import"
        >
          {t("importSession.bulk.import", { count: selectedCount })}
        </Button>
      </View>
    </View>
  );
}

interface SheetStatusMessagesProps {
  isClientReady: boolean;
  isSnapshotUnsupported: boolean;
  hasNoImportableProviders: boolean;
  isLoadingSessions: boolean;
  hasRows: boolean;
  importErrored: boolean;
}

function SheetStatusMessages({
  isClientReady,
  isSnapshotUnsupported,
  hasNoImportableProviders,
  isLoadingSessions,
  hasRows,
  importErrored,
}: SheetStatusMessagesProps) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  if (!isClientReady) {
    return <Text style={styles.statusText}>{t("importSession.status.connectHost")}</Text>;
  }
  if (isSnapshotUnsupported) {
    return <Text style={styles.statusText}>{t("importSession.status.updateHost")}</Text>;
  }
  return (
    <>
      {hasNoImportableProviders ? (
        <Text style={styles.statusText}>{t("importSession.status.noProviders")}</Text>
      ) : null}
      {isLoadingSessions && !hasRows ? (
        <View style={styles.statusRow}>
          <LoadingSpinner color={theme.colors.foregroundMuted} />
          <Text style={styles.statusText}>{t("importSession.status.loading")}</Text>
        </View>
      ) : null}
      {importErrored ? (
        <Text style={styles.statusText}>{t("importSession.status.failedImport")}</Text>
      ) : null}
    </>
  );
}

function ProviderErrorBanner({
  rows,
  onRetry,
}: {
  rows: ReadonlyArray<ProviderErrorRow>;
  onRetry: (provider: string) => void;
}) {
  return (
    <View style={styles.errorBanner} testID="import-session-provider-errors">
      {rows.map((row) => (
        <ProviderErrorBannerRow key={row.provider} row={row} onRetry={onRetry} />
      ))}
    </View>
  );
}

function ProviderErrorBannerRow({
  row,
  onRetry,
}: {
  row: ProviderErrorRow;
  onRetry: (provider: string) => void;
}) {
  const { t } = useTranslation();
  const handleRetry = useCallback(() => onRetry(row.provider), [onRetry, row.provider]);
  return (
    <View style={styles.errorRow}>
      <View style={styles.errorContent}>
        <Text style={styles.errorText}>
          {t("importSession.status.failedProvider", { provider: row.label })}
        </Text>
        {row.message ? (
          <Text style={styles.errorDetail} selectable>
            {row.message}
          </Text>
        ) : null}
      </View>
      <Button
        variant="ghost"
        size="sm"
        onPress={handleRetry}
        loading={row.retrying}
        testID={`import-session-retry-${row.provider}`}
      >
        {t("common.actions.retry")}
      </Button>
    </View>
  );
}

function RefreshAction({
  isRefreshing,
  disabled,
  onPress,
}: {
  isRefreshing: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const pressableStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      styles.refreshButton,
      pressed && styles.refreshButtonPressed,
    ],
    [],
  );
  return (
    <Pressable
      onPress={onPress}
      disabled={isRefreshing || disabled}
      accessibilityLabel={t("importSession.actions.refresh")}
      accessibilityRole="button"
      testID="import-session-refresh"
      style={pressableStyle}
    >
      <View style={styles.refreshIconSlot}>
        {isRefreshing ? (
          <LoadingSpinner color={theme.colors.foregroundMuted} />
        ) : (
          <RotateCw size={16} color={theme.colors.foregroundMuted} />
        )}
      </View>
    </Pressable>
  );
}

function ScopeSubtitle({
  hostLabel,
  isScoped,
  onShowAll,
}: {
  hostLabel: string;
  isScoped: boolean;
  onShowAll: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.subtitleRow}>
      <Text style={styles.subtitleText} numberOfLines={1} testID="import-session-scope">
        {isScoped
          ? t("importSession.scope.workspace")
          : t("importSession.scope.host", { host: hostLabel })}
      </Text>
      {isScoped ? (
        <Button
          variant="ghost"
          size="sm"
          onPress={onShowAll}
          testID="import-session-show-all"
          style={styles.subtitleAction}
        >
          {t("importSession.actions.showAll")}
        </Button>
      ) : null}
    </View>
  );
}

function SheetEmptyState({ title }: { title: string }) {
  const { theme } = useUnistyles();
  return (
    <View style={styles.emptyState} testID="import-session-empty-state">
      <View style={styles.emptyStateIcon}>
        <Inbox size={theme.iconSize.lg} color={theme.colors.foregroundMuted} />
      </View>
      <Text style={styles.emptyStateTitle}>{title}</Text>
    </View>
  );
}

function ImportSessionSheetRow({
  serverId,
  entry,
  disabled,
  importing,
  selectionMode,
  selected,
  errorMessage,
  folder,
  onImportSession,
}: {
  serverId: string | null;
  entry: FetchRecentProviderSessionEntry;
  disabled: boolean;
  importing: boolean;
  /** Rows toggle a checkbox instead of importing immediately. */
  selectionMode: boolean;
  selected: boolean;
  /** Why a previous bulk import of this row failed. */
  errorMessage: string | null;
  /** The row's directory, shown only when rows can come from more than one. */
  folder: string | null;
  onImportSession: (entry: FetchRecentProviderSessionEntry) => void;
}) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const title = getSessionTitle(entry);
  const promptPreview = getPromptPreview(entry);
  const ProviderIcon = useProviderIcon(entry.providerId, serverId);
  const accessibilityState = useMemo(() => {
    if (selectionMode) {
      return disabled ? { checked: selected, disabled: true } : { checked: selected };
    }
    return disabled ? DISABLED_ACCESSIBILITY_STATE : undefined;
  }, [disabled, selected, selectionMode]);
  const handlePress = useCallback(() => {
    onImportSession(entry);
  }, [entry, onImportSession]);
  const pressableStyle = useCallback(
    ({ pressed, hovered = false }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.row,
      Boolean(hovered) && styles.rowHovered,
      selected && styles.rowSelected,
      pressed && styles.rowPressed,
    ],
    [selected],
  );

  return (
    <Pressable
      disabled={disabled}
      onPress={handlePress}
      accessibilityRole={selectionMode ? "checkbox" : "button"}
      accessibilityState={accessibilityState}
      style={pressableStyle}
      testID={`import-session-session-${entry.providerId}-${entry.providerHandleId}`}
    >
      {selectionMode ? (
        <View style={styles.rowCheckboxWrap}>
          <View style={[styles.checkbox, selected && styles.checkboxChecked]}>
            {selected ? (
              <Check size={12} color={theme.colors.accentForeground} strokeWidth={3} />
            ) : null}
          </View>
        </View>
      ) : null}
      <View style={styles.rowIconWrap}>
        <ProviderIcon size={theme.iconSize.md} color={theme.colors.foregroundMuted} />
      </View>
      <View style={styles.rowContent}>
        <View style={styles.rowHeader}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {title}
          </Text>
          {importing ? (
            <Text style={styles.rowMeta}>{t("importSession.row.importing")}</Text>
          ) : (
            <ImportSessionActivityTime date={entry.lastActivityAt} />
          )}
        </View>
        <Text style={styles.rowPreview} numberOfLines={2}>
          {promptPreview}
        </Text>
        {errorMessage ? (
          <Text
            style={styles.rowError}
            numberOfLines={2}
            testID={`import-session-row-error-${entry.providerId}-${entry.providerHandleId}`}
          >
            {errorMessage}
          </Text>
        ) : null}
        {folder ? (
          <Text
            style={styles.rowFolder}
            numberOfLines={1}
            testID={`import-session-row-folder-${entry.providerId}-${entry.providerHandleId}`}
          >
            {folder}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function ImportSessionActivityTime({ date }: { date: string }) {
  const label = useTimeAgo(new Date(date));
  return <Text style={styles.rowMeta}>{label}</Text>;
}

const getSessionRowKey = entrySelectionKey;

function hasListHeader(
  input: SheetStatusMessagesProps & {
    hasProviderErrors: boolean;
    isIntakeOpen: boolean;
    isSelectionMode: boolean;
    canAddAll: boolean;
  },
): boolean {
  return (
    input.canAddAll ||
    input.isIntakeOpen ||
    input.isSelectionMode ||
    !input.isClientReady ||
    input.isSnapshotUnsupported ||
    input.hasNoImportableProviders ||
    (input.isLoadingSessions && !input.hasRows) ||
    input.importErrored ||
    input.hasProviderErrors
  );
}

function SessionRows({
  visible,
  onClose,
  header,
  listHeader,
  listFooter,
  serverId,
  entries,
  disabled,
  importingSessionKey,
  selectionMode,
  selectedKeys,
  failureByKey,
  resolveFolder,
  onImportSession,
  alternateBody,
  children,
  keepsChildren,
}: {
  selectionMode: boolean;
  selectedKeys: ReadonlySet<string>;
  failureByKey: ReadonlyMap<string, string>;
  /** When set, replaces the individual-session list (apps history, archived chats). */
  alternateBody?: ReactNode;
  /** Stays mounted across source changes, so what was typed into it is still there. */
  children: ReactNode;
  keepsChildren: boolean;
  visible: boolean;
  onClose: () => void;
  header: SheetHeader;
  listHeader: ReactNode;
  listFooter: ReactNode;
  serverId: string | null;
  entries: ReadonlyArray<FetchRecentProviderSessionEntry>;
  disabled: boolean;
  importingSessionKey: string | null;
  resolveFolder: (entry: FetchRecentProviderSessionEntry) => string | null;
  onImportSession: (entry: FetchRecentProviderSessionEntry) => void;
}) {
  // Keep short results content-sized; only long lists need a bounded viewport.
  const virtualized =
    // Virtualizing swaps the sheet's scroll owner, which would remount the kept panel.
    alternateBody === undefined &&
    !keepsChildren &&
    ImportSessionList !== null &&
    entries.length > 8;
  const renderSessionRow = useCallback(
    (entry: FetchRecentProviderSessionEntry) => {
      const key = getSessionRowKey(entry);
      return (
        <ImportSessionSheetRow
          key={key}
          serverId={serverId}
          entry={entry}
          disabled={disabled}
          importing={importingSessionKey === key}
          selectionMode={selectionMode}
          selected={selectedKeys.has(key)}
          errorMessage={failureByKey.get(key) ?? null}
          folder={resolveFolder(entry)}
          onImportSession={onImportSession}
        />
      );
    },
    [
      serverId,
      disabled,
      importingSessionKey,
      selectionMode,
      selectedKeys,
      failureByKey,
      resolveFolder,
      onImportSession,
    ],
  );
  const renderItem = useCallback(
    (item: FetchRecentProviderSessionEntry) => (
      <View style={styles.listRow}>{renderSessionRow(item)}</View>
    ),
    [renderSessionRow],
  );
  const virtualHeader = useMemo(
    () => (listHeader ? <View style={styles.listHeader}>{listHeader}</View> : null),
    [listHeader],
  );
  const virtualFooter = useMemo(
    () => <View style={styles.listFooter}>{listFooter}</View>,
    [listFooter],
  );

  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={header}
      testID="import-session-sheet"
      desktopMaxWidth={560}
      desktopHeight={virtualized ? "85%" : undefined}
      snapPoints={IMPORT_SHEET_SNAP_POINTS}
      scrollable={!virtualized}
      contentStyle={virtualized ? styles.listBody : undefined}
    >
      {children}
      {alternateBody !== undefined ? (
        alternateBody
      ) : ImportSessionList && virtualized ? (
        <View style={styles.list}>
          <ImportSessionList
            data={entries}
            keyExtractor={getSessionRowKey}
            renderItem={renderItem}
            header={virtualHeader}
            footer={virtualFooter}
          />
        </View>
      ) : (
        <>
          {listHeader}
          {entries.length > 0 ? (
            <View style={styles.smallList}>{entries.map(renderSessionRow)}</View>
          ) : null}
          {listFooter}
        </>
      )}
    </AdaptiveModalSheet>
  );
}

/** The controls that stay under the title: the sources, then search beside the provider filter. */
function SheetControls({
  showArchived,
  showConversation,
  source,
  pending,
  onSourceChange,
  supportsSearch,
  searchInput,
  onSearchChange,
  showFilter,
  serverId,
  filterOptions,
  selectedProvider,
  onSelectProvider,
}: {
  showArchived: boolean;
  showConversation: boolean;
  source: ImportSheetSource;
  pending: boolean;
  onSourceChange: (source: ImportSheetSource) => void;
  supportsSearch: boolean;
  searchInput: string;
  onSearchChange: (value: string) => void;
  showFilter: boolean;
  serverId: string | null;
  filterOptions: ComboboxOption[];
  selectedProvider: string;
  onSelectProvider: (id: string) => void;
}) {
  const { t } = useTranslation();
  const showSources = showArchived || showConversation;
  const showProviderFilter = showFilter && source === "provider";
  if (!showSources && !supportsSearch && !showProviderFilter) return null;
  return (
    <View style={styles.controls}>
      {showSources ? (
        <ImportSessionSources
          enabled
          showArchived={showArchived}
          showConversation={showConversation}
          source={source}
          pending={pending}
          onChange={onSourceChange}
        />
      ) : null}
      {supportsSearch || showProviderFilter ? (
        <View style={styles.searchRow}>
          {supportsSearch ? (
            <SearchField
              // A source keeps its own words: the next one starts with an empty field.
              key={source}
              value={searchInput}
              onChangeText={onSearchChange}
              placeholder={t("importSession.searchPlaceholder")}
              clearAccessibilityLabel={t("importSession.bulk.clear")}
              size="md"
              fullWidth
              testID="import-session-search"
            />
          ) : null}
          {showProviderFilter ? (
            <ProviderFilter
              serverId={serverId}
              options={filterOptions}
              selected={selectedProvider}
              onSelect={onSelectProvider}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function ProviderFilterOption({
  serverId,
  option,
  selected,
  active,
  onPress,
}: {
  serverId: string | null;
  option: ComboboxOption;
  selected: boolean;
  active: boolean;
  onPress: () => void;
}) {
  const { theme } = useUnistyles();
  const ProviderIcon = useProviderIcon(option.id, serverId);
  const Icon = option.id === ALL_FILTER_VALUE ? Layers : ProviderIcon;
  const leadingSlot = useMemo(
    () => <Icon size={14} color={theme.colors.foregroundMuted} />,
    [Icon, theme.colors.foregroundMuted],
  );
  return (
    <ComboboxItem
      label={option.label}
      selected={selected}
      active={active}
      onPress={onPress}
      leadingSlot={leadingSlot}
    />
  );
}

function ProviderFilter({
  serverId,
  options,
  selected,
  onSelect,
}: {
  serverId: string | null;
  options: ComboboxOption[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const anchorRef = useRef<View>(null);
  const label =
    options.find((option) => option.id === selected)?.label ?? t("importSession.filters.all");
  const handleOpen = useCallback(() => setIsOpen(true), []);
  const triggerStyle = useCallback(
    ({ pressed, hovered = false }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.filterTrigger,
      Boolean(hovered) && styles.filterTriggerHovered,
      pressed && styles.filterTriggerPressed,
    ],
    [],
  );
  const handleSelect = useCallback(
    (id: string) => {
      onSelect(id);
      setIsOpen(false);
    },
    [onSelect],
  );
  const SelectedProviderIcon = useProviderIcon(selected, serverId);
  const renderOption = useCallback(
    (props: {
      option: ComboboxOption;
      selected: boolean;
      active: boolean;
      onPress: () => void;
    }) => <ProviderFilterOption serverId={serverId} {...props} />,
    [serverId],
  );
  return (
    <View ref={anchorRef} collapsable={false} style={styles.filterTriggerWrap}>
      <Pressable
        onPress={handleOpen}
        style={triggerStyle}
        testID="import-session-filter-trigger"
        accessibilityRole="button"
        accessibilityLabel={`Filter: ${label}`}
      >
        {selected === ALL_FILTER_VALUE ? (
          <Layers size={14} color={theme.colors.foregroundMuted} />
        ) : (
          <SelectedProviderIcon size={14} color={theme.colors.foregroundMuted} />
        )}
        <Text style={styles.filterTriggerText} numberOfLines={1}>
          {label}
        </Text>
        <ChevronDown size={14} color={theme.colors.foregroundMuted} />
      </Pressable>
      <Combobox
        options={options}
        value={selected}
        onSelect={handleSelect}
        renderOption={renderOption}
        searchable={false}
        title="Filter by provider"
        open={isOpen}
        onOpenChange={setIsOpen}
        anchorRef={anchorRef}
        desktopPlacement="bottom-start"
        desktopPreventInitialFlash
      />
    </View>
  );
}

export function ImportSessionSheet({
  visible,
  client,
  serverId,
  cwd,
  workspaceId,
  newWorkspace = false,
  onClose,
  onImportedAgent,
  onImported,
  initialSource = "provider",
  archiveClient = null,
  onOpenArchived,
  intakeClient,
  conversationClient,
  remoteUrl,
  excerptTargetAgentId,
}: ImportSessionSheetProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { generation: importGeneration, isCurrent: isCurrentImport } = useImportScope({
    visible,
    serverId,
    cwd,
    workspaceId,
    client,
  });
  const [isIntakeOpen, setIsIntakeOpen] = useState(false);

  // "Show all" widens a workspace-scoped sheet to the whole host. The sheet's own
  // `cwd` stays the scope it was opened with, because that is what decides where
  // an imported agent lands.
  const [isShowingAllDirectories, setIsShowingAllDirectories] = useState(false);
  const [source, setSource] = useState<ImportSheetSource>(initialSource);
  const [searchInput, setSearchInput] = useState("");
  const [selectedProvider, setSelectedProvider] = useState<string>(ALL_FILTER_VALUE);

  const scopeCwd = isShowingAllDirectories ? null : (cwd ?? null);
  const supportsProviderSearch = useHostFeature(serverId, "importSessionSearch");
  const supportsHistorySearch = useHostFeature(serverId, "agentHistorySearch");
  const supportsAutomaticImport = useHostFeature(serverId, "automaticSessionImport");
  const supportsSearch = {
    archived: supportsHistorySearch,
    provider: supportsProviderSearch,
    conversation: false,
  }[source];
  const query = useDebouncedValue(supportsSearch ? searchInput : "", SEARCH_DEBOUNCE_MS).trim();

  useEffect(() => {
    if (visible) return;
    setIsShowingAllDirectories(false);
    setIsIntakeOpen(false);
    setSource(initialSource);
    setSearchInput("");
  }, [visible, initialSource]);

  const [page, setPage] = useState({ cwd: scopeCwd, query, limit: PER_PROVIDER_LIMIT });
  let pageLimit = page.limit;
  const pageScopeChanged = page.cwd !== scopeCwd || page.query !== query;
  // Reset before React Query observes the new scope. An effect starts a request
  // at the previous scope's larger limit before resetting it to page one.
  if (pageScopeChanged) {
    pageLimit = PER_PROVIDER_LIMIT;
    setPage({ cwd: scopeCwd, query, limit: PER_PROVIDER_LIMIT });
  }

  const { entries: snapshotEntries, supportsSnapshot } = useProvidersSnapshot(serverId, {
    cwd: scopeCwd,
    enabled: visible,
  });
  const supportsWorkspaceTarget = useHostFeature(serverId, "importSessionWorkspaceTarget");
  const hostAnswered = useHostFeatureAvailability(serverId, "providersSnapshot") !== null;
  const requiresHostUpgrade =
    hostAnswered &&
    requiresImportSessionsHostUpgrade({ supportsSnapshot, workspaceId, supportsWorkspaceTarget });

  const providersToFetch = useMemo(
    () => (requiresHostUpgrade ? null : resolveProvidersToFetch(supportsSnapshot, snapshotEntries)),
    [requiresHostUpgrade, supportsSnapshot, snapshotEntries],
  );

  const providerLabelById = useMemo(
    () => buildProviderLabelMap(snapshotEntries),
    [snapshotEntries],
  );

  // The link/message intake needs a checkout to anchor references to and at
  // least one enabled provider to create an ordinary task with. Until the host
  // snapshot confirms both, the affordance stays hidden rather than offering a
  // create that cannot succeed.
  const canOpenIntake = canOfferIntake({ intakeClient, cwd, providers: providersToFetch });
  const handleToggleIntake = useCallback(() => setIsIntakeOpen((open) => !open), []);
  // Intake creates into the sheet's own workspace, so it retargets exactly like a
  // scoped session import: close the sheet, then open the new agent here.
  const handleIntakeCreated = useCallback(
    (agentId: string) => {
      onClose();
      if (onImportedAgent) {
        onImportedAgent(agentId);
      }
    },
    [onClose, onImportedAgent],
  );

  const sessionsQueryRoot = useMemo(
    () => buildSessionsQueryRoot(serverId, scopeCwd),
    [serverId, scopeCwd],
  );

  const queriesConfig = useMemo(
    () =>
      buildSessionsQueriesConfig({
        queryClient,
        providersToFetch,
        visible: visible && source === "provider",
        client,
        serverId,
        cwd: scopeCwd,
        query,
        limit: pageLimit,
        hostDisconnectedMessage: t("workspace.terminal.hostDisconnected"),
      }),
    [
      queryClient,
      providersToFetch,
      visible,
      source,
      client,
      serverId,
      scopeCwd,
      query,
      pageLimit,
      t,
    ],
  );

  const queries = useQueries({ queries: queriesConfig });

  const aggregatedEntries = useMemo(() => aggregateSessionEntries(queries), [queries]);
  const totalAlreadyImportedCount = useMemo(
    () => sumFilteredAlreadyImportedCount(queries),
    [queries],
  );

  const filterProviders = useMemo(() => [...(providersToFetch ?? [])].sort(), [providersToFetch]);
  useEffect(() => {
    if (
      !visible ||
      (selectedProvider !== ALL_FILTER_VALUE && !filterProviders.includes(selectedProvider))
    ) {
      setSelectedProvider(ALL_FILTER_VALUE);
    }
  }, [visible, filterProviders, selectedProvider]);

  const visibleEntries = useMemo(() => {
    if (selectedProvider === ALL_FILTER_VALUE) return aggregatedEntries;
    return aggregatedEntries.filter((entry) => entry.providerId === selectedProvider);
  }, [aggregatedEntries, selectedProvider]);

  const projectServerIds = useMemo(() => (serverId ? [serverId] : []), [serverId]);
  const hostProjects = useHostProjects(projectServerIds);
  const directoryProjects = useMemo<DirectoryProject[]>(
    () =>
      hostProjects.map((project) => ({
        rootPath: project.iconWorkingDir,
        name: project.projectName,
      })),
    [hostProjects],
  );

  const handoffTargets = useMemo<HandoffTarget[]>(() => {
    if (cwd)
      return [
        {
          cwd,
          label: formatDirectoryLabel(resolveDirectoryLabel(cwd, directoryProjects)),
          ...(workspaceId ? { workspaceId } : {}),
        },
      ];
    const seen = new Set<string>();
    return directoryProjects.flatMap((project) => {
      if (!project.rootPath || seen.has(project.rootPath)) return [];
      seen.add(project.rootPath);
      return [{ cwd: project.rootPath, label: project.name }];
    });
  }, [cwd, directoryProjects, workspaceId]);
  const handleConversationCreated = useCallback(
    (agent: ImportedAgent) => {
      onClose();
      if (cwd && onImportedAgent) onImportedAgent(agent.id);
      else onImported?.(agent);
    },
    [cwd, onClose, onImported, onImportedAgent],
  );

  // A scoped sheet only lists one directory, so naming it on every row is noise.
  const showRowFolders = scopeCwd === null;
  const resolveFolder = useCallback(
    (entry: FetchRecentProviderSessionEntry) =>
      showRowFolders
        ? formatDirectoryLabel(resolveDirectoryLabel(entry.cwd, directoryProjects))
        : null,
    [showRowFolders, directoryProjects],
  );

  const filterComboboxOptions = useMemo<ComboboxOption[]>(
    () => [
      { id: ALL_FILTER_VALUE, label: t("importSession.filters.all") },
      ...filterProviders.map((provider) => ({
        id: provider,
        label: providerLabelById.get(provider) ?? provider,
      })),
    ],
    [filterProviders, providerLabelById, t],
  );

  const performImport = useCallback(
    async (entry: FetchRecentProviderSessionEntry) => {
      if (!isCurrentImport(importGeneration))
        throw new Error(t("workspace.terminal.hostDisconnected"));
      if (!client) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      if (!entry.cwd) {
        throw new Error("Session is missing a working directory");
      }
      const target = resolveImportTarget({
        entryCwd: entry.cwd,
        workspaceCwd: cwd,
        workspaceId,
        isScopedListing: scopeCwd !== null,
        newWorkspace,
      });
      const agent = await client.importAgent({
        providerId: entry.providerId,
        providerHandleId: entry.providerHandleId,
        cwd: entry.cwd,
        ...(target.workspaceId ? { workspaceId: target.workspaceId } : {}),
        ...(target.newWorkspace ? { newWorkspace: true } : {}),
      });
      return { agent, target, generation: importGeneration, queryRoot: sessionsQueryRoot };
    },
    [
      client,
      cwd,
      scopeCwd,
      t,
      workspaceId,
      newWorkspace,
      importGeneration,
      isCurrentImport,
      sessionsQueryRoot,
    ],
  );

  const importMutation = useMutation({
    mutationFn: performImport,
    onSuccess: ({ agent, target, generation, queryRoot }) => {
      void queryClient.invalidateQueries({ queryKey: queryRoot, refetchType: "none" });
      if (!isCurrentImport(generation)) return;
      onClose();
      if (target.crossWorkspace) {
        onImported?.(agent);
      } else {
        onImportedAgent?.(agent.id);
      }
    },
  });
  const { reset: resetImportMutation } = importMutation;
  useEffect(() => resetImportMutation(), [importGeneration, resetImportMutation]);

  const handleBatchFinished = useCallback(() => {
    // Imported rows drop out of the listing on refetch, so the list is left
    // showing only what still needs an import.
    void queryClient.invalidateQueries({ queryKey: sessionsQueryRoot });
  }, [queryClient, sessionsQueryRoot]);

  const {
    isSelectionMode,
    run: bulkRun,
    selectedCount,
    selectedKeys,
    failureByKey,
    toggleSelectionMode,
    toggleEntry,
    selectAll,
    clearSelection,
    importSelected,
    retryFailed,
    stop: stopBulk,
    reset: resetBulk,
  } = useBulkSessionImport({
    visible,
    scopeGeneration: importGeneration,
    importEntry: performImport,
    onBatchFinished: handleBatchFinished,
  });

  const importingSessionKey = resolveImportingSessionKey(
    bulkRun,
    importMutation.isPending ? importMutation.variables : undefined,
  );
  const isBulkRunning = bulkRun?.status === "running";

  const handleToggleSelectionMode = useCallback(() => {
    if (!isSelectionMode) {
      setIsIntakeOpen(false);
    }
    toggleSelectionMode();
  }, [isSelectionMode, toggleSelectionMode]);

  const handleSelectAllShown = useCallback(() => {
    selectAll(visibleEntries);
  }, [selectAll, visibleEntries]);

  const handleImportSession = useCallback(
    (entry: FetchRecentProviderSessionEntry) => {
      if (isSelectionMode) {
        toggleEntry(entry);
        return;
      }
      importMutation.mutate(entry);
    },
    [importMutation, isSelectionMode, toggleEntry],
  );

  const providerErrorRows = useMemo(
    () => collectProviderErrorRows(providersToFetch, queries, providerLabelById),
    [queries, providersToFetch, providerLabelById],
  );

  // Every query settles, errors included, so this stops turning (#2512).
  const archivedFetching = useIsFetching({ queryKey: archivedChatsQueryKey(serverId) });
  const isRefreshing = {
    archived: archivedFetching > 0,
    provider: queries.some((providerQuery) => providerQuery.isFetching),
    conversation: false,
  }[source];

  const handleRefresh = useCallback(() => {
    if (source === "archived") {
      void queryClient.invalidateQueries({ queryKey: archivedChatsQueryKey(serverId) });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: sessionsQueryRoot });
  }, [queryClient, serverId, sessionsQueryRoot, source]);

  const handleRetryProvider = useCallback(
    (provider: string) => {
      void queryClient.refetchQueries({
        queryKey: buildSessionsQueryKey({
          serverId,
          cwd: scopeCwd,
          query,
          limit: pageLimit,
          provider,
        }),
      });
    },
    [pageLimit, query, queryClient, scopeCwd, serverId],
  );

  const handleShowAll = useCallback(() => setIsShowingAllDirectories(true), []);
  const handleLoadMore = useCallback(() => {
    setPage((current) => ({ ...current, limit: nextPageLimit(current.limit) }));
  }, []);

  const hosts = useHosts();
  const hostLabel = useMemo(
    () => hosts.find((host) => host.serverId === serverId)?.label ?? serverId ?? "",
    [hosts, serverId],
  );

  const isSnapshotUnsupported = requiresHostUpgrade;
  const isWaitingForSnapshot = supportsSnapshot && snapshotEntries === undefined;
  const hasNoImportableProviders = providersToFetch !== null && providersToFetch.length === 0;
  const isQueryingProviders = queries.length > 0;
  const isLoadingSessions =
    isWaitingForSnapshot ||
    (isQueryingProviders &&
      queries.some((providerQuery) => providerQuery.isLoading || providerQuery.isPending));
  const allQueriesErrored =
    isQueryingProviders &&
    queries.every((providerQuery) => providerQuery.data?.requestError != null);
  const allQueriesSettled =
    isQueryingProviders &&
    queries.every((providerQuery) => !providerQuery.isLoading && !providerQuery.isPending);
  const { showEmptyState, emptyStateTitle } = computeEmptyState({
    isLoadingSessions,
    allQueriesErrored,
    isQueryingProviders,
    allQueriesSettled,
    selectedProvider,
    hasQuery: query.length > 0,
    aggregatedCount: aggregatedEntries.length,
    visibleCount: visibleEntries.length,
    totalAlreadyImportedCount,
    providerLabelById,
  });
  const showFilter = filterProviders.length > 1;
  // "Add all" works on one provider: the chosen one, or the only one there is.
  const addAllProvider =
    selectedProvider !== ALL_FILTER_VALUE
      ? selectedProvider
      : filterProviders.length === 1
        ? filterProviders[0]
        : undefined;
  const addAll = useMemo(
    () =>
      addAllProvider && client && supportsAutomaticImport && !requiresHostUpgrade
        ? {
            client,
            provider: {
              provider: addAllProvider,
              label: providerLabelById.get(addAllProvider) ?? addAllProvider,
            },
          }
        : null,
    [addAllProvider, client, supportsAutomaticImport, requiresHostUpgrade, providerLabelById],
  );
  const handleAllAdded = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: sessionsQueryRoot }),
    [queryClient, sessionsQueryRoot],
  );
  const showLoadMore = hasMoreSessions(queries, pageLimit);
  const showListHeader = hasListHeader({
    isClientReady: Boolean(client),
    isSnapshotUnsupported,
    hasNoImportableProviders,
    isLoadingSessions,
    hasRows: visibleEntries.length > 0,
    importErrored: importMutation.isError,
    hasProviderErrors: providerErrorRows.length > 0,
    isIntakeOpen: isIntakeOpen && canOpenIntake,
    isSelectionMode,
    canAddAll: addAll !== null,
  });
  const listHeader = useMemo(
    () =>
      showListHeader ? (
        <View style={styles.listHeaderContent}>
          {addAll && !isSelectionMode ? (
            <AddAllChats
              key={`${serverId}:${addAll.provider.provider}`}
              client={addAll.client}
              provider={addAll.provider}
              onAdded={handleAllAdded}
            />
          ) : null}
          <ImportSessionIntakeForm
            open={isIntakeOpen}
            canOpen={canOpenIntake}
            intakeClient={intakeClient}
            providers={providersToFetch}
            providerLabels={providerLabelById}
            cwd={cwd}
            workspaceId={workspaceId}
            remoteUrl={remoteUrl}
            onCreated={handleIntakeCreated}
          />
          <SheetStatusMessages
            isClientReady={Boolean(client)}
            isSnapshotUnsupported={isSnapshotUnsupported}
            hasNoImportableProviders={hasNoImportableProviders}
            isLoadingSessions={isLoadingSessions}
            hasRows={visibleEntries.length > 0}
            importErrored={importMutation.isError}
          />
          {isSelectionMode ? (
            <BulkSelectionBar
              run={bulkRun}
              selectedCount={selectedCount}
              canSelectAllShown={visibleEntries.length > 0}
              onSelectAllShown={handleSelectAllShown}
              onClearSelection={clearSelection}
              onImportSelected={importSelected}
              onRetryFailed={retryFailed}
              onStop={stopBulk}
              onDone={onClose}
            />
          ) : null}
          {providerErrorRows.length > 0 ? (
            <ProviderErrorBanner rows={providerErrorRows} onRetry={handleRetryProvider} />
          ) : null}
        </View>
      ) : null,
    [
      showListHeader,
      addAll,
      handleAllAdded,
      serverId,
      client,
      isSnapshotUnsupported,
      hasNoImportableProviders,
      isLoadingSessions,
      visibleEntries.length,
      importMutation.isError,
      providerErrorRows,
      handleRetryProvider,
      isIntakeOpen,
      canOpenIntake,
      intakeClient,
      providersToFetch,
      providerLabelById,
      cwd,
      workspaceId,
      remoteUrl,
      handleIntakeCreated,
      isSelectionMode,
      bulkRun,
      selectedCount,
      handleSelectAllShown,
      clearSelection,
      importSelected,
      retryFailed,
      stopBulk,
      onClose,
    ],
  );
  const listFooter = useMemo(
    () => (
      <>
        {showLoadMore ? (
          <View style={styles.footer}>
            <Button
              variant="ghost"
              onPress={handleLoadMore}
              disabled={isRefreshing}
              testID="import-session-load-more"
            >
              {t("importSession.actions.loadMore")}
            </Button>
          </View>
        ) : null}
        {showEmptyState ? <SheetEmptyState title={emptyStateTitle} /> : null}
      </>
    ),
    [showLoadMore, handleLoadMore, isRefreshing, t, showEmptyState, emptyStateTitle],
  );
  const handoffProviders = useMemo(
    () =>
      (providersToFetch ?? []).map((provider) => ({
        provider,
        label: providerLabelById.get(provider) ?? provider,
      })),
    [providersToFetch, providerLabelById],
  );
  const handleSourceChange = useCallback(
    (next: ConversationImportSource) => {
      setSource(next);
      setSearchInput("");
      resetBulk();
    },
    [resetBulk],
  );
  const showConversation = conversationClient !== undefined;

  const showArchived = Boolean(onOpenArchived && archiveClient);
  const scopeKey = conversationHandoffScopeKey(serverId, cwd, workspaceId);
  const keepsConversation = useKeptOpen(source === "conversation", visible);
  let alternateBody: ReactNode | undefined;
  if (source === "conversation") {
    alternateBody = null;
  } else if (source === "archived") {
    alternateBody = (
      <ImportSessionArchived
        client={archiveClient}
        serverId={serverId}
        workspaceId={isShowingAllDirectories ? null : workspaceId}
        cwd={scopeCwd}
        search={query}
        supportsSearch={supportsHistorySearch}
        onOpen={onOpenArchived}
        onClose={onClose}
        excerptTargetAgentId={excerptTargetAgentId}
      />
    );
  }
  const headerControls = useMemo(
    () => (
      <SheetControls
        showArchived={showArchived}
        showConversation={showConversation}
        source={source}
        pending={importMutation.isPending}
        onSourceChange={handleSourceChange}
        supportsSearch={supportsSearch}
        searchInput={searchInput}
        onSearchChange={setSearchInput}
        showFilter={showFilter}
        serverId={serverId}
        filterOptions={filterComboboxOptions}
        selectedProvider={selectedProvider}
        onSelectProvider={setSelectedProvider}
      />
    ),
    [
      showArchived,
      showConversation,
      source,
      importMutation.isPending,
      handleSourceChange,
      supportsSearch,
      searchInput,
      showFilter,
      serverId,
      filterComboboxOptions,
      selectedProvider,
    ],
  );
  const header = useMemo<SheetHeader>(
    () => ({
      title: t("importSession.title"),
      subtitle: (
        <ScopeSubtitle
          hostLabel={hostLabel}
          isScoped={scopeCwd !== null}
          onShowAll={handleShowAll}
        />
      ),
      below: headerControls,
      actions:
        source === "conversation" ? undefined : (
          <SheetHeaderActions
            canOpenIntake={canOpenIntake && source === "provider" && !isSelectionMode}
            isIntakeOpen={isIntakeOpen}
            onToggleIntake={handleToggleIntake}
            showSelectToggle={source === "provider" && visibleEntries.length > 0}
            isSelectionMode={isSelectionMode}
            isBulkRunning={isBulkRunning}
            onToggleSelectionMode={handleToggleSelectionMode}
            isRefreshing={isRefreshing}
            onRefresh={handleRefresh}
          />
        ),
    }),
    [
      canOpenIntake,
      handleRefresh,
      handleShowAll,
      handleToggleIntake,
      handleToggleSelectionMode,
      hostLabel,
      isBulkRunning,
      isIntakeOpen,
      isRefreshing,
      isSelectionMode,
      scopeCwd,
      source,
      headerControls,
      t,
      visibleEntries.length,
    ],
  );

  return (
    <SessionRows
      visible={visible}
      onClose={onClose}
      header={header}
      listHeader={listHeader}
      listFooter={listFooter}
      serverId={serverId}
      entries={visibleEntries}
      disabled={importMutation.isPending || isBulkRunning}
      importingSessionKey={importingSessionKey}
      selectionMode={isSelectionMode}
      selectedKeys={selectedKeys}
      failureByKey={failureByKey}
      resolveFolder={resolveFolder}
      onImportSession={handleImportSession}
      alternateBody={alternateBody}
      keepsChildren={keepsConversation}
    >
      <ConversationImportPanel
        kept={keepsConversation}
        visible={visible}
        active={source === "conversation"}
        scopeKey={scopeKey}
        client={conversationClient}
        providers={handoffProviders}
        catalogStatus={conversationCatalogStatus(
          requiresHostUpgrade,
          snapshotEntries === undefined,
        )}
        targets={handoffTargets}
        onCreated={handleConversationCreated}
      />
    </SessionRows>
  );
}

const styles = StyleSheet.create((theme) => ({
  subtitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minWidth: 0,
  },
  subtitleText: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  subtitleAction: {
    marginHorizontal: -theme.spacing[2],
  },
  controls: {
    gap: theme.spacing[3],
    paddingBottom: theme.spacing[4],
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: theme.spacing[2],
  },
  // Without a search field the filter still keeps the left edge.
  filterTriggerWrap: {
    maxWidth: "45%",
  },
  filterTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    minHeight: CONTROL_HEIGHTS.md,
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  filterTriggerHovered: {
    backgroundColor: theme.colors.surface2,
  },
  filterTriggerPressed: {
    backgroundColor: theme.colors.surface3,
  },
  filterTriggerText: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  listBody: {
    gap: 0,
  },
  list: {
    flex: 1,
    minHeight: 0,
    marginHorizontal: -theme.spacing[2],
  },
  listHeader: {
    marginHorizontal: theme.spacing[2],
    paddingBottom: theme.spacing[4],
  },
  listHeaderContent: {
    gap: theme.spacing[4],
  },
  smallList: {
    gap: theme.spacing[1],
  },
  listFooter: {
    marginHorizontal: theme.spacing[2],
  },
  listRow: {
    marginHorizontal: theme.spacing[2],
    paddingBottom: theme.spacing[1],
  },
  footer: {
    paddingTop: theme.spacing[2],
    alignItems: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    marginHorizontal: -theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  bulkBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    marginBottom: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  bulkActions: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    gap: theme.spacing[1],
  },
  rowSelected: {
    backgroundColor: theme.colors.surface1,
  },
  rowCheckboxWrap: {
    width: theme.iconSize.md,
    paddingTop: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  checkbox: {
    width: 16,
    height: 16,
    borderRadius: 4,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxChecked: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  rowError: {
    color: theme.colors.palette.red[300],
    fontSize: theme.fontSize.sm,
  },
  rowHovered: {
    backgroundColor: theme.colors.surfaceHover,
  },
  rowPressed: {
    backgroundColor: theme.colors.surfaceSelected,
  },
  rowIconWrap: {
    width: theme.iconSize.md,
    paddingTop: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  rowContent: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[1],
  },
  rowHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  rowTitle: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  rowMeta: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  rowPreview: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: 20,
  },
  rowFolder: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
  },
  // Spaced like the sheet's other content, which this view stands in for.
  conversationPanel: {
    gap: theme.spacing[4],
  },
  conversationHidden: {
    display: "none",
  },
  statusText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  errorBanner: {
    marginBottom: theme.spacing[2],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing[1],
    paddingHorizontal: theme.spacing[3],
  },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[1],
  },
  errorContent: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[1],
  },
  errorText: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.palette.red[300],
    fontSize: theme.fontSize.sm,
  },
  errorDetail: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[8],
    paddingHorizontal: theme.spacing[4],
  },
  emptyStateIcon: {
    opacity: 0.6,
    marginBottom: theme.spacing[1],
  },
  emptyStateTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  refreshButton: {
    padding: theme.spacing[2],
    marginRight: theme.spacing[1],
    borderRadius: theme.borderRadius.lg,
  },
  refreshButtonPressed: {
    backgroundColor: theme.colors.surface2,
  },
  refreshIconSlot: {
    width: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
  },
}));
