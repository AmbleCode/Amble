import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import type {
  StreamDesktopAvailability,
  StreamDesktopGrant,
  StreamDesktopProtocol,
  StreamDesktopUnavailableReason,
} from "@getpaseo/protocol/whole-desktop";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { remoteAppStyles } from "./styles";

/**
 * Whole-desktop entry for the preview chooser, beside the per-app remote
 * sources. The host advertises `streamWholeDesktop` for its desktop source;
 * until then (and whenever the probe reports a reason) the section
 * states why instead of rendering a control that cannot work.
 *
 * The open action is injected by the whole-desktop feature. Unsupported native
 * surfaces omit it and explain that limitation. Authority comes from the host's
 * existing owner/account/developer connection access, independently of app grants.
 * This is a generic host mirror; the specific-app iOS LAN policy does not apply.
 */
export interface RemoteDesktopSectionProps {
  serverId: string;
  /** Opens the host desktop with the host-reported protocol and least-privilege grant. */
  onOpen?(input: { protocol: StreamDesktopProtocol; grant: StreamDesktopGrant }): void;
  /** The Open App chooser only offers desktops the host can open now. */
  launcherOnly?: boolean;
  computerName?: string;
  /** Lets the dedicated desktop screen offer exact host-enumerated sources before capture. */
  onAvailabilityChange?(availability: StreamDesktopAvailability | null): void;
  hideStart?: boolean;
}

export type RemoteDesktopEntryState =
  | { kind: "unsupported" }
  | { kind: "offline" }
  | { kind: "loading" }
  | { kind: "error" }
  | {
      kind: "unavailable";
      reason: StreamDesktopUnavailableReason;
      nativeHostState?: StreamDesktopAvailability["nativeHostState"];
    }
  | { kind: "available"; protocol: StreamDesktopProtocol };

export const REMOTE_DESKTOP_UNSUPPORTED_MESSAGE =
  "Remote Desktop isn't available on this computer's host. Update the host, or open one of your apps.";
export const REMOTE_DESKTOP_OFFLINE_MESSAGE = "Connect to this computer to use remote desktop.";
export const REMOTE_DESKTOP_LOADING_MESSAGE = "Checking remote desktop…";
export const REMOTE_DESKTOP_ERROR_MESSAGE =
  "Remote Desktop status is unavailable right now. Try again later.";
export const REMOTE_DESKTOP_VIEWER_PENDING_MESSAGE =
  "Remote Desktop is available on this host. This app build can't open it yet.";

export const REMOTE_DESKTOP_REASON_MESSAGES: Record<StreamDesktopUnavailableReason, string> = {
  "guacd-missing": "The remote desktop service is not running on this computer.",
  "guacd-version-unsupported": "This computer's desktop service needs an update.",
  "server-disabled": "This host's remote-display server is turned off.",
  "target-unreachable": "This host's remote-display server is unreachable.",
  "credentials-missing": "This host has no remote-desktop credentials yet.",
  "not-configured": "Remote Desktop is not configured on this host.",
  "platform-unsupported": "This host's operating system cannot serve remote desktop.",
  "access-denied": "This device does not have access to this host's desktop.",
  "host-offline": "This host is offline.",
};

/**
 * Chooses the entry state from the feature gate, connection and probe result.
 * Pure so the gated states are testable without mounting the section. Priority
 * is unsupported, then connection, then the host's own availability report.
 */
export function resolveRemoteDesktopEntryState(input: {
  supported: boolean;
  connected: boolean;
  availability: StreamDesktopAvailability | null;
  failed: boolean;
}): RemoteDesktopEntryState {
  if (!input.connected) return { kind: "offline" };
  if (!input.supported) return { kind: "unsupported" };
  if (input.failed) return { kind: "error" };
  if (!input.availability) return { kind: "loading" };
  if (input.availability.available && input.availability.protocol) {
    return { kind: "available", protocol: input.availability.protocol };
  }
  return {
    kind: "unavailable",
    reason: input.availability.reason ?? "not-configured",
    nativeHostState: input.availability.nativeHostState,
  };
}

