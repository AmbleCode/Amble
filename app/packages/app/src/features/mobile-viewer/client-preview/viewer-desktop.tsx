import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { Button } from "@/components/ui/button";
import {
  createDesktopDaemonTransportFactory,
  buildDesktopDaemonTransportUrl,
} from "@/desktop/daemon/desktop-daemon-transport";
import { DesktopViewer } from "@/features/remote-desktop/whole-desktop/viewer";
import type { ClientPreviewBridge } from "./contracts";
import {
  IdlePreview,
  useClientPreviewInactivityRoute,
} from "@/features/preview-lifecycle/preview-idle";

interface Eligible {
  connectionId: string;
  label: string;
}

function withoutConnection(connectionId: string) {
  return (entries: Eligible[]) => entries.filter((entry) => entry.connectionId !== connectionId);
}

function requireNativeScreen(status: Awaited<ReturnType<DaemonClient["getDesktopStatus"]>>) {
  const { availability } = status;
  if (availability.available && availability.protocol === "native" && availability.screens?.length)
    return;
  throw new Error(
    availability.reason === "access-denied"
      ? "DESKTOP_ACCESS_DENIED"
      : "DESKTOP_NATIVE_UNAVAILABLE",
  );
}

function desktopOpenFailure(cause: unknown, lastError: string | null | undefined) {
  if (cause instanceof Error && cause.message === "DESKTOP_NATIVE_UNAVAILABLE")
    return {
      code: "DESKTOP_NATIVE_UNAVAILABLE",
      message:
        "This computer has no native desktop screen available. Check its screen capture permissions, then retry.",
    };
  return viewerDesktopFailure(
    cause instanceof Error && cause.message ? cause : new Error(lastError ?? ""),
  );
}

export function viewerDesktopFailure(error: unknown): { code: string; message: string } {
  const value = error instanceof Error ? error.message : "";
  if (value.includes("DESKTOP_ACCESS_DENIED"))
    return {
      code: "DESKTOP_ACCESS_DENIED",
      message:
        "The host has turned off viewer desktop access. Ask its owner to enable it, then refresh.",
    };
  if (value.includes("PREVIEW_ACCESS_DENIED"))
    return {
      code: "PREVIEW_ACCESS_DENIED",
      message:
        "This device's desktop grant is no longer valid. Ask the host owner to grant desktop access again.",
    };
  if (value.includes("E2EE_UPDATE_REQUIRED"))
    return {
      code: "E2EE_UPDATE_REQUIRED",
      message:
        "This computer needs a newer Amble version for secure desktop access. Update it, then retry.",
    };
  return {
    code: "PREVIEW_DESKTOP_DISCONNECTED",
    message: "Could not reach this computer. Check that it is online, then retry.",
  };
}

