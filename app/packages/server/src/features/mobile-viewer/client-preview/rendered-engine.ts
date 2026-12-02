import { randomBytes } from "node:crypto";
import {
  RENDERED_PREVIEW_MAX_FRAME_BYTES,
  type RenderedPreviewEngineDaemonMessage,
  type RenderedPreviewEngineHostMessage,
  type RenderedPreviewInput,
} from "@getpaseo/protocol/rendered-preview";
import type { RenderedPreviewEngine } from "./rendered-sessions.js";
import type { PreviewAuthSignal } from "@getpaseo/protocol/preview-authentication";

/** A cold engine start unpacks and launches a Node server, so it outlasts frame requests. */
const IDE_START_TIMEOUT_MS = 45_000;

interface Pending {
  renderId: string;
  resolve(value: RenderedPreviewEngineHostMessage["payload"]): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
  disposeAbort?(): void;
}

/** A local daemon.manage owner session transports commands to Electron main. */
export class RenderedPreviewEngineBridge implements RenderedPreviewEngine {
  private send: ((message: RenderedPreviewEngineDaemonMessage) => void) | null = null;
  private pending = new Map<string, Pending>();
  private active = new Set<string>();
  private lifetimes = new Map<string, AbortController>();
  private generation = 0;
  private authenticationSupported = false;
  private ideSupported = false;

  available(): boolean {
    return this.send !== null;
  }

  /** The registered owner desktop can run its embedded IDE for a project folder. */
  ideAvailable(): boolean {
    return this.send !== null && this.ideSupported;
  }

  supportsAuthentication(): boolean {
    return this.send !== null && this.authenticationSupported;
  }

  register(
    send: (message: RenderedPreviewEngineDaemonMessage) => void,
    authenticationSupported = false,
    ideSupported = false,
  ): () => void {
    this.retire();
    this.send = send;
    this.authenticationSupported = authenticationSupported;
    this.ideSupported = ideSupported;
    return () => {
      if (this.send === send) this.retire();
    };
  }

  result(message: RenderedPreviewEngineHostMessage): void {
    const pending = this.pending.get(message.payload.requestId);
    if (!pending || pending.renderId !== message.payload.renderId) return;
    this.pending.delete(message.payload.requestId);
    clearTimeout(pending.timer);
    pending.disposeAbort?.();
    pending.resolve(message.payload);
  }

  /**
   * Starts or reuses the owner desktop's embedded IDE for one folder and returns its
   * loopback port and workbench path. The engine token stays in Electron main.
   */
  async ensureIde(folder: string): Promise<{ port: number; runtimeId: string; path: string }> {
    if (!this.ideAvailable()) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    const renderId = randomBytes(24).toString("base64url");
    const generation = this.generation;
    const result = await this.request(
      renderId,
      { type: "preview.render.engine.ide.request", requestId: "", renderId, folder },
      undefined,
      IDE_START_TIMEOUT_MS,
    );
    if (!result.ok || !result.ide || this.generation !== generation)
      throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    return result.ide;
  }

