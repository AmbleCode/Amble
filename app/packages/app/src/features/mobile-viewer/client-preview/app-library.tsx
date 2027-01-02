import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { useTranslation } from "react-i18next";
import type { SharedInventoryProps } from "./shared-inventory";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import MoreVertical from "lucide-react-native/icons/ellipsis-vertical";
import Plus from "lucide-react-native/icons/plus";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import Server from "lucide-react-native/icons/server";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import { ScreenTitle } from "@/components/headers/screen-title";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ClientPreviewBridge } from "./contracts";
import {
  APP_LIBRARY_CONTENT_MAX_WIDTH,
  APP_LIBRARY_FOCUSED_MAX_WIDTH,
  APP_LIBRARY_GAP,
  APP_LIBRARY_RECENTS_MAX,
  appLibraryTileWidth,
  type AppLibraryTier,
  resolveAppLibraryLayout,
} from "./app-library-layout";
import {
  orderAppLibraryConnections,
  useAppLibraryPins,
  useAppLibraryRecents,
} from "./app-library-pins";
import { SharedAppTile } from "./shared-app-tile";
import { SharedAppAboutSheet } from "./shared-app-about-sheet";
import type { Theme } from "@/styles/theme";
import { canForgetSavedApp } from "./forget-saved-app";
import { BlockedSendersSection } from "./blocked-senders-section";

type Connection = Awaited<ReturnType<ClientPreviewBridge["connections"]>>[number];
type TileRenderer = (
  connection: Connection,
  options?: { iconSize?: number; width?: number },
  focus?: TileFocus,
) => ReactElement;

/** The roving-tabindex and node handle one grid cell needs from the library. */
interface TileFocus {
  tabIndex: number;
  onFocused(): void;
  setNode(node: unknown): void;
  onKeyDown(event: KeyboardEvent): void;
}

const ThemedMoreVertical = withUnistyles(MoreVertical);
const ThemedRefreshCw = withUnistyles(RefreshCw);
const ThemedPlus = withUnistyles(Plus);
const ThemedServer = withUnistyles(Server);

const mutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const foregroundMapping = (theme: Theme) => ({ color: theme.colors.foreground });

// Leading slots are elements, so they are built once rather than inline in the prop.
// `Plus` and `Server` are the app's own marks for adding a computer and for the computer
// list, so the menu's two connection actions match the host picker they lead to.
const refreshLeadingIcon = <ThemedRefreshCw size={14} uniProps={mutedMapping} />;
const inviteLeadingIcon = <ThemedPlus size={14} uniProps={mutedMapping} />;
const manageLeadingIcon = <ThemedServer size={14} uniProps={mutedMapping} />;

function optionsKebabStyle({ hovered }: { hovered?: boolean }) {
  return [styles.kebab, hovered && styles.kebabHovered];
}

function renderOptionsKebabIcon({ hovered }: { hovered?: boolean }) {
  return <ThemedMoreVertical size={16} uniProps={hovered ? foregroundMapping : mutedMapping} />;
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    rows.push(items.slice(index, index + size));
  }
  return rows;
}

export interface SharedPageSlot {
  title: string;
  renderReceived(props: SharedInventoryProps): ReactNode;
  outgoing: ReactNode;
}

/**
 * The saved app library, presented as a launcher.
 *
 * It is presentation of saved grants only: this list neither probes nor claims that a host is
 * online, and it never changes a grant. Its shape follows the number of saved apps
 * (`app-library-layout.ts`) and its order follows the local pin and recents preferences.
 */
