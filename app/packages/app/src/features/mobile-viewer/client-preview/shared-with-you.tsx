import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useFocusEffect, useRouter } from "expo-router";
import { Button } from "@/components/ui/button";
import { EditingTextInput as TextInput } from "@/components/ui/text-input";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import {
  APP_LIBRARY_GAP,
  APP_LIBRARY_MAX_COLUMNS,
  APP_LIBRARY_MIN_COLUMNS,
  APP_LIBRARY_SECTION_CELL_WIDTH,
  APP_LIBRARY_SECTION_CELL_WIDTH_COMPACT,
  APP_LIBRARY_SECTION_ICON_SIZE,
  APP_LIBRARY_SEARCH_MIN_APPS,
  appLibraryColumns,
} from "./app-library-layout";
import {
  orderAppLibraryConnections,
  useAppLibraryPins,
  useAppLibraryRecents,
} from "./app-library-pins";
import { SharedAppTile } from "./shared-app-tile";
import { SharedAppAboutSheet } from "./shared-app-about-sheet";
import { useAppLibraryGridKeyboard } from "./app-library";
import { getClientPreviewBridge } from "./platform";
import type { ClientPreviewBridge } from "./contracts";
import { canForgetSavedApp, useForgetSavedApp } from "./forget-saved-app";

type SavedApp = Awaited<ReturnType<ClientPreviewBridge["connections"]>>[number];

export type SavedSharedAppsStatus = "loading" | "ready" | "unavailable";

/**
 * The apps saved on this device, read locally.
 *
 * This is a local saved list and nothing more: it calls `connections()` on mount and when the
 * screen regains focus, and it never asks a host for state. A developer surface that listed
 * shared apps by probing hosts would be claiming authority the viewer role does not have —
 * the host still authorizes every open, and the saved list is only a lookup key.
 */
export function useSavedSharedApps(): {
  status: SavedSharedAppsStatus;
  apps: SavedApp[];
  refresh(removedConnectionId?: string): Promise<boolean>;
} {
  const [status, setStatus] = useState<SavedSharedAppsStatus>("loading");
  const [apps, setApps] = useState<SavedApp[]>([]);
  // A late result from an earlier focus must not land after this screen moved on.
  const generation = useRef(0);
  const read = useCallback(async (removedConnectionId?: string) => {
    if (removedConnectionId)
      setApps((current) => current.filter((app) => app.connectionId !== removedConnectionId));
    const bridge = getClientPreviewBridge();
    if (!bridge) {
      setStatus("unavailable");
      return false;
    }
    const revision = ++generation.current;
    setStatus((current) => (current === "ready" || removedConnectionId ? current : "loading"));
    return Promise.resolve(bridge.connections())
      .then((saved) => {
        if (generation.current !== revision) return false;
        setApps(saved);
        setStatus("ready");
        return true;
      })
      .catch(() => {
        if (generation.current !== revision) return false;
        if (!removedConnectionId) setApps([]);
        setStatus("unavailable");
        return false;
      });
  }, []);
  useFocusEffect(
    useCallback(() => {
      void read();
      return () => {
        generation.current++;
      };
    }, [read]),
  );
  useEffect(
    () =>
      getClientPreviewBridge()?.onConnectionsChanged?.(() => {
        void read();
      }),
    [read],
  );
  useEffect(
    () =>
      getClientPreviewBridge()?.onSafetyChanged?.(() => {
        void read();
      }),
    [read],
  );
  return { status, apps, refresh: read };
}

/**
 * The entry point into app-only viewing on a device that also develops projects.
 *
 * A shared app is a different grant from a project this device develops, so the two appear in
 * their own sections and never merge. A tap routes to `/viewer` and nothing else: a shared app
 * opens in the restricted app-only viewer, never inside a developer workspace or Studio tab.
 */
