import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useBrowserStore, type BrowserViewport } from "@/desktop/browser/store";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { setPreviewSessionFailure } from "./readiness";
import { useInlineAllowanceStatus } from "@/features/remote-desktop/remote-viewing-allowance";
import { RemoteStudioStatus } from "./remote-studio-status";
import { useAddHost } from "@/hosts/add-host";
import { useAccountPairing } from "./account-pairing";
import { resolvePreviewNavigationUrl } from "@getpaseo/protocol/preview-navigation";
import {
  PreviewAuthenticationSurface,
  type PreviewAuthenticationPort,
} from "@/features/mobile-viewer/preview-authentication";

export interface RemoteStudioTarget {
  serverId: string;
  workspaceId: string;
  scriptName: string;
  initialPath?: string;
}
import { routeCauseOf } from "./route-cause";
import type { RemoteStudioBridge } from "./contracts";
export type { RemoteStudioBridge } from "./contracts";

const failures: Record<string, string> = {
  PREVIEW_ACCESS_DENIED: "Access was denied. Ask the host to review your project access.",
  PREVIEW_PAID_REQUIRED:
    "Remote viewing is unavailable. Check the host connection and sign-in. Remote viewing off the local network is available on Amble Premium and above; the local network still works.",
  PREVIEW_ACCESS_REVOKED: "The host revoked your access. Ask the host to share the project again.",
  PREVIEW_SESSION_EXPIRED: "This viewing session expired. Retry to open a new session.",
  PREVIEW_DISCONNECTED:
    "The connection to the host computer dropped or could not be made. Nearby, Amble tries the local network first and only then the relay; if both fail, check that Amble is running on the host, that this device is on the same network, and that the firewall allows Amble.",
  PREVIEW_APP_STOPPED: "App not running. Start it again when ready.",
  PREVIEW_STOP_FAILED: "The host could not stop this app. Retry to check it again.",
  PREVIEW_REMOTE_AUTHORITY_UNAVAILABLE: "Pair this device with the host computer, then retry.",
  PREVIEW_FULL_ACCESS_REQUIRED: "Pair this device again with Full Access, then retry.",
  PREVIEW_PAIRING_REFUSED: "Pair this device with the host computer again, then retry.",
  PREVIEW_CLIENT_UNAVAILABLE:
    "Private Studio viewing is unavailable here. Reload Amble or open the project in the Amble desktop or Android app.",
  PREVIEW_ACCESS_UNAVAILABLE:
    "The host computer can't show app previews in the browser right now. Check it and try again.",
  PREVIEW_CLOSE_UNAVAILABLE:
    "The previous viewing session could not close. Retry to finish closing it.",
  PREVIEW_POPUP_BLOCKED:
    "This app's sign-in popup needs preview integration. Ask its owner to configure an app-owned sign-in helper, then start sign-in again in the app.",
};
/** Failures that only a new pairing with the host fixes. */
const pairingFailures = new Set([
  "PREVIEW_REMOTE_AUTHORITY_UNAVAILABLE",
  "PREVIEW_FULL_ACCESS_REQUIRED",
  "PREVIEW_PAIRING_REFUSED",
]);
/** Mounted only for those failures, so other viewer states need no add-computer flow. */
function PairingFailureStatus({
  code,
  serverId,
  onRetry,
}: {
  code: string;
  serverId: string;
  onRetry?: () => void;
}) {
  const pairComputer = useAddHost();
  // Only a missing pairing is filled from the account; an existing one is never replaced here.
  const account = useAccountPairing(
    serverId,
    code === "PREVIEW_REMOTE_AUTHORITY_UNAVAILABLE",
    onRetry,
  );
  return (
    <RemoteStudioStatus
      loading={account?.pairing ?? false}
      loadingMessage="Pairing through your account."
      code={code}
      message={account?.failure ?? failures[code] ?? ""}
      onRetry={onRetry}
      onPairComputer={pairComputer}
      accountPairing={account}
    />
  );
}
function StudioStatus({
  loading,
  code,
  cause,
  serverId,
  allowance,
  onRetry,
}: {
  loading: boolean;
  code: string;
  cause?: string;
  serverId: string;
  allowance: ReturnType<typeof useInlineAllowanceStatus>;
  onRetry?: () => void;
}) {
  if (!loading && pairingFailures.has(code))
    return <PairingFailureStatus code={code} serverId={serverId} onRetry={onRetry} />;
  return (
    <RemoteStudioStatus
      key={loading ? "loading" : code}
      loading={loading}
      code={code}
      message={withCause(failures[code], cause)}
      allowance={allowance}
      onRetry={onRetry}
    />
  );
}
function withCause(message: string | undefined, cause: string | undefined): string {
  return cause ? `${message ?? ""} ${cause}`.trim() : (message ?? "");
}
function safeFailure(error: unknown): string {
  let text = "";
  if (error instanceof Error) text = error.message;
  else if (typeof error === "string") text = error;
  const code = text.match(/\bPREVIEW_[A-Z_]+\b/)?.[0];
  return code && Object.hasOwn(failures, code) ? code : "PREVIEW_DISCONNECTED";
}