export function AppLibrary({
  connections,
  busy,
  error,
  onOpen,
  onRefresh,
  onManage,
  onBackToProjects,
  onScanInvitation,
  openEnabled = true,
  unavailableMessage,
  connectionsLoading,
  connectionsFailed,
  afterLibrary,
  onAddComputer,
  onForget,
  forgettingId,
  forgetError,
  shared,
}: {
  connections: Connection[];
  busy: boolean;
  error: string | null;
  onOpen(id: string): void | Promise<void>;
  onRefresh(): void;
  onManage?: () => void;
  /** Present only when this device also develops projects, so a viewer-only device has none. */
  onBackToProjects?: () => void;
  /** Scans an invitation instead of pasting one. Changes the empty state's primary action. */
  onScanInvitation?: () => void;
  openEnabled?: boolean;
  unavailableMessage?: string;
  connectionsLoading?: boolean;
  connectionsFailed?: boolean;
  afterLibrary?: ReactNode;
  onAddComputer?: () => void;
  onForget?: (connectionId: string) => void | Promise<void>;
  forgettingId?: string | null;
  forgetError?: string | null;
  /** Supplies the Shared page views while keeping app viewer actions here. */
  shared?: SharedPageSlot;
}) {
  const [query, setQuery] = useState("");
  const [width, setWidth] = useState(0);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [aboutId, setAboutId] = useState<string | null>(null);
  const aboutApp = connections.find((connection) => connection.connectionId === aboutId);
  const isCompact = useIsCompactFormFactor();
  const pinnedConnectionIds = useAppLibraryPins((state) => state.pinnedConnectionIds);
  const togglePin = useAppLibraryPins((state) => state.toggle);
  const lastOpenedAt = useAppLibraryRecents((state) => state.lastOpenedAt);
  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    setWidth(event.nativeEvent.layout.width);
  }, []);
  const ordered = useMemo(
    () => orderAppLibraryConnections({ connections, pinnedConnectionIds, lastOpenedAt }),
    [connections, lastOpenedAt, pinnedConnectionIds],
  );
  const layout = useMemo(() => {
    const resolved = resolveAppLibraryLayout(connections.length, {
      width,
      gap: APP_LIBRARY_GAP,
      isCompact,
      hasRecents: Object.keys(lastOpenedAt).length > 0,
    });
    // Removing a saved app must not strand a search draft behind a lower app-count tier.
    return query.length > 0 && resolved.tier !== "empty"
      ? { ...resolved, tier: "browsable" as const, showSearch: true }
      : resolved;
  }, [connections.length, isCompact, lastOpenedAt, query, width]);
  const tileWidth = appLibraryTileWidth(isCompact);
  const normalized = query.trim().toLocaleLowerCase();
  const visible = useMemo(
    () =>
      layout.showSearch
        ? ordered.filter((connection) => connection.label.toLocaleLowerCase().includes(normalized))
        : ordered,
    [layout.showSearch, normalized, ordered],
  );
  const recents = useMemo(
    () =>
      selectAppLibraryRecents({
        ordered,
        lastOpenedAt,
        layout,
        searching: normalized.length > 0,
      }),
    [lastOpenedAt, layout, normalized, ordered],
  );
  const pinned = useMemo(() => new Set(pinnedConnectionIds), [pinnedConnectionIds]);
  const openApp = useCallback(
    (connectionId: string) => {
      setAboutId(null);
      setOpeningId(connectionId);
      void (async () => {
        try {
          await onOpen(connectionId);
        } finally {
          setOpeningId((current) => (current === connectionId ? null : current));
        }
      })();
    },
    [onOpen],
  );
  const showAbout = useCallback((connectionId: string) => () => setAboutId(connectionId), []);
  const dismissAbout = useCallback(() => setAboutId(null), []);
  const renderTile = useAppLibraryTileRenderer({
    onForget,
    forgettingId,
    openingId,
    openEnabled,
    openApp,
    pinned,
    showAbout,
    togglePin,
  });
  const keyboard = useAppLibraryGridKeyboard({
    enabled: isWeb && layout.showSearch && openingId === null && !forgettingId,
    query,
    columns: layout.columns,
    cells: visible,
    openApp,
    onQueryChange: setQuery,
  });
  if (shared) {
    return (
      <View style={[styles.library, styles.sharedLibrary]} testID="app-library">
        <AppLibraryHeader
          title={shared.title}
          countLabel={null}
          shared
          onBackToProjects={onBackToProjects}
          onRefresh={onRefresh}
          onManage={onManage}
          busy={busy}
          onAddComputer={onAddComputer}
        />
        <AppLibraryNotices unavailableMessage={unavailableMessage} busy={busy} />
        {shared.renderReceived({
          apps: ordered,
          appsLoading: connectionsLoading,
          appsError: connectionsFailed ? error : null,
          appOpeningId: openingId,
          onAppInvite: onScanInvitation ?? onManage,
          onAppRefresh: onRefresh,
          onAppOpen: openEnabled ? openApp : undefined,
          onAppAbout: (id) => setAboutId(id),
          pinnedApps: pinned,
          onAppPin: togglePin,
          onAppForget: onForget,
          appForgettingId: forgettingId,
        })}
        {error && !connectionsFailed ? (
          <View style={styles.notice} accessibilityRole="alert" testID="app-library-error">
            <Text style={styles.noticeTitle}>Unable to connect</Text>
            <Text style={styles.description}>{error}</Text>
          </View>
        ) : null}
        {forgetError ? (
          <Text
            style={styles.description}
            accessibilityRole="alert"
            testID="app-library-forget-error"
          >
            {forgetError}
          </Text>
        ) : null}
        {shared.outgoing}
        {afterLibrary}
        <BlockedSendersSection />
        {aboutApp ? <SharedAppAboutSheet {...aboutApp} onClose={dismissAbout} /> : null}
      </View>
    );
  }

  const countLabel = `${connections.length} ${
    connections.length === 1 ? "app" : "apps"
  } shared with you`;
  return (
    <View style={styles.library} testID="app-library">
      <AppLibraryHeader
        title="Your apps"
        countLabel={layout.showCount ? countLabel : null}
        onBackToProjects={onBackToProjects}
        onRefresh={onRefresh}
        onManage={onManage}
        busy={busy}
        onAddComputer={onAddComputer}
      />
      <AppLibraryNotices unavailableMessage={unavailableMessage} busy={busy} />
      {forgetError ? (
        <Text
          style={styles.description}
          accessibilityRole="alert"
          testID="app-library-forget-error"
        >
          {forgetError}
        </Text>
      ) : null}
      <AppLibraryTier
        tier={layout.tier}
        columns={layout.columns}
        tileWidth={tileWidth}
        recents={recents}
        rows={visible}
        query={query}
        empty={!visible.length}
        openEnabled={openEnabled}
        onManage={onManage}
        onScanInvitation={onScanInvitation}
        onQueryChange={setQuery}
        onLayout={handleLayout}
        renderTile={renderTile}
        tileFocus={keyboard.tileFocus}
        searchRef={keyboard.searchRef}
      />
      {error ? (
        <View style={styles.notice} accessibilityRole="alert" testID="app-library-error">
          <Text style={styles.noticeTitle}>Unable to connect</Text>
          <Text style={styles.description}>{error}</Text>
          <Text style={styles.caption}>
            Check the host connection, then refresh or open the app again.
          </Text>
        </View>
      ) : null}
      {afterLibrary}
      <AppLibraryFooter openEnabled={openEnabled} />
      <BlockedSendersSection />
      {aboutApp ? <SharedAppAboutSheet {...aboutApp} onClose={dismissAbout} /> : null}
    </View>
  );
}