export function SharedWithYouSection() {
  const router = useRouter();
  const { status, apps, refresh } = useSavedSharedApps();
  const bridge = getClientPreviewBridge();
  const pinnedConnectionIds = useAppLibraryPins((state) => state.pinnedConnectionIds);
  const togglePin = useAppLibraryPins((state) => state.toggle);
  const lastOpenedAt = useAppLibraryRecents((state) => state.lastOpenedAt);
  const [width, setWidth] = useState(0);
  const [aboutId, setAboutId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const aboutApp = apps.find((app) => app.connectionId === aboutId);
  const isCompact = useIsCompactFormFactor();
  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    setWidth(event.nativeEvent.layout.width);
  }, []);
  const ordered = useMemo(
    () => orderAppLibraryConnections({ connections: apps, pinnedConnectionIds, lastOpenedAt }),
    [apps, lastOpenedAt, pinnedConnectionIds],
  );
  const pinned = useMemo(() => new Set(pinnedConnectionIds), [pinnedConnectionIds]);
  // This row is a supporting entry point on a developer surface, not the destination, so its
  // cells are the narrower shared-app cell and its icon is the 48pt one.
  const cellWidth = isCompact
    ? APP_LIBRARY_SECTION_CELL_WIDTH_COMPACT
    : APP_LIBRARY_SECTION_CELL_WIDTH;
  const columns = useMemo(
    () => appLibraryColumns({ width, gap: APP_LIBRARY_GAP, isCompact, tileWidth: cellWidth }),
    [cellWidth, isCompact, width],
  );
  const tileWidth = cellWidth;
  const openApp = useCallback(
    (connectionId: string) => {
      setAboutId(null);
      router.push({ pathname: "/viewer", params: { open: connectionId } });
    },
    [router],
  );
  const openFor = useCallback((app: SavedApp) => () => openApp(app.connectionId), [openApp]);
  const toggle = useCallback((connectionId: string) => () => togglePin(connectionId), [togglePin]);
  const showAbout = useCallback((connectionId: string) => () => setAboutId(connectionId), []);
  const dismissAbout = useCallback(() => setAboutId(null), []);
  const afterForget = useCallback(
    async (connectionId: string) => {
      setAboutId((current) => (current === connectionId ? null : current));
      if (!(await refresh(connectionId))) throw new Error("PREVIEW_CLIENT_FAILED");
    },
    [refresh],
  );
  const forgotten = useForgetSavedApp({ bridge, connections: apps, onForgot: afterForget });
  const forgetSaved = forgotten.forget;
  const forget = useCallback(
    (connectionId: string) => () => {
      void forgetSaved?.(connectionId);
    },
    [forgetSaved],
  );
  const openAll = useCallback(() => {
    setAboutId(null);
    setExpanded(true);
  }, []);
  const limit = Math.max(APP_LIBRARY_MIN_COLUMNS, Math.min(APP_LIBRARY_MAX_COLUMNS, columns));
  const normalized = query.trim().toLocaleLowerCase();
  const visible = useMemo(
    () => ordered.filter((app) => app.label.toLocaleLowerCase().includes(normalized)),
    [ordered, normalized],
  );
  const row = expanded ? visible : ordered.slice(0, limit);
  // Keep an in-progress search visible if a refreshed saved list becomes smaller.
  const showSearch =
    expanded && (ordered.length >= APP_LIBRARY_SEARCH_MIN_APPS || query.length > 0);
  const keyboardEnabled = isWeb && showSearch && !forgotten.pendingId;
  const keyboard = useAppLibraryGridKeyboard({
    enabled: keyboardEnabled,
    query,
    columns,
    cells: row,
    openApp,
    onQueryChange: setQuery,
  });
  // No bridge, nothing saved, or the first read still running: a developer with no shared apps
  // gets no section and no layout jump.
  if (status === "loading" || (ordered.length === 0 && !forgotten.error && !forgotten.pendingId))
    return null;
  return (
    <View style={styles.section} testID="shared-with-you">
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading}>
          Shared with you
        </Text>
      </View>
      <Text style={styles.caption}>
        Apps other people shared with this device. You can use them; their projects stay with their
        owner.
      </Text>
      {showSearch ? (
        <TextInput
          ref={keyboard.searchRef}
          accessibilityLabel="Search shared apps"
          placeholder="Find an app"
          placeholderTextColor={styles.caption.color}
          initialValue={query}
          onChangeText={setQuery}
          style={styles.search}
          autoCorrect={false}
          testID="shared-with-you-search"
        />
      ) : null}
      {forgotten.error ? (
        <Text
          style={styles.caption}
          accessibilityRole="alert"
          testID="shared-with-you-forget-error"
        >
          {forgotten.error}
        </Text>
      ) : null}
      <View style={styles.row} onLayout={handleLayout} testID="shared-with-you-row">
        {row.map((app) => (
          <SharedAppTile
            key={app.connectionId}
            connectionId={app.connectionId}
            label={app.label}
            pinned={pinned.has(app.connectionId)}
            busy={forgotten.pendingId === app.connectionId}
            disabled={!!forgotten.pendingId}
            openEnabled={!app.blocked}
            icon={app.blocked ? null : undefined}
            width={tileWidth}
            iconSize={APP_LIBRARY_SECTION_ICON_SIZE}
            onOpen={openFor(app)}
            onTogglePin={toggle(app.connectionId)}
            onAbout={showAbout(app.connectionId)}
            onForget={
              forgotten.forget && canForgetSavedApp(app) ? forget(app.connectionId) : undefined
            }
            forgetDisabled={!!forgotten.pendingId}
            {...(keyboardEnabled ? keyboard.tileFocus(app) : {})}
          />
        ))}
      </View>
      {showSearch && row.length === 0 ? (
        <Text style={styles.caption}>No apps match your search.</Text>
      ) : null}
      {!expanded && ordered.length > row.length ? (
        <Button variant="ghost" size="sm" onPress={openAll} testID="shared-with-you-see-all">
          {`See all (${ordered.length})`}
        </Button>
      ) : null}
      {aboutApp ? <SharedAppAboutSheet {...aboutApp} onClose={dismissAbout} /> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: {
    width: "100%",
    gap: theme.spacing[3],
    alignItems: "flex-start",
  },
  header: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
  },
  caption: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  search: {
    width: "100%",
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface2,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
    fontSize: theme.fontSize.sm,
  },
  row: {
    width: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: theme.spacing[3],
  },
}));