/** An app share stays app-only unless this exact device also has a desktop grant. */
export function useViewerDesktops({
  bridge,
  onActiveChange,
}: {
  bridge: ClientPreviewBridge;
  onActiveChange?(active: boolean): void;
}) {
  const [eligible, setEligible] = useState<Eligible[]>([]);
  const [unavailable, setUnavailable] = useState(0);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorConnectionId, setErrorConnectionId] = useState<string | null>(null);
  const [active, setActive] = useState<(Eligible & { client: DaemonClient }) | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const epoch = useRef(0);
  const intentionallyClosed = useRef<DaemonClient | null>(null);
  const pendingClient = useRef<DaemonClient | null>(null);
  const recheckingDrop = useRef(false);
  const errorConnectionRef = useRef(errorConnectionId);
  errorConnectionRef.current = errorConnectionId;
  const clearError = useCallback(() => {
    setError(null);
    setErrorConnectionId(null);
  }, []);
  const eligibleRef = useRef(eligible);
  eligibleRef.current = eligible;
  const refresh = useCallback(async () => {
    if (pendingClient.current || recheckingDrop.current) return;
    const generation = ++epoch.current;
    setChecking(true);
    setError(null);
    setErrorConnectionId(null);
    setUnavailable(0);
    try {
      const connections = await bridge.connections();
      let failed = 0;
      const results = await Promise.all(
        connections.map(async (connection) => {
          if (!bridge.desktopEligibility || connection.nativePreview) return null;
          try {
            const response = await bridge.desktopEligibility({
              connectionId: connection.connectionId,
            });
            return response.enabled ? connection : null;
          } catch {
            // An older or offline host does not advertise desktop access.
            failed++;
            console.warn("VIEWER_DESKTOP_CLIENT", {
              stage: "eligibility",
              code: "DESKTOP_CHECK_UNAVAILABLE",
            });
            return (
              eligibleRef.current.find((entry) => entry.connectionId === connection.connectionId) ??
              null
            );
          }
        }),
      );
      if (epoch.current === generation)
        setEligible(results.filter((entry): entry is Eligible => !!entry));
      if (epoch.current === generation) setUnavailable(failed);
    } catch {
      if (epoch.current === generation && eligibleRef.current.length > 0)
        setError("Could not refresh access. Reconnect and try again.");
    } finally {
      if (epoch.current === generation) setChecking(false);
    }
  }, [bridge]);
  const disposePending = useCallback(() => {
    epoch.current++;
    void pendingClient.current?.close();
    pendingClient.current = null;
  }, []);
  useEffect(() => {
    void refresh();
    return disposePending;
  }, [refresh, disposePending]);
  useEffect(() => {
    if (typeof window === "undefined" || active) return;
    const onFocus = () => {
      if (!errorConnectionRef.current) void refresh();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [active, refresh]);
  const cancelOpen = useCallback(() => {
    epoch.current++;
    const client = pendingClient.current;
    pendingClient.current = null;
    setOpening(null);
    clearError();
    if (client) void client.close();
  }, [clearError]);
  const close = useCallback(() => {
    const previous = active;
    setActive(null);
    onActiveChange?.(false);
    if (previous) {
      intentionallyClosed.current = previous.client;
      void previous.client.close();
    }
  }, [active, onActiveChange]);
  useEffect(
    () => () => {
      if (active) {
        intentionallyClosed.current = active.client;
        void active.client.close();
      }
    },
    [active],
  );
  useEffect(() => {
    if (!active) return;
    return active.client.subscribeConnectionStatus((status) => {
      if (status.status === "connected") return;
      if (intentionallyClosed.current === active.client) return;
      const generation = ++epoch.current;
      setActive(null);
      onActiveChange?.(false);
      console.warn("VIEWER_DESKTOP_CLIENT", {
        stage: "active",
        code: "PREVIEW_DESKTOP_DISCONNECTED",
      });
      setError("Desktop connection ended. Checking whether this device still has access…");
      setErrorConnectionId(active.connectionId);
      recheckingDrop.current = true;
      void active.client.close();
      void bridge.desktopEligibility?.({ connectionId: active.connectionId }).then(
        (result) => {
          recheckingDrop.current = false;
          if (epoch.current === generation) {
            if (!result.enabled) setEligible(withoutConnection(active.connectionId));
            setError(
              result.enabled
                ? "The desktop connection dropped. Check that the host is online, then reopen it."
                : "Access to this shared item has ended.",
            );
          }
          return undefined;
        },
        () => {
          recheckingDrop.current = false;
          if (epoch.current === generation)
            setError(
              "The desktop connection dropped. Check that the host is online, then refresh.",
            );
        },
      );
    });
  }, [active, bridge, onActiveChange]);
  const open = useCallback(
    async (entry: Eligible) => {
      if (pendingClient.current || opening || active) return;
      const factory = createDesktopDaemonTransportFactory();
      if (!factory) {
        setError("Remote Desktop is available in the Amble desktop app.");
        setErrorConnectionId(entry.connectionId);
        return;
      }
      const generation = epoch.current;
      const client = new DaemonClient({
        clientId: `viewer-desktop-${globalThis.crypto.randomUUID()}`,
        clientType: "browser",
        url: buildDesktopDaemonTransportUrl({
          transportType: "viewerDesktop",
          connectionId: entry.connectionId,
        }),
        transportFactory: factory,
        reconnect: { enabled: false },
      });
      intentionallyClosed.current = null;
      pendingClient.current = client;
      setOpening(entry.connectionId);
      setError(null);
      setErrorConnectionId(null);
      let stage: "admission" | "native-status" = "admission";
      try {
        // Eligibility is display data; recheck and still use the host's admission path.
        const access = await bridge.desktopEligibility?.({ connectionId: entry.connectionId });
        if (epoch.current !== generation) {
          await client.close();
          return;
        }
        if (!access?.enabled) {
          setEligible(withoutConnection(entry.connectionId));
          throw new Error("DESKTOP_ACCESS_DENIED");
        }
        await client.connect();
        if (epoch.current !== generation) {
          await client.close();
          return;
        }
        stage = "native-status";
        const status = await client.getDesktopStatus();
        requireNativeScreen(status);
        if (epoch.current !== generation) {
          await client.close();
          return;
        }
        setActive({ ...entry, client });
        onActiveChange?.(true);
      } catch (cause) {
        await client.close();
        if (epoch.current === generation) {
          const failure = desktopOpenFailure(cause, client.lastError);
          console.warn("VIEWER_DESKTOP_CLIENT", { stage, code: failure.code });
          setError(failure.message);
          setErrorConnectionId(entry.connectionId);
        }
      } finally {
        if (pendingClient.current === client) pendingClient.current = null;
        if (epoch.current === generation) setOpening(null);
      }
    },
    [active, bridge, opening, onActiveChange],
  );
  return {
    eligible,
    unavailable,
    checking,
    error,
    errorConnectionId,
    clearError,
    active,
    opening,
    refresh,
    open,
    close,
    cancelOpen,
  };
}

export type ViewerDesktops = ReturnType<typeof useViewerDesktops>;

export function ViewerDesktopSection(props: {
  bridge: ClientPreviewBridge;
  onActiveChange?(active: boolean): void;
}) {
  const model = useViewerDesktops(props);
  return <ViewerDesktopSurface model={model} />;
}

export function ViewerDesktopSurface({
  model,
  showRefresh = true,
}: {
  model: ViewerDesktops;
  showRefresh?: boolean;
}) {
  const { eligible, unavailable, checking, error, active, opening, refresh, open, close } = model;
  const inactivityRoute = useClientPreviewInactivityRoute(
    active?.connectionId ?? "closed",
    active?.client ?? null,
  );
  const openEntry = useCallback((entry: Eligible) => () => void open(entry), [open]);
  if (active)
    return (
      <IdlePreview identity={active.connectionId} inactivityRoute={inactivityRoute} onIdle={close}>
        <View style={styles.viewer} testID="viewer-desktop-active">
          <DesktopViewer
            serverId={active.connectionId}
            title={active.label}
            viewerClient={active.client}
            onStop={close}
          />
        </View>
      </IdlePreview>
    );
  // Do not disclose even the existence of desktop sharing before a positive grant check.
  if (eligible.length === 0) return null;
  return (
    <View style={styles.section} testID="viewer-desktop-section">
      <Text accessibilityRole="header" style={styles.title}>
        Remote Desktops
      </Text>
      {checking ? <Text style={styles.hint}>Checking desktop access…</Text> : null}
      {!checking && unavailable > 0 ? (
        <Text style={styles.hint}>
          Could not check {unavailable} {unavailable === 1 ? "computer" : "computers"}. It may be
          offline or use an older Amble version. Refresh after reconnecting.
        </Text>
      ) : null}
      {eligible.map((entry) => (
        <View key={entry.connectionId} style={styles.row}>
          <Text style={styles.name}>Computer sharing {entry.label}</Text>
          <Button
            disabled={checking || opening !== null}
            onPress={openEntry(entry)}
            accessibilityLabel={`Open ${entry.label} remote desktop`}
          >
            {opening === entry.connectionId ? "Connecting…" : "Open desktop"}
          </Button>
        </View>
      ))}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {showRefresh ? (
        <Button variant="ghost" disabled={checking || opening !== null} onPress={refresh}>
          Refresh desktop access
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: {
    gap: theme.spacing[3],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  name: { color: theme.colors.foreground, flex: 1 },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  viewer: { flex: 1 },
}));