/**
 * Builds one tile for the current render.
 *
 * A `useCallback` here would be wrong, not just wasteful: the returned function is called
 * during render and reads `openingId`, so memoizing it would hand every render the closure
 * from the render that created it and the tapped tile would never show its spinner. Being a
 * hook is what keeps it rebuilt on every render.
 */
function useAppLibraryTileRenderer(input: {
  onForget?: (connectionId: string) => void | Promise<void>;
  forgettingId?: string | null;
  openingId: string | null;
  openEnabled: boolean;
  openApp(connectionId: string): void;
  pinned: ReadonlySet<string>;
  showAbout(connectionId: string): () => void;
  togglePin(connectionId: string): void;
}): TileRenderer {
  const { openingId, openEnabled, openApp, pinned, showAbout, togglePin, onForget } = input;
  const open = useCallback(
    (connection: Connection) => () => openApp(connection.connectionId),
    [openApp],
  );
  const toggle = useCallback((connectionId: string) => () => togglePin(connectionId), [togglePin]);
  const forget = useCallback(
    (connectionId: string) => () => {
      void onForget?.(connectionId);
    },
    [onForget],
  );
  return function renderTile(connection, options, focus) {
    return (
      <SharedAppTile
        icon={connection.icon}
        key={connection.connectionId}
        connectionId={connection.connectionId}
        label={connection.label}
        pinned={pinned.has(connection.connectionId)}
        busy={
          openingId === connection.connectionId || input.forgettingId === connection.connectionId
        }
        disabled={
          (openingId !== null && openingId !== connection.connectionId) || !!input.forgettingId
        }
        openEnabled={openEnabled && !connection.blocked}
        onOpen={open(connection)}
        onTogglePin={toggle(connection.connectionId)}
        onAbout={showAbout(connection.connectionId)}
        onForget={
          input.onForget && canForgetSavedApp(connection)
            ? forget(connection.connectionId)
            : undefined
        }
        forgetDisabled={openingId !== null || !!input.forgettingId}
        {...(options?.iconSize === undefined ? {} : { iconSize: options.iconSize })}
        {...(options?.width === undefined ? {} : { width: options.width })}
        {...(focus
          ? {
              tabIndex: focus.tabIndex,
              onFocused: focus.onFocused,
              setNode: focus.setNode,
              onKeyDown: focus.onKeyDown,
            }
          : {})}
      />
    );
  };
}

