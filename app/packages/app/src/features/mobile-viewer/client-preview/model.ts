import type { ClientPreviewBridge } from "./contracts";
import type { PreviewStreamScope } from "@getpaseo/protocol/client-preview";
import { recordDeviceError } from "@/features/diagnostics/error-history/record";
import { clientPreviewInvitationLink, parseClientPreviewInvitation } from "./invitation";
import { isTeamInvitationLink, parseTeamInvitation } from "./team-invitation";

type HostState = Awaited<ReturnType<ClientPreviewBridge["hostState"]>>;
type Connection = Awaited<ReturnType<ClientPreviewBridge["connections"]>>[number];
const failureDetails: Record<string, string> = {
  RUNTIME_PROFILE_UNSUPPORTED:
    "App previews on iPhone require iOS 18.4 or later. Update iOS to continue.",
  E2EE_UPDATE_REQUIRED: "Update the host and this app to use this secure connection.",
  E2EE_PROTOCOL_ERROR: "The secure connection was rejected. Reconnect and retry.",
  E2EE_HANDSHAKE_TIMEOUT: "The secure connection timed out. Check the host and retry.",
  PREVIEW_INVITATION_INVALID:
    "The app invitation is invalid or incomplete. Ask the host for a new link.",
  PREVIEW_ACCESS_DENIED: "Access was denied. Ask the host for a new app invitation.",
  PREVIEW_PAID_REQUIRED:
    "Remote viewing is unavailable. Check the host connection and sign-in. Remote viewing off the local network is available on Amble Premium and above; the local network still works. Remote chat and images are still available.",
  PREVIEW_ACCESS_REVOKED: "The host revoked this app. Ask the host to share it again.",
  PREVIEW_SESSION_EXPIRED: "This viewing session expired. Close it and start the app again.",
  PREVIEW_SOURCE_CHANGED: "The host changed the app for viewers. Opening the selected app.",
  PREVIEW_LAUNCH_FAILED: "The host could not start the app. Check its service logs.",
  PREVIEW_CONNECTION_TIMEOUT: "The host did not respond. Check the connection and retry.",
  PREVIEW_DISCONNECTED: "The host disconnected. Reconnect and start the app again.",
  PREVIEW_APP_STOPPED: "The app stopped. Start it again when ready.",
  PREVIEW_STOP_FAILED: "The host could not stop this app. Retry to check it again.",
  PREVIEW_HOST_UNAVAILABLE: "The built-in host is unavailable. Reconnect it and retry.",
  PREVIEW_SECURE_STORAGE_UNAVAILABLE:
    "Secure device storage is unavailable. Unlock the device and retry.",
};
export function failureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  const code = message.match(/\b(?:PREVIEW|E2EE|RUNTIME)_[A-Z_]+\b/)?.[0];
  return code && Object.hasOwn(failureDetails, code)
    ? `${code} · ${failureDetails[code]}`
    : "PREVIEW_CLIENT_FAILED · The request failed. Check the host connection and retry.";
}
export function failureCode(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  const candidate = message.match(/\b(?:PREVIEW|E2EE|RUNTIME)_[A-Z_]+\b/)?.[0];
  return candidate && Object.hasOwn(failureDetails, candidate)
    ? candidate
    : "PREVIEW_CLIENT_FAILED";
}
export type Viewer = Awaited<ReturnType<ClientPreviewBridge["open"]>> & { browserId: string };
export interface ClientPreviewSnapshot {
  host: HostState | null;
  connections: Connection[];
  connectionsLoaded: boolean;
  connectionsFailed: boolean;
  busy: boolean;
  error: string | null;
  invitation: string | null;
  viewer: Viewer | null;
  viewerState: Awaited<ReturnType<ClientPreviewBridge["state"]>> | null;
  /** The exact admitted saved connection the retained viewer belongs to, if any. */
  activeConnectionId: string | null;
}

