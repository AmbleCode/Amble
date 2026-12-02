export type DeviceKind = "app" | "desktop" | "host" | "viewer";

export type ErrorSeverity = "info" | "warning" | "error" | "fatal";

export type ErrorTransport = "local" | "direct" | "relay" | "socket" | "unknown";

export type ErrorResolutionState = "open" | "retrying" | "resolved" | "dismissed" | "superseded";

export type ErrorAction = "retry" | "regrant" | "restart" | "copy";

export interface DeviceErrorEntry {
  id: string;
  at: string;
  deviceKind: DeviceKind;
  deviceId: string;
  deviceLabel: string;
  code: string;
  severity: ErrorSeverity;
  projectId: string | null;
  sessionId: string | null;
  workspaceId: string | null;
  transport: ErrorTransport;
  resolutionState: ErrorResolutionState;
  userMessage: string;
  context: Record<string, string>;
}

export interface ErrorHistoryFilters {
  deviceId?: string | null;
  code?: string | null;
  from?: string | null;
  to?: string | null;
  resolution?: ErrorResolutionState | "all" | null;
}

export interface ErrorHistoryDeviceGroup {
  deviceId: string;
  deviceLabel: string;
  deviceKind: DeviceKind;
  entries: DeviceErrorEntry[];
}

export interface ErrorHistoryAuthorizedScope {
  projectIds: readonly string[];
  sessionIds: readonly string[];
}