function useCountdown(deadline: number | undefined, active: boolean) {
  const parentActive = useRetainedPanelActive();
  const visible = active && parentActive;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!deadline || !visible) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline, visible]);
  return deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
}

/** Owns only the private viewer lease. The workspace tab persists its public service target. */
export function RemoteStudioSession({
  target,
  browserId,
  bridge,
  children,
  initialViewport,
  active = true,
}: {
  target: RemoteStudioTarget;
  browserId: string;
  bridge: RemoteStudioBridge | null;
  children: ReactNode;
  initialViewport?: BrowserViewport;
  active?: boolean;
}) {
  const connected = useHostRuntimeIsConnected(target.serverId);
  const viewportRef = useRef(initialViewport);
  viewportRef.current = initialViewport;
  const [attempt, retry] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [failure, setFailure] = useState("PREVIEW_DISCONNECTED");
  const [failureCause, setFailureCause] = useState<string | undefined>();
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [authentication, setAuthentication] = useState<PreviewAuthenticationPort>();
  const [idleDeadlineAt, setIdleDeadlineAt] = useState<number | undefined>();
  const [keepError, setKeepError] = useState(false);
  const [keepBusy, setKeepBusy] = useState(false);
  const [idleStopFailed, setIdleStopFailed] = useState(false);
  const secondsLeft = useCountdown(idleDeadlineAt, active);
  const viewerRef = useRef<string | undefined>(undefined);
  const keepPending = useRef<string | undefined>(undefined);
  const pendingCleanup = useRef<{ bridge: RemoteStudioBridge; viewerId: string }[]>([]);
  useEffect(() => {
    let disposed = false;
    let viewerId: string | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setState("loading");
    setAuthentication(undefined);
    setIdleDeadlineAt(undefined);
    setKeepError(false);
    setKeepBusy(false);
    keepPending.current = undefined;
    setIdleStopFailed(false);
    setPopupBlocked(false);
    setPreviewSessionFailure(browserId, null);
    const reportFailure = (code: string, cause?: string) => {
      if (disposed) return;
      setFailure(code);
      setFailureCause(cause);
      setPreviewSessionFailure(browserId, code);
    };
    const flushCleanup = async () => {
      for (const pending of pendingCleanup.current) {
        try {
          await pending.bridge.close({ viewerId: pending.viewerId });
        } catch {
          throw new Error("PREVIEW_CLOSE_UNAVAILABLE");
        }
        pendingCleanup.current = pendingCleanup.current.filter((value) => value !== pending);
      }
    };
    const close = async () => {
      // Remove before unmount: a resident guest must never survive its owning lease.
      useBrowserStore.getState().removeBrowser(browserId);
      if (viewerId && bridge) pendingCleanup.current.push({ bridge, viewerId });
      viewerId = undefined;
      viewerRef.current = undefined;
      if (!disposed) setAuthentication(undefined);
      await flushCleanup();
    };
    const poll = async () => {
      if (disposed || !viewerId || !bridge) return;
      try {
        const value = await bridge.state({ viewerId });
        if (disposed) return;
        if (!["loading", "ready"].includes(value.state)) {
          reportFailure(
            safeFailure(
              value.code ?? (value.state === "stopped" ? "PREVIEW_APP_STOPPED" : undefined),
            ),
          );
          await close();
          if (!disposed) setState("error");
          return;
        }
        setPopupBlocked(value.code === "PREVIEW_POPUP_BLOCKED");
        setIdleStopFailed(value.idleStopFailed === true);
        setIdleDeadlineAt((current) =>
          current && value.idleDeadlineAt
            ? Math.max(current, value.idleDeadlineAt)
            : value.idleDeadlineAt,
        );
        timer = setTimeout(() => void poll(), 1000);
      } catch (error) {
        if (!disposed) {
          reportFailure(safeFailure(error), routeCauseOf(error));
          void close().catch(() => reportFailure("PREVIEW_CLOSE_UNAVAILABLE"));
          setState("error");
        }
      }
    };
    void (async () => {
      try {
        if (!bridge) throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
        await flushCleanup();
        if (disposed) return;
        const viewer = await bridge.open({
          serverId: target.serverId,
          target: { workspaceId: target.workspaceId, scriptName: target.scriptName },
          browserId,
          ...(bridge.renderedFrame && target.initialPath
            ? { initialPath: target.initialPath }
            : {}),
        });
        if (disposed) {
          pendingCleanup.current.push({ bridge, viewerId: viewer.viewerId });
          await flushCleanup();
          return;
        }
        viewerId = viewer.viewerId;
        viewerRef.current = viewer.viewerId;
        setAuthentication(bridge.authentication?.(viewer.viewerId));
        const viewport =
          useBrowserStore.getState().browsersById[browserId]?.viewport ?? viewportRef.current;
        useBrowserStore.getState().restorePrivateBrowser({
          browserId,
          url:
            target.initialPath && !bridge.renderedFrame
              ? resolvePreviewNavigationUrl(viewer.url, target.initialPath)
              : viewer.url,
          partition: viewer.partition,
        });
        if (viewport) useBrowserStore.getState().setBrowserViewport(browserId, viewport);
        useBrowserStore.getState().updateBrowser(browserId, { isLoading: true });
        setState("ready");
        void poll();
      } catch (error) {
        if (!disposed) {
          reportFailure(safeFailure(error), routeCauseOf(error));
          void close().catch(() => reportFailure("PREVIEW_CLOSE_UNAVAILABLE"));
          setState("error");
        }
      }
    })();
    return () => {
      disposed = true;
      setPreviewSessionFailure(browserId, null);
      clearTimeout(timer);
      void close().catch(() => console.warn("PREVIEW_CLOSE_UNAVAILABLE"));
    };
  }, [
    bridge,
    browserId,
    target.serverId,
    target.workspaceId,
    target.scriptName,
    target.initialPath,
    connected,
    attempt,
  ]);
  const retrySession = useCallback(() => retry((value) => value + 1), []);
  const keepRunning = useCallback(async () => {
    const viewerId = viewerRef.current;
    if (!viewerId || !bridge?.keepRunning || keepPending.current === viewerId) return;
    keepPending.current = viewerId;
    setKeepBusy(true);
    try {
      const result = await bridge.keepRunning({ viewerId });
      if (viewerRef.current === viewerId) {
        setIdleDeadlineAt(result.idleDeadlineAt);
        setKeepError(false);
        setIdleStopFailed(false);
      }
    } catch {
      if (viewerRef.current === viewerId) setKeepError(true);
    } finally {
      if (keepPending.current === viewerId) keepPending.current = undefined;
      if (viewerRef.current === viewerId) setKeepBusy(false);
    }
  }, [bridge]);
  const handleKeepRunning = useCallback(() => void keepRunning(), [keepRunning]);
  const allowance = useInlineAllowanceStatus(
    state === "error" ? { surface: "preview", code: failure, serverId: target.serverId } : null,
  );
  let idleMessage = "Stopping idle app...";
  if (idleStopFailed)
    idleMessage = "Automatic app stop failed. Keep running to reset its idle timer.";
  else if (secondsLeft !== null && secondsLeft > 0) idleMessage = `App stops in ${secondsLeft}s`;
  if (state === "ready")
    return (
      <View style={styles.readyRoot}>
        <PreviewAuthenticationSurface
          port={authentication}
          title={target.scriptName}
          active={active}
        />
        {idleStopFailed || (secondsLeft !== null && secondsLeft <= 30) ? (
          <View style={styles.status}>
            <Text accessibilityLiveRegion="polite" style={styles.text}>
              {idleMessage}
            </Text>
            {(idleStopFailed || (secondsLeft !== null && secondsLeft > 0)) &&
            bridge?.keepRunning ? (
              <Button loading={keepBusy} onPress={handleKeepRunning}>
                Keep running
              </Button>
            ) : null}
            {keepError ? (
              <Text accessibilityRole="alert" style={styles.text}>
                Could not keep the app running. Retry or reopen Studio.
              </Text>
            ) : null}
          </View>
        ) : null}
        {popupBlocked ? (
          <View testID="remote-studio-popup-blocked" style={styles.status}>
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.text}>
              {failures.PREVIEW_POPUP_BLOCKED}
            </Text>
          </View>
        ) : null}
        {children}
      </View>
    );
  return (
    <StudioStatus
      loading={state === "loading"}
      code={failure}
      cause={failureCause}
      serverId={target.serverId}
      allowance={allowance}
      onRetry={state === "error" && bridge ? retrySession : undefined}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  readyRoot: { flex: 1, minHeight: 0 },
  status: { padding: theme.spacing[4], gap: theme.spacing[3] },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
