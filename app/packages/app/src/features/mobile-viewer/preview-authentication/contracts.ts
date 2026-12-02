import type {
  PreviewAuthIntent,
  PreviewAuthResponse,
} from "@getpaseo/protocol/preview-authentication";
export interface PreviewAuthControl {
  operation: "status" | "begin" | "complete" | "cancel";
  attemptId?: string;
  intent?: PreviewAuthIntent;
}
/** Bound by its owner to one device, target, lease and current document. */
export interface PreviewAuthenticationPort {
  control(input: PreviewAuthControl, signal?: AbortSignal): Promise<PreviewAuthResponse>;
  launch?(attemptId: string): Promise<void>;
  onReturn?(listener: (attemptId: string) => void): () => void;
}
export interface PreviewAuthLaunch {
  start(url: string): void | Promise<void>;
  close(): void;
}
export interface PreviewAuthLauncher {
  prepare(attemptId: string, returned: () => void): PreviewAuthLaunch;
}
export interface PreviewAuthState {
  phase:
    | "idle"
    | "ready"
    | "waiting"
    | "returning"
    | "returned"
    | "cancelled"
    | "expired"
    | "failed"
    | "unavailable";
  providerLabel?: string;
  hostname?: string;
  code?: string;
  /** A status read failed before any app sign-in intent or attempt was observed. */
  failureContext?: "status";
}