/**
 * The apps this device opened most recently, in the pinned/recent/host order, limited to what
 * one row can hold. While a search is active it is empty: the row would otherwise show apps
 * the filter just hid, under a "No apps match your search." that is no longer true.
 */
function selectAppLibraryRecents(input: {
  ordered: readonly Connection[];
  lastOpenedAt: Readonly<Record<string, number>>;
  layout: { showRecents: boolean; columns: number };
  searching: boolean;
}): Connection[] {
  if (!input.layout.showRecents || input.searching) return [];
  const limit = Math.min(APP_LIBRARY_RECENTS_MAX, input.layout.columns);
  return input.ordered
    .filter((connection) => input.lastOpenedAt[connection.connectionId] !== undefined)
    .sort(
      (left, right) =>
        (input.lastOpenedAt[right.connectionId] ?? 0) -
        (input.lastOpenedAt[left.connectionId] ?? 0),
    )
    .slice(0, limit);
}

/** Title, saved count, the Projects back control and the options menu. */
function AppLibraryHeader({
  title,
  countLabel,
  shared = false,
  onBackToProjects,
  onRefresh,
  onManage,
  busy,
  onAddComputer,
}: {
  title: string;
  countLabel: string | null;
  shared?: boolean;
  onBackToProjects?: () => void;
  onRefresh(): void;
  onManage?: () => void;
  busy: boolean;
  onAddComputer?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.header}>
      {onBackToProjects ? (
        <Button
          variant="ghost"
          size="sm"
          onPress={onBackToProjects}
          accessibilityLabel="Back to Projects"
          testID="app-library-back-to-projects"
        >
          Projects
        </Button>
      ) : null}
      <View style={styles.headerText}>
        <ScreenTitle testID="app-library-title">{title}</ScreenTitle>
        {countLabel ? <Text style={styles.caption}>{countLabel}</Text> : null}
      </View>
      {/* The default popover presentation; see docs/menus.md on opting a menu into the sheet. */}
      <DropdownMenu>
        <DropdownMenuTrigger
          hitSlop={8}
          style={optionsKebabStyle}
          accessibilityLabel={shared ? t("sharedInventory.options") : "Your apps options"}
          testID="app-library-options"
        >
          {renderOptionsKebabIcon}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" width={240} sheetTitle={title}>
          <DropdownMenuItem
            testID="app-library-options-refresh"
            leading={refreshLeadingIcon}
            disabled={busy}
            onSelect={onRefresh}
          >
            Refresh apps
          </DropdownMenuItem>
          {onManage ? (
            <DropdownMenuItem
              testID="app-library-options-invite"
              leading={inviteLeadingIcon}
              onSelect={onManage}
            >
              Add app invitation
            </DropdownMenuItem>
          ) : null}
          {onManage ? (
            <DropdownMenuItem
              testID="app-library-options-manage"
              leading={manageLeadingIcon}
              disabled={busy}
              onSelect={onManage}
            >
              Manage connections
            </DropdownMenuItem>
          ) : null}
          {onAddComputer ? (
            <DropdownMenuItem onSelect={onAddComputer}>Add computer</DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}

/** The alert and polite notice slots above the library. They keep their existing places. */
function AppLibraryNotices({
  unavailableMessage,
  busy,
}: {
  unavailableMessage?: string;
  busy: boolean;
}) {
  return (
    <>
      {unavailableMessage ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={styles.description}
          testID="app-library-unavailable"
        >
          {unavailableMessage}
        </Text>
      ) : null}
      {busy ? (
        <Text accessibilityLiveRegion="polite" style={styles.description} testID="app-library-busy">
          Connecting…
        </Text>
      ) : null}
    </>
  );
}

/**
 * One settled row of tiles. Cells are the tier's fixed tile width rather than a share of the
 * row, so every row's columns land on the same rails and a short last row stays left instead
 * of spreading out. The column count already guarantees the row fits the measured width.
 */
function AppLibraryTileRow({
  row,
  renderTile,
  tileWidth,
  tileFocus,
}: {
  row: readonly Connection[];
  renderTile: TileRenderer;
  tileWidth: number;
  tileFocus: (connection: Connection) => TileFocus;
}) {
  return (
    <View style={styles.row} testID="app-library-row">
      {row.map((connection) => renderTile(connection, { width: tileWidth }, tileFocus(connection)))}
    </View>
  );
}

function AppLibraryRows({
  rows,
  renderTile,
  tileWidth,
  tileFocus,
}: {
  rows: readonly (readonly Connection[])[];
  renderTile: TileRenderer;
  tileWidth: number;
  tileFocus: (connection: Connection) => TileFocus;
}) {
  return (
    <>
      {rows.map((row) => (
        <AppLibraryTileRow
          key={row.map((entry) => entry.connectionId).join("|")}
          row={row}
          renderTile={renderTile}
          tileWidth={tileWidth}
          tileFocus={tileFocus}
        />
      ))}
    </>
  );
}

/**
 * Keyboard browsing for the 8+ apps grid.
 *
 * The grid is one tab stop, so the user is either in the search field or on a tile. On a tile,
 * the arrow keys walk the grid by position, Enter and Space open, and any printable character
 * is treated as the start of a search: focus moves to the field and the character is inserted,
 * which is what a user expects from a type-to-filter grid. Nothing here runs on native, where
 * there is no hover and no roving tabindex to manage.
 */
export function useAppLibraryGridKeyboard(input: {
  enabled: boolean;
  query: string;
  columns: number;
  cells: readonly Connection[];
  openApp(connectionId: string): void;
  onQueryChange(value: string): void;
}) {
  const { columns, cells, enabled, onQueryChange, openApp, query } = input;
  const searchRef = useRef<EditingTextInputHandle | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const nodes = useRef(new Map<string, { focus(): void }>());
  const lastFocused = useRef<{ focus(): void } | null>(null);

  // A filter change can remove the focused cell, so the roving index falls back to the first
  // cell rather than leaving the grid with no tab stop at all.
  const rovingId = useMemo(() => {
    if (focusedId && cells.some((cell) => cell.connectionId === focusedId)) return focusedId;
    return cells[0]?.connectionId ?? null;
  }, [cells, focusedId]);

  const onKeyDown = useCallback(
    (event: KeyboardEvent, connectionId: string) => {
      if (!enabled || cells.length === 0) return;
      // The cell the key came from, not the roving index: the browser can deliver the key to a
      // cell the roving index has not caught up with, and Enter must open what was focused.
      const current = cells.findIndex((cell) => cell.connectionId === connectionId);
      const last = cells.length - 1;
      // The stride is the rendered column count, so Up and Down move by a row and Left and
      // Right move by a cell. Anything else falls through to the search handling below.
      let step = 0;
      if (event.key === "ArrowLeft") step = -1;
      else if (event.key === "ArrowRight") step = 1;
      else if (event.key === "ArrowUp") step = -columns;
      else if (event.key === "ArrowDown") step = columns;
      if (step !== 0) {
        event.preventDefault();
        const next = cells[Math.min(last, Math.max(0, current < 0 ? 0 : current + step))];
        if (!next) return;
        setFocusedId(next.connectionId);
        return;
      }
      if (event.key === "Enter" || event.key === " ") {
        if (current < 0) return;
        event.preventDefault();
        openApp(connectionId);
        return;
      }
      // A single-character key with no modifier is a printable character, not a shortcut.
      if (
        event.key.length !== 1 ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        !searchRef.current
      ) {
        return;
      }
      event.preventDefault();
      const next = `${query}${event.key}`;
      setFocusedId(null);
      // The field is told what to show and the filter is told what was typed. Replacing the text
      // alone is not enough: an editor that is reset rather than edited does not always report
      // the change, and the grid would then keep showing apps the search just hid.
      onQueryChange(next);
      searchRef.current.replaceText(next, { start: next.length, end: next.length });
      searchRef.current.focus();
    },
    [cells, columns, enabled, onQueryChange, openApp, query],
  );

  // Focus is applied in a layout effect, not during the key handler. Moving the roving
  // cell re-renders the grid and the cell element that received the key is replaced, so focusing
  // it inline would move focus onto a node the DOM no longer holds. A layout effect runs after
  // the DOM mutation and before paint, which is the only point where the new cell is in the
  // document and still able to take focus.
  useLayoutEffect(() => {
    if (!focusedId) return;
    const node = nodes.current.get(focusedId);
    if (!node || node === lastFocused.current) return;
    lastFocused.current = node;
    node.focus();
  });
  const tileFocus = useCallback(
    (connection: Connection): TileFocus => ({
      tabIndex: rovingId === connection.connectionId ? 0 : -1,
      onFocused: () => setFocusedId(connection.connectionId),
      setNode: (node) => {
        if (node && typeof (node as { focus?: unknown }).focus === "function") {
          nodes.current.set(connection.connectionId, node as { focus(): void });
        }
      },
      onKeyDown: (event: KeyboardEvent) => onKeyDown(event, connection.connectionId),
    }),
    [onKeyDown, rovingId],
  );
  return { searchRef, tileFocus };
}

/** 8+ apps: jump back in, the local label filter, then the full grid under All apps. */
function AppLibraryBrowsable({
  columns,
  recents,
  rows,
  query,
  empty,
  onQueryChange,
  onLayout,
  renderTile,
  tileWidth,
  tileFocus,
  searchRef,
}: {
  columns: number;
  recents: readonly Connection[];
  rows: readonly Connection[];
  query: string;
  empty: boolean;
  onQueryChange(value: string): void;
  onLayout(event: LayoutChangeEvent): void;
  renderTile: TileRenderer;
  tileWidth: number;
  tileFocus: (connection: Connection) => TileFocus;
  searchRef: React.RefObject<EditingTextInputHandle | null>;
}) {
  const recentsRows = chunk(recents, columns);
  const gridRows = chunk(rows, columns);
  return (
    <View style={styles.content} onLayout={onLayout} testID="app-library-content">
      {recentsRows.length > 0 ? (
        <View style={styles.group} testID="app-library-recents">
          <Text style={styles.groupHeading} accessibilityRole="header">
            Jump back in
          </Text>
          <AppLibraryRows
            rows={recentsRows}
            renderTile={renderTile}
            tileWidth={tileWidth}
            tileFocus={tileFocus}
          />
        </View>
      ) : null}
      <FormTextInput
        ref={searchRef}
        accessibilityLabel="Search shared apps"
        placeholder="Find an app"
        placeholderTextColor={styles.caption.color}
        initialValue={query}
        onChangeText={onQueryChange}
        style={styles.search}
        autoCorrect={false}
        testID="app-library-search"
      />
      <Text style={styles.groupHeading} accessibilityRole="header">
        All apps
      </Text>
      <AppLibraryRows
        rows={gridRows}
        renderTile={renderTile}
        tileWidth={tileWidth}
        tileFocus={tileFocus}
      />
      {empty ? (
        <Text style={styles.description} testID="app-library-no-match">
          No apps match your search.
        </Text>
      ) : null}
    </View>
  );
}

function AppLibraryEmptyState({
  openEnabled,
  onManage,
  onScanInvitation,
}: {
  openEnabled: boolean;
  onManage?: () => void;
  onScanInvitation?: () => void;
}) {
  return (
    <View style={styles.focused} testID="app-library-empty">
      <Text accessibilityRole="header" style={styles.emptyTitle}>
        {openEnabled ? "Your first app starts with an invitation" : "No saved shared apps"}
      </Text>
      <Text style={styles.emptyDescription}>
        {openEnabled
          ? "Ask the host for an app invitation, then paste it in Add Host on this device."
          : "Shared app invitations cannot be accepted in this phone release."}
      </Text>
      {onScanInvitation && openEnabled ? (
        <Button onPress={onScanInvitation} testID="app-library-empty-scan">
          Scan invitation
        </Button>
      ) : null}
      {onManage && openEnabled ? (
        <Button
          variant={onScanInvitation ? "outline" : "default"}
          onPress={onManage}
          testID="app-library-empty-invite"
        >
          Add app invitation
        </Button>
      ) : null}
    </View>
  );
}

/** The empty state, plain grid and searchable grid. */
function AppLibraryTier(props: {
  tier: AppLibraryTier;
  columns: number;
  tileWidth: number;
  recents: Connection[];
  rows: Connection[];
  query: string;
  empty: boolean;
  openEnabled: boolean;
  onManage?: () => void;
  onScanInvitation?: () => void;
  onQueryChange(value: string): void;
  onLayout(event: LayoutChangeEvent): void;
  renderTile: TileRenderer;
  tileFocus: (connection: Connection) => TileFocus;
  searchRef: React.RefObject<EditingTextInputHandle | null>;
}) {
  if (props.tier === "empty") {
    return (
      <AppLibraryEmptyState
        openEnabled={props.openEnabled}
        onManage={props.onManage}
        onScanInvitation={props.onScanInvitation}
      />
    );
  }
  if (props.tier === "browsable") {
    return (
      <AppLibraryBrowsable
        columns={props.columns}
        recents={props.recents}
        rows={props.rows}
        query={props.query}
        empty={props.empty}
        onQueryChange={props.onQueryChange}
        onLayout={props.onLayout}
        renderTile={props.renderTile}
        tileWidth={props.tileWidth}
        tileFocus={props.tileFocus}
        searchRef={props.searchRef}
      />
    );
  }
  return (
    <View style={styles.content} onLayout={props.onLayout} testID="app-library-content">
      <AppLibraryRows
        rows={chunk(props.rows, props.columns)}
        renderTile={props.renderTile}
        tileWidth={props.tileWidth}
        tileFocus={props.tileFocus}
      />
    </View>
  );
}

/** The quiet scope sentence. It states what an app-only viewer may do, and no more. */
function AppLibraryFooter({ openEnabled }: { openEnabled: boolean }) {
  return (
    <View style={styles.footer}>
      <Text style={styles.caption}>
        {openEnabled
          ? "You can use shared apps. Project files and developer tools stay with the host."
          : "Existing saved app access remains on this device. Host permissions are unchanged."}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  library: {
    width: "100%",
    maxWidth: APP_LIBRARY_CONTENT_MAX_WIDTH,
    // `alignSelf` centres inside the flex column the viewer renders this in; the auto margins
    // centre it inside a plain block parent too, so the 960 column is never left-stranded.
    alignSelf: "center",
    marginHorizontal: isWeb ? "auto" : 0,
    gap: theme.spacing[6],
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[4],
  },
  headerText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  kebab: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.base,
  },
  kebabHovered: { backgroundColor: theme.colors.surface2 },
  sharedLibrary: { maxWidth: 720 },
  description: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  caption: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  content: { width: "100%", gap: theme.spacing[6] },
  focused: {
    width: "100%",
    maxWidth: APP_LIBRARY_FOCUSED_MAX_WIDTH,
    alignSelf: "center",
    marginHorizontal: isWeb ? "auto" : 0,
    alignItems: "center",
    gap: theme.spacing[3],
  },
  group: { gap: theme.spacing[3] },
  groupHeading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  row: { width: "100%", flexDirection: "row", gap: theme.spacing[3], alignItems: "flex-start" },
  search: {
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface2,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
    fontSize: theme.fontSize.sm,
  },
  notice: {
    gap: theme.spacing[2],
    padding: theme.spacing[4],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
  },
  noticeTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  emptyTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    textAlign: "center",
  },
  emptyDescription: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
  footer: {
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    paddingTop: theme.spacing[4],
    gap: theme.spacing[3],
  },
}));