/** Only public connection metadata lives here. Durable credentials remain in main. */
export function createClientPreviewModel(
  bridge: ClientPreviewBridge,
  browsers: {
    create(): string;
    ready(viewer: Viewer): void;
    remove(browserId: string): void;
  },
  options: { viewerOnly?: boolean; expanded?: boolean } = {},
) {
  let snapshot: ClientPreviewSnapshot = {
    host: null,
    connections: [],
    connectionsLoaded: false,
    connectionsFailed: false,
    busy: false,
    error: null,
    invitation: null,
    viewer: null,
    viewerState: null,
    activeConnectionId: null,
  };
  let closed = false;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  function publish(patch: Partial<ClientPreviewSnapshot>) {
    if (closed) return;
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener());
  }
  function recordViewerFailure(connectionId: string | null, code: string): void {
    if (!connectionId) return;
    recordDeviceError({
      code: failureCode(new Error(code)),
      deviceKind: "viewer",
      deviceId: `viewer:${connectionId}`,
      connectionId,
    });
  }
  async function run(operation: () => Promise<void>, onError?: (error: unknown) => void) {
    if (snapshot.busy || closed) return;
    publish({ busy: true, error: null });
    try {
      await operation();
    } catch (error) {
      onError?.(error);
      publish({
        error: failureMessage(error),
      });
    } finally {
      publish({ busy: false });
    }
  }
  async function refresh() {
    const [host, connections] = await Promise.allSettled([
      options.viewerOnly ? Promise.resolve(null) : bridge.hostState(),
      bridge.connections(),
    ]);
    publish({
      connectionsLoaded: true,
      connectionsFailed: connections.status === "rejected",
      host: host.status === "fulfilled" ? host.value : null,
      connections: connections.status === "fulfilled" ? connections.value : [],
      error:
        connections.status === "rejected"
          ? "PREVIEW_CLIENT_FAILED · Saved connections could not be loaded."
          : null,
    });
  }
  async function stopViewer() {
    generation++;
    clearTimeout(timer);
    const viewer = snapshot.viewer;
    // Remove the record before unmount so BrowserPane disposes, rather than parks, its guest.
    if (viewer) browsers.remove(viewer.browserId);
    publish({ viewer: null, viewerState: null, activeConnectionId: null });
    if (viewer) {
      await bridge.close({ viewerId: viewer.viewerId });
    }
  }
  async function poll(viewer: Viewer, current: number, connectionId: string | null) {
    if (closed || current !== generation) return;
    try {
      const state = await bridge.state({ viewerId: viewer.viewerId });
      if (closed || current !== generation) return;
      if (state.code === "PREVIEW_SOURCE_CHANGED" && connectionId) {
        if (snapshot.busy) {
          timer = setTimeout(() => {
            void poll(viewer, current, connectionId);
          }, 100);
        } else {
          await model.open(connectionId);
        }
        return;
      }
      if (state.code === "PREVIEW_VIEWER_CLOSED") {
        await stopViewer();
        return;
      }
      if (state.state === "disconnected") {
        recordViewerFailure(connectionId, state.code ?? "PREVIEW_DISCONNECTED");
      }
      publish({ viewerState: state });
      if (state.state === "ready" || state.state === "loading") {
        timer = setTimeout(() => {
          void poll(viewer, current, connectionId);
        }, 1000);
      }
    } catch {
      if (current === generation) {
        recordViewerFailure(connectionId, "PREVIEW_DISCONNECTED");
        publish({ viewerState: { state: "disconnected" } });
      }
    }
  }
  const model = {
    getState: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh: () => run(refresh),
    approve(target: HostState["targets"][number], label: string, streamScope?: PreviewStreamScope) {
      return run(async () => {
        const invitation = await bridge.approve({
          workspaceId: target.workspaceId,
          scriptName: target.scriptName,
          label: label.trim() || "App viewer",
          ...(streamScope ? { streamScope } : {}),
        });
        publish({ invitation: clientPreviewInvitationLink(invitation) });
        await refresh();
      });
    },
    revoke(deviceId: string) {
      return run(async () => {
        await bridge.revoke({ deviceId });
        await refresh();
      });
    },
    enroll(text: string) {
      return run(async () => {
        // Main validates the complete offer and enrollment limits before network access.
        if (isTeamInvitationLink(text)) {
          if (!bridge.enrollTeam) throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
          const team = parseTeamInvitation(text);
          await bridge.enrollTeam({ code: team.code, offer: team.offer });
        } else {
          await bridge.enroll(parseClientPreviewInvitation(text));
        }
        await refresh();
      });
    },
    open(connectionId: string) {
      let openingGeneration: number | null = null;
      const admittedConnectionId = snapshot.connections.some(
        (connection) => connection.connectionId === connectionId,
      )
        ? connectionId
        : null;
      return run(
        async () => {
          await stopViewer();
          const current = generation;
          openingGeneration = current;
          const browserId = browsers.create();
          try {
            const input = {
              connectionId,
              browserId,
              ...(options.expanded === undefined ? {} : { expanded: options.expanded }),
            };
            let opened;
            try {
              opened = await bridge.open(input);
            } catch (error) {
              if (
                closed ||
                generation !== current ||
                failureCode(error) !== "PREVIEW_SOURCE_CHANGED"
              )
                throw error;
              // One retry for a host-confirmed switch during admission; denials never retry.
              opened = await bridge.open(input);
            }
            if (closed || generation !== current) {
              await bridge.close({ viewerId: opened.viewerId });
              browsers.remove(browserId);
              return;
            }
            const viewer = { ...opened, browserId };
            browsers.ready(viewer);
            publish({
              viewer,
              viewerState: { state: "loading" },
              activeConnectionId: admittedConnectionId,
            });
            void poll(viewer, current, admittedConnectionId);
          } catch (error) {
            browsers.remove(browserId);
            throw error;
          }
        },
        (error) => {
          if (!closed && openingGeneration === generation) {
            recordViewerFailure(admittedConnectionId, failureCode(error));
          }
        },
      );
    },
    stopViewer: () => run(stopViewer),
    close() {
      closed = true;
      unwatchSafety?.();
      void stopViewer().catch(() => {});
      listeners.clear();
    },
  };
  const unwatchSafety = bridge.onSafetyChanged?.(() => {
    void (async () => {
      const saved = await bridge.connections();
      if (closed) return;
      if (
        saved.some((entry) => entry.connectionId === snapshot.activeConnectionId && entry.blocked)
      )
        await stopViewer();
      await refresh();
    })().catch(() => {
      if (closed) return;
      void stopViewer().catch(() => {});
      publish({
        error: "PREVIEW_CREDENTIALS_UNAVAILABLE · Saved sender controls could not be confirmed.",
      });
    });
  });
  return model;
}
