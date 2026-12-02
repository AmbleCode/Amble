import type { HostedPreviewSession } from "../../../app-preview/contracts/index";
import type { RenderedPreviewInput } from "@getpaseo/protocol/rendered-preview";
import { previewError } from "../protocol";

/** Structural output composed by the extension; credentials/render IDs stay with this owner. */
export interface StudioPrivateRenderedLease {
  signal: AbortSignal;
  frameDelayMs: number;
  frame(): Promise<Uint8Array>;
  input(event: RenderedPreviewInput): Promise<void>;
  state(): ReturnType<HostedPreviewSession["state"]>;
  keepRunning(): ReturnType<HostedPreviewSession["keepRunning"]>;
  close(): Promise<void>;
}

/** Reuses the real rendered transport session, including lease, idle and source checks. */
export function createStudioHostedRenderedSessionFactory(deps: {
  openOwnerSession(input: {
    serverId: string;
    target: { workspaceId: string; scriptName: string };
    signal: AbortSignal;
  }): Promise<HostedPreviewSession>;
  persistentFrames(serverId: string): boolean;
}) {
  return async (input: {
    serverId: string;
    target: { workspaceId: string; scriptName: string };
    initialPath?: string;
    signal: AbortSignal;
  }): Promise<StudioPrivateRenderedLease> => {
    input.signal.throwIfAborted();
    const session = await deps.openOwnerSession(input);
    const controller = new AbortController();
    let renderId: string | undefined;
    let closed = false;
    let closing: Promise<void> | undefined;
    const releaseSession = async () => {
      try {
        if (renderId) await session.renderClose(renderId);
      } finally {
        await session.close();
      }
    };
    const close = (): Promise<void> => {
      if (closing) return closing;
      closed = true;
      input.signal.removeEventListener("abort", aborted);
      closing = Promise.resolve().then(releaseSession);
      controller.abort();
      return closing;
    };
    const aborted = () => {
      void close().catch(() => {});
    };
    const current = () => {
      if (closed || input.signal.aborted) throw previewError("PREVIEW_ACCESS_REVOKED");
    };
    input.signal.addEventListener("abort", aborted, { once: true });
    try {
      current();
      const opened = await session.renderOpen(1280, 720, input.initialPath);
      renderId = opened.renderId;
      if (closed || input.signal.aborted) await session.renderClose(renderId).catch(() => {});
      current();
      return {
        signal: controller.signal,
        frameDelayMs: deps.persistentFrames(input.serverId) ? 33 : 50,
        async frame() {
          current();
          const bytes = await session.renderFrame(renderId!);
          current();
          return bytes;
        },
        async input(event) {
          current();
          await session.renderInput(renderId!, event);
          current();
        },
        async state() {
          current();
          const state = await session.state();
          current();
          return state;
        },
        async keepRunning() {
          current();
          const result = await session.keepRunning();
          current();
          return result;
        },
        close,
      };
    } catch (error) {
      await close().catch(() => {});
      throw error;
    }
  };
}
