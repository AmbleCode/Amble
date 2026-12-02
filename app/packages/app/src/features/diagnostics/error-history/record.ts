import { useErrorHistoryStore, type ErrorHistoryStore } from "./store";
import type { DeviceErrorEntry, DeviceKind, ErrorSeverity, ErrorTransport } from "./types";

export interface ErrorHistoryDeviceIdentity {
  clientId?: string | null;
  label?: string | null;
}

export interface RecordDeviceErrorInput {
  code: string;
  deviceKind?: DeviceKind;
  deviceId?: string;
  deviceLabel?: string;
  severity?: ErrorSeverity;
  projectId?: string | null;
  sessionId?: string | null;
  connectionId?: string | null;
  workspaceId?: string | null;
  transport?: ErrorTransport;
  context?: Record<string, string>;
  at?: string;
}

let deviceIdentity: { clientId: string | null; label: string } = {
  clientId: null,
  label: "This device",
};

export function setErrorHistoryDeviceIdentity(identity: ErrorHistoryDeviceIdentity): void {
  const clientId = identity.clientId?.trim();
  const label = identity.label?.trim();
  deviceIdentity = {
    clientId: clientId && clientId.length > 0 ? clientId : deviceIdentity.clientId,
    label: label && label.length > 0 ? label : deviceIdentity.label,
  };
}

export function resetErrorHistoryDeviceIdentity(): void {
  deviceIdentity = { clientId: null, label: "This device" };
}

export function resolveDeviceFields(input: RecordDeviceErrorInput): {
  deviceKind: DeviceKind;
  deviceId: string;
  deviceLabel: string;
} {
  const deviceKind = input.deviceKind ?? "app";
  const serverId = input.context?.serverId?.trim();
  const explicitId = input.deviceId?.trim();
  let deviceId: string;
  if (explicitId && explicitId.length > 0) {
    deviceId = explicitId;
  } else if (deviceKind === "host" && serverId) {
    deviceId = `host:${serverId}`;
  } else {
    deviceId = `client:${deviceIdentity.clientId ?? "this-device"}`;
  }
  const explicitLabel = input.deviceLabel?.trim();
  let deviceLabel: string;
  if (explicitLabel && explicitLabel.length > 0) {
    deviceLabel = explicitLabel;
  } else if (deviceKind === "host") {
    deviceLabel = input.context?.hostLabel?.trim() || serverId || "Computer";
  } else {
    deviceLabel = deviceIdentity.label;
  }
  return { deviceKind, deviceId, deviceLabel };
}

export function recordDeviceError(
  input: RecordDeviceErrorInput,
  store: ErrorHistoryStore = useErrorHistoryStore,
): DeviceErrorEntry {
  const { deviceKind, deviceId, deviceLabel } = resolveDeviceFields(input);
  return store.getState().record({
    code: input.code,
    deviceKind,
    deviceId,
    deviceLabel,
    severity: input.severity,
    projectId: input.projectId ?? null,
    sessionId: input.sessionId ?? input.connectionId ?? null,
    workspaceId: input.workspaceId ?? null,
    transport: input.transport ?? "unknown",
    context: input.context,
    at: input.at,
  });
}
