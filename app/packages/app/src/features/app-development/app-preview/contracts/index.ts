import type { PreviewOffer } from "@getpaseo/protocol/client-preview";
import type { PreviewReportContext } from "@getpaseo/protocol/preview-report-context";
import type { RenderedPreviewInput } from "@getpaseo/protocol/rendered-preview";
import type {
  PreviewAuthIntent,
  PreviewAuthResponse,
} from "@getpaseo/protocol/preview-authentication";
export interface HostedPreviewAuthControl {
  operation: "status" | "begin" | "complete" | "cancel";
  attemptId?: string;
  intent?: PreviewAuthIntent;
}
export interface HostedPreviewAuthenticationPort {
  control(input: HostedPreviewAuthControl, signal?: AbortSignal): Promise<PreviewAuthResponse>;
  launch?(attemptId: string): Promise<void>;
  onReturn?(listener: (attemptId: string) => void): () => void;
}

/** UI-free declarations of existing preview owners; no React, runtime aliases or host imports. */
export interface RemoteStudioBridge {
  authentication?(viewerId: string): HostedPreviewAuthenticationPort | undefined;
  open(input: {
    serverId: string;
    target: { workspaceId: string; scriptName: string };
    browserId: string;
    initialPath?: string;
    /** Rendered viewers only; defaults to 1280x720. */
    viewport?: { width: number; height: number };
  }): Promise<{ viewerId: string; url: string; partition: string }>;
  close(input: { viewerId: string }): Promise<void>;
  state(input: {
    viewerId: string;
  }): Promise<{ state: string; code?: string; idleDeadlineAt?: number; idleStopFailed?: boolean }>;
  keepRunning?(input: { viewerId: string }): Promise<{ idleDeadlineAt: number }>;
  attachFrame?(input: { viewerId: string; frame: HTMLIFrameElement | null }): void;
  renderedFrame?(input: { viewerId: string }): Promise<Uint8Array>;
  renderedFrameDelayMs?(viewerId: string): number;
  renderedVideoStream?(viewerId: string): MediaStream | null;
  renderedInput?(input: { viewerId: string; event: RenderedPreviewInput }): Promise<void>;
}
export interface HostedByteChannel {
  send(data: string | ArrayBuffer): Promise<void>;
  message(listener: (data: string | ArrayBuffer) => void): () => void;
  closed(listener: (code: number) => void): () => void;
  close(): void;
}
export interface HostedPreviewTarget {
  workspaceId: string;
  scriptName: string;
}
export interface HostedPreviewAuthority {
  offer: PreviewOffer;
  credential: string;
}
export interface HostedPreviewPorts {
  openChannel(offer: PreviewOffer, signal?: AbortSignal): Promise<HostedByteChannel>;
  exchange(channel: HostedByteChannel, request: unknown): Promise<unknown>;
}
export interface HostedPreviewSession {
  expiresAt: number;
  authentication(
    input: HostedPreviewAuthControl,
    renderId: string,
    callSignal?: AbortSignal,
  ): Promise<PreviewAuthResponse>;
  state(): Promise<{
    state: string;
    code?: string;
    idleDeadlineAt: number | undefined;
    idleStopFailed: boolean;
    idleSettings?: import("@getpaseo/protocol/preview-idle").PreviewIdleSettings;
  }>;
  reportContext?(): Promise<PreviewReportContext | undefined>;
  keepRunning(): Promise<{ idleDeadlineAt: number }>;
  connect(): Promise<HostedByteChannel>;
  renderOpen(
    width: number,
    height: number,
    initialPath?: string,
  ): Promise<{
    type: "lyre.preview.render.opened";
    renderId: string;
    width: number;
    height: number;
  }>;
  renderFrame(renderId: string): Promise<Uint8Array>;
  renderVideo(renderId: string, sessionId: string): Promise<void>;
  renderInput(renderId: string, event: RenderedPreviewInput): Promise<void>;
  renderClose(renderId: string): Promise<void>;
  close(): Promise<void>;
}
export type HostedPreviewTransportFactory = (ports: HostedPreviewPorts) => {
  open(
    authority: HostedPreviewAuthority,
    target: HostedPreviewTarget,
    signal?: AbortSignal,
    options?: { persistentFrames?: boolean },
  ): Promise<HostedPreviewSession>;
  openAppOnly(
    authority: HostedPreviewAuthority,
    signal?: AbortSignal,
    options?: { persistentFrames?: boolean },
  ): Promise<HostedPreviewSession>;
};