  async open(input: {
    port: number;
    signal: AbortSignal;
    width: number;
    height: number;
    initialPath?: string;
  }) {
    if (!this.send || input.signal.aborted) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    const renderId = randomBytes(24).toString("base64url");
    const generation = this.generation;
    const onAbort = () => this.closeRemote(renderId);
    input.signal.addEventListener("abort", onAbort, { once: true });
    let result: RenderedPreviewEngineHostMessage["payload"];
    try {
      result = await this.request(renderId, {
        type: "preview.render.engine.open.request",
        requestId: "",
        renderId,
        port: input.port,
        width: input.width,
        height: input.height,
        ...(input.initialPath ? { initialPath: input.initialPath } : {}),
      });
    } catch (error) {
      input.signal.removeEventListener("abort", onAbort);
      this.closeRemote(renderId);
      throw error;
    }
    if (!result.ok || input.signal.aborted || this.generation !== generation) {
      input.signal.removeEventListener("abort", onAbort);
      this.closeRemote(renderId);
      throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    }
    this.active.add(renderId);
    const lifetime = new AbortController();
    this.lifetimes.set(renderId, lifetime);
    const requireActive = () => {
      if (!this.active.has(renderId) || input.signal.aborted || this.generation !== generation)
        throw new Error("PREVIEW_ACCESS_REVOKED");
    };
    return {
      closedSignal: lifetime.signal,
      authenticationIntent: async () => {
        requireActive();
        if (!this.supportsAuthentication()) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
        const authResult = await this.request(renderId, {
          type: "preview.render.engine.auth.status.request",
          requestId: "",
          renderId,
        });
        requireActive();
        if (!authResult.ok || authResult.authIntent === undefined)
          throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
        return authResult.authIntent;
      },
      completeAuthentication: async (signal: PreviewAuthSignal, delivery?: AbortSignal) => {
        requireActive();
        if (!this.supportsAuthentication()) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
        const authResult = await this.request(
          renderId,
          {
            type: "preview.render.engine.auth.complete.request",
            requestId: "",
            renderId,
            signal,
          },
          delivery,
        );
        requireActive();
        if (!authResult.ok) throw new Error("PREVIEW_AUTH_CHANGED");
      },
      capture: async () => {
        requireActive();
        const frame = await this.request(renderId, {
          type: "preview.render.engine.frame.request",
          requestId: "",
          renderId,
        });
        requireActive();
        if (!frame.ok || !frame.jpegBase64) throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
        const bytes = Buffer.from(frame.jpegBase64, "base64");
        if (!bytes.length || bytes.length > RENDERED_PREVIEW_MAX_FRAME_BYTES)
          throw new Error("PREVIEW_BUFFER_LIMIT");
        return new Uint8Array(bytes);
      },
      bindVideo: async (sessionId: string) => {
        requireActive();
        const videoResult = await this.request(renderId, {
          type: "preview.render.engine.video.request",
          requestId: "",
          renderId,
          sessionId,
        });
        requireActive();
        if (!videoResult.ok) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
      },
      input: async (event: RenderedPreviewInput) => {
        requireActive();
        const inputResult = await this.request(renderId, {
          type: "preview.render.engine.input.request",
          requestId: "",
          renderId,
          event,
        });
        requireActive();
        if (!inputResult.ok) throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
      },
      close: async () => {
        input.signal.removeEventListener("abort", onAbort);
        this.closeRemote(renderId);
      },
    };
  }

  private request(
    renderId: string,
    command: RenderedPreviewEngineDaemonMessage,
    delivery?: AbortSignal,
    timeoutMs = 8_000,
  ): Promise<RenderedPreviewEngineHostMessage["payload"]> {
    const send = this.send;
    if (!send) return Promise.reject(new Error("PREVIEW_ACCESS_UNAVAILABLE"));
    if (delivery?.aborted) return Promise.reject(delivery.reason);
    const requestId = randomBytes(16).toString("base64url");
    return new Promise((resolve, reject) => {
      const cancelRemote = () => {
        if (command.type === "preview.render.engine.auth.complete.request") {
          try {
            send({ type: "preview.render.engine.auth.abort", renderId, requestId });
          } catch {
            /* owner gone */
          }
        }
      };
      const timer = setTimeout(() => {
        cancelRemote();
        this.pending.get(requestId)?.disposeAbort?.();
        this.pending.delete(requestId);
        reject(new Error("PREVIEW_CLIENT_UNAVAILABLE"));
      }, timeoutMs);
      timer.unref();
      const abort = () => {
        if (!this.pending.delete(requestId)) return;
        clearTimeout(timer);
        delivery?.removeEventListener("abort", abort);
        cancelRemote();
        reject(delivery?.reason ?? new Error("PREVIEW_AUTH_CHANGED"));
      };
      this.pending.set(requestId, {
        renderId,
        resolve,
        reject,
        timer,
        disposeAbort: () => delivery?.removeEventListener("abort", abort),
      });
      delivery?.addEventListener("abort", abort, { once: true });
      try {
        send({ ...command, requestId } as RenderedPreviewEngineDaemonMessage);
      } catch {
        clearTimeout(timer);
        delivery?.removeEventListener("abort", abort);
        this.pending.delete(requestId);
        reject(new Error("PREVIEW_CLIENT_UNAVAILABLE"));
      }
    });
  }

  private closeRemote(renderId: string): void {
    this.active.delete(renderId);
    const lifetime = this.lifetimes.get(renderId);
    this.lifetimes.delete(renderId);
    lifetime?.abort();
    try {
      this.send?.({ type: "preview.render.engine.close", renderId });
    } catch {
      /* Owner connection is already gone. */
    }
  }

  private retire(): void {
    const send = this.send;
    this.send = null;
    this.authenticationSupported = false;
    this.ideSupported = false;
    this.generation++;
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.disposeAbort?.();
      pending.reject(new Error("PREVIEW_ACCESS_UNAVAILABLE"));
      this.pending.delete(id);
    }
    for (const renderId of this.active) {
      try {
        send?.({ type: "preview.render.engine.close", renderId });
      } catch {
        /* owner gone */
      }
    }
    this.active.clear();
    const lifetimes = [...this.lifetimes.values()];
    this.lifetimes.clear();
    for (const lifetime of lifetimes) lifetime.abort();
  }
}
