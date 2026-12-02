import type {
  MutableDaemonConfig,
  MutableDaemonConfigPatch,
  RemoteDesktopStreamApp,
} from "@getpaseo/protocol/messages";

export const REMOTE_DESKTOP_STREAM_APP_KINDS = ["unity-project", "file", "command"] as const;

export type RemoteDesktopStreamAppKind = (typeof REMOTE_DESKTOP_STREAM_APP_KINDS)[number];

export const REMOTE_DESKTOP_STREAM_APP_KIND_LABELS: Record<RemoteDesktopStreamAppKind, string> = {
  "unity-project": "App",
  file: "File",
  command: "Command",
};

export interface RemoteDesktopSectionState {
  isVisible: boolean;
  isLoading: boolean;
  streamApps: RemoteDesktopStreamApp[];
}

/** Saved per-app streams are a separate capability from native whole-desktop viewing. */
export function getRemoteDesktopSectionState(input: {
  isConnected: boolean;
  supported: boolean;
  config: MutableDaemonConfig | null;
}): RemoteDesktopSectionState {
  return {
    isVisible: input.isConnected && input.supported,
    isLoading: input.isConnected && input.config === null,
    streamApps: input.config?.remoteDesktop?.streamApps ?? [],
  };
}

export interface RemoteDesktopStreamAppErrors {
  kind: string | null;
  targetRef: string | null;
  displayLabel: string | null;
}

export function isRemoteDesktopStreamAppKind(value: string): value is RemoteDesktopStreamAppKind {
  return (REMOTE_DESKTOP_STREAM_APP_KINDS as readonly string[]).includes(value);
}

export function validateRemoteDesktopStreamApp(input: {
  kind: string;
  targetRef: string;
  displayLabel: string;
}): RemoteDesktopStreamAppErrors {
  const targetRef = input.targetRef.trim();
  return {
    kind: isRemoteDesktopStreamAppKind(input.kind) ? null : "Choose an app kind",
    targetRef:
      targetRef.length > 0 && targetRef.length <= 500
        ? null
        : "Enter the app directory or file path on the host",
    displayLabel:
      input.displayLabel.trim().length <= 200 ? null : "Keep the label under 200 characters",
  };
}

export function hasRemoteDesktopStreamAppErrors(errors: RemoteDesktopStreamAppErrors): boolean {
  return errors.kind !== null || errors.targetRef !== null || errors.displayLabel !== null;
}

export function createRemoteDesktopPatch(input: {
  streamApps: RemoteDesktopStreamApp[];
}): MutableDaemonConfigPatch {
  return { remoteDesktop: { streamApps: input.streamApps } };
}

export function createRemoteDesktopStreamAppId(): string {
  return `stream_app_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
}