function RemoteDesktopStartButton({
  protocol,
  onOpen,
}: {
  protocol: StreamDesktopProtocol;
  onOpen(input: { protocol: StreamDesktopProtocol; grant: StreamDesktopGrant }): void;
}) {
  const start = useCallback(() => onOpen({ protocol, grant: "desktop-view" }), [onOpen, protocol]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Start Remote Desktop"
      onPress={start}
      style={remoteAppStyles.retry}
    >
      <Text style={remoteAppStyles.retryText}>Start</Text>
    </Pressable>
  );
}

export function RemoteDesktopSection({
  serverId,
  onOpen,
  launcherOnly = false,
  computerName,
  onAvailabilityChange,
  hideStart = false,
}: RemoteDesktopSectionProps) {
  const supported = useHostFeature(serverId, "streamWholeDesktop");
  // The host advertises `streamRemoteApp` only while its capture engine is registered, and the
  // desktop registers after the client connects. Re-checking when it flips replaces a status
  // that was read before the engine arrived ("capture is reconnecting") with the live one.
  const engineAdvertised = useHostFeature(serverId, "streamRemoteApp");
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const [availability, setAvailability] = useState<StreamDesktopAvailability | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!supported || !client || !isConnected) {
      setAvailability(null);
      setFailed(false);
      onAvailabilityChange?.(null);
      return;
    }
    let disposed = false;
    // A refresh keeps the last status on the parent until the new one lands, so the settings it
    // shows stay mounted and keep their unsaved edits. The screen clears it when the host changes.
    setAvailability(null);
    setFailed(false);
    void client
      .getDesktopStatus()
      .then((payload) => {
        if (!disposed) {
          setAvailability(payload.availability);
          onAvailabilityChange?.(payload.availability);
        }
        return undefined;
      })
      .catch(() => {
        if (!disposed) {
          setAvailability(null);
          setFailed(true);
          onAvailabilityChange?.(null);
        }
      });
    return () => {
      disposed = true;
    };
  }, [client, isConnected, supported, serverId, onAvailabilityChange, engineAdvertised]);

  const state = resolveRemoteDesktopEntryState({
    supported,
    connected: isConnected && !!client,
    availability,
    failed,
  });

  // Keep unavailable reasons on the dedicated desktop/settings surfaces, but
  // never offer an unready or unauthorized desktop in Open App.
  if (launcherOnly && (state.kind !== "available" || !onOpen)) return null;
  if (hideStart && state.kind === "available") return null;

  return (
    <View style={remoteAppStyles.section} testID="remote-desktop-section">
      <Text style={remoteAppStyles.sectionTitle}>
        {computerName ? `Remote Desktop · ${computerName}` : "Remote Desktop"}
      </Text>
      {state.kind === "available" ? (
        <View style={remoteAppStyles.sectionRow}>
          <View style={remoteAppStyles.sectionContent}>
            <Text style={remoteAppStyles.sectionRowTitle}>This computer</Text>
            <Text style={remoteAppStyles.sectionNote}>{state.protocol.toUpperCase()}</Text>
          </View>
          {onOpen && !hideStart ? (
            <RemoteDesktopStartButton protocol={state.protocol} onOpen={onOpen} />
          ) : (
            <Text style={remoteAppStyles.sectionNote}>{REMOTE_DESKTOP_VIEWER_PENDING_MESSAGE}</Text>
          )}
        </View>
      ) : (
        <Text style={remoteAppStyles.sectionNote} testID={`remote-desktop-${state.kind}`}>
          {desktopStateMessage(state)}
        </Text>
      )}
    </View>
  );
}

export function desktopStateMessage(state: RemoteDesktopEntryState): string {
  switch (state.kind) {
    case "unsupported":
      return REMOTE_DESKTOP_UNSUPPORTED_MESSAGE;
    case "offline":
      return REMOTE_DESKTOP_OFFLINE_MESSAGE;
    case "loading":
      return REMOTE_DESKTOP_LOADING_MESSAGE;
    case "error":
      return REMOTE_DESKTOP_ERROR_MESSAGE;
    case "unavailable":
      if (state.nativeHostState === "disconnected")
        return "Amble desktop capture is reconnecting on this computer. Refresh its status in a moment.";
      if (state.nativeHostState === "no-screens")
        return "No desktop screen is available on this computer.";
      return REMOTE_DESKTOP_REASON_MESSAGES[state.reason];
    case "available":
      return `${state.protocol.toUpperCase()} ready`;
  }
}
