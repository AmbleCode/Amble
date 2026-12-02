import { randomUUID } from "node:crypto";
import {
  RENDERED_PREVIEW_MAX_FRAME_BYTES,
  type RenderedPreviewInput,
} from "@getpaseo/protocol/rendered-preview";
import {
  PREVIEW_MAX_PENDING_REQUESTS,
  PREVIEW_REQUEST_TIMEOUT_MS,
  StudioPreviewRequestSchema,
  StudioPreviewResultSchema,
  StudioPreviewStateSchema,
  matchesPreviewIdentity,
  previewEnvelope,
  safePreviewFailure,
  previewError,
  type StudioPreviewIdentity,
  type StudioPreviewPost,
  type StudioPreviewRequest,
  type StudioPreviewResult,
} from "../../../app/src/features/app-development/vscode-studio/capabilities/contracts/index";

/** Wrap an existing admitted rendered session; no credentials, tokens or channels here. */
export interface StudioRenderedLease {
  frame(): Promise<Uint8Array>;
  input(event: RenderedPreviewInput): Promise<void>;
  state(): Promise<{
    state: string;
    code?: string;
    idleDeadlineAt?: number;
    idleStopFailed?: boolean;
  }>;
  keepRunning(): Promise<{ idleDeadlineAt: number }>;
  close(): Promise<void>;
  /** Host revocation/lease/runtime identity loss, supplied by the existing session owner. */
  signal?: AbortSignal;
  frameDelayMs?: number;
}
export interface StudioPreviewCapabilityDependencies {
  identity: StudioPreviewIdentity;
  selectedServerId(): string | null;
  isTrusted(): boolean;
  isConnected(): boolean;
  /** Parent composes the existing private preview owner; explicit target only, never an arbitrary URL. */
  openSession(input: {
    serverId: string;
    target: { workspaceId: string; scriptName: string };
    initialPath?: string;
    signal: AbortSignal;
  }): Promise<StudioRenderedLease>;
  postMessage: StudioPreviewPost;
}
export interface StudioPreviewCapabilityBridge {
  receive(message: unknown): boolean;
  dispose(): void;
}

export function createStudioPreviewCapabilityBridge(
  deps: StudioPreviewCapabilityDependencies,
): StudioPreviewCapabilityBridge {
  const identity = Object.freeze({ ...deps.identity });
  const base = previewEnvelope(identity);
  const selected = deps.selectedServerId();
  let disposed = false;
  let highestRequest = 0;
  const pending = new Map<string, AbortController>();
  const deadlines = new Set<ReturnType<typeof setTimeout>>();
  const viewers = new Map<
    string,
    {
      lease: StudioRenderedLease;
      controller: AbortController;
      openingRequestId: string;
      inputs: Promise<void>;
      cleanups: Array<() => void>;
      busy: Set<string>;
    }
  >();
  const allowed = () =>
    !disposed &&
    deps.isTrusted() &&
    deps.isConnected() &&
    !!selected &&
    selected === deps.selectedServerId();
  // This injected delivery port is VS Code message passing, not Window.postMessage.
  const deliverToStudio = deps.postMessage.bind(deps);
  const post = (message: Parameters<StudioPreviewPost>[0]) => {
    if (disposed) return;
    try {
      Promise.resolve(deliverToStudio(message)).then((accepted) => {
        if (accepted === false) dispose();
        return undefined;
      }, dispose);
    } catch {
      dispose();
    }
  };
  const retire = (viewerId: string, code?: string) => {
    const viewer = viewers.get(viewerId);
    if (!viewer) return;
    viewers.delete(viewerId);
    viewer.controller.abort();
    for (const cleanup of viewer.cleanups) cleanup();
    void viewer.lease.close().catch(() => {});
    if (code) post({ ...base, kind: "ended", viewerId, code: safePreviewFailure(code) });
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    clearInterval(authorityTimer);
    for (const timer of deadlines) clearTimeout(timer);
    deadlines.clear();
    for (const controller of pending.values()) controller.abort();
    pending.clear();
    for (const viewerId of viewers.keys()) retire(viewerId);
  };
  // Same one-second control withdrawal cadence as the existing hosted rendered bridge.
  const authorityTimer = setInterval(() => {
    if (allowed()) return;
    for (const viewerId of viewers.keys()) retire(viewerId, "PREVIEW_ACCESS_REVOKED");
    for (const controller of pending.values()) controller.abort();
  }, 1000);
  authorityTimer.unref?.();

  type FinishViewer = (result: StudioPreviewResult) => void;
  type Viewer = NonNullable<ReturnType<typeof viewers.get>>;
  type ViewerRequest = Extract<StudioPreviewRequest, { viewerId: string }>;

  async function openViewer(
    request: Extract<StudioPreviewRequest, { operation: "open" }>,
    controller: AbortController,
    finish: FinishViewer,
  ) {
    let openingViewer: string | undefined;
    try {
      if (request.serverId !== selected || viewers.size >= 4)
        throw previewError("PREVIEW_ACCESS_DENIED");
      const lease = await deps.openSession({
        serverId: selected!,
        target: request.target,
        ...(request.initialPath ? { initialPath: request.initialPath } : {}),
        signal: controller.signal,
      });
      if (!allowed() || controller.signal.aborted || lease.signal?.aborted) {
        void lease.close().catch(() => {});
        throw previewError("PREVIEW_ACCESS_REVOKED");
      }
      if (viewers.size >= 4) {
        void lease.close().catch(() => {});
        throw previewError("PREVIEW_BUFFER_LIMIT");
      }
      const viewerId = randomUUID().replaceAll("-", "");
      openingViewer = viewerId;
      const viewer = {
        lease,
        controller,
        openingRequestId: request.requestId,
        inputs: Promise.resolve(),
        cleanups: [] as Array<() => void>,
        busy: new Set<string>(),
      };
      viewers.set(viewerId, viewer);
      const ended = () => retire(viewerId, "PREVIEW_ACCESS_REVOKED");
      lease.signal?.addEventListener("abort", ended, { once: true });
      viewer.cleanups.push(() => lease.signal?.removeEventListener("abort", ended));
      const cancelled = () => retire(viewerId, "PREVIEW_ACCESS_REVOKED");
      controller.signal.addEventListener("abort", cancelled, { once: true });
      viewer.cleanups.push(() => controller.signal.removeEventListener("abort", cancelled));
      finish({
        ...base,
        kind: "result",
        requestId: request.requestId,
        operation: "open",
        value: { viewerId, frameDelayMs: lease.frameDelayMs ?? 50 },
      });
      openingViewer = undefined;
      return;
    } catch (error) {
      if (openingViewer) retire(openingViewer);
      throw error;
    }
  }

  async function applyViewerOperation(
    request: ViewerRequest,
    viewer: Viewer,
    finish: FinishViewer,
    assertCurrent: () => void,
  ) {
    if (request.operation === "frame") {
      const bytes = await viewer.lease.frame();
      assertCurrent();
      if (
        !(bytes instanceof Uint8Array) ||
        bytes.byteLength < 1 ||
        bytes.byteLength > RENDERED_PREVIEW_MAX_FRAME_BYTES
      )
        throw previewError("PREVIEW_BUFFER_LIMIT");
      finish({
        ...base,
        kind: "result",
        requestId: request.requestId,
        operation: "frame",
        value: Array.from(bytes),
      });
    } else if (request.operation === "state") {
      const value = await viewer.lease.state();
      assertCurrent();
      // Pick public fields: a host adapter cannot accidentally serialize a private lease or credential.
      const state = StudioPreviewStateSchema.parse({
        state: value.state,
        ...(value.code ? { code: safePreviewFailure(value.code) } : {}),
        ...(value.idleDeadlineAt !== undefined ? { idleDeadlineAt: value.idleDeadlineAt } : {}),
        ...(value.idleStopFailed !== undefined ? { idleStopFailed: value.idleStopFailed } : {}),
      });
      finish({
        ...base,
        kind: "result",
        requestId: request.requestId,
        operation: "state",
        value: state,
      });
    } else if (request.operation === "keepRunning") {
      const value = await viewer.lease.keepRunning();
      assertCurrent();
      finish({
        ...base,
        kind: "result",
        requestId: request.requestId,
        operation: "keepRunning",
        value: { idleDeadlineAt: value.idleDeadlineAt },
      });
    } else if (request.operation === "input") {
      await viewer.lease.input(request.event);
      assertCurrent();
      finish({
        ...base,
        kind: "result",
        requestId: request.requestId,
        operation: "input",
        value: null,
      });
    }
  }

  async function operateViewer(
    request: ViewerRequest,
    controller: AbortController,
    finish: FinishViewer,
  ) {
    const viewer = viewers.get(request.viewerId);
    if (!viewer || viewer.controller.signal.aborted || viewer.lease.signal?.aborted)
      throw previewError("PREVIEW_ACCESS_REVOKED");
    // Frames remain single-flight. Input stays ordered under normal fast typing;
    // the overall pending-request budget bounds this queue.
    let releaseInput: (() => void) | undefined;
    if (request.operation === "input") {
      const previous = viewer.inputs;
      viewer.inputs = new Promise<void>((resolve) => {
        releaseInput = resolve;
      });
      await previous;
    } else {
      if (viewer.busy.has(request.operation)) throw previewError("PREVIEW_BUFFER_LIMIT");
      viewer.busy.add(request.operation);
    }
    try {
      const assertCurrent = () => {
        if (viewers.get(request.viewerId) !== viewer) throw previewError("PREVIEW_ACCESS_REVOKED");
      };
      assertCurrent();
      if (!allowed() || controller.signal.aborted) throw previewError("PREVIEW_ACCESS_REVOKED");
      await applyViewerOperation(request, viewer, finish, assertCurrent);
    } finally {
      releaseInput?.();
      viewer.busy.delete(request.operation);
    }
  }

  async function run(request: StudioPreviewRequest) {
    const controller = new AbortController();
    pending.set(request.requestId, controller);
    const deadline = setTimeout(() => {
      deadlines.delete(deadline);
      controller.abort();
    }, PREVIEW_REQUEST_TIMEOUT_MS);
    deadlines.add(deadline);
    deadline.unref?.();
    const finish = (result: StudioPreviewResult) => {
      if (!allowed() || controller.signal.aborted) throw previewError("PREVIEW_ACCESS_REVOKED");
      const parsed = StudioPreviewResultSchema.safeParse(result);
      if (!parsed.success) throw previewError("PREVIEW_ACCESS_DENIED");
      post(parsed.data);
    };
    try {
      if (request.operation === "cancel") {
        pending.get(request.cancelledRequestId)?.abort();
        for (const [viewerId, viewer] of viewers)
          if (viewer.openingRequestId === request.cancelledRequestId)
            retire(viewerId, "PREVIEW_ACCESS_REVOKED");
        post({
          ...base,
          kind: "result",
          requestId: request.requestId,
          operation: "cancel",
          value: null,
        });
        return;
      }
      if (request.operation === "close") {
        retire(request.viewerId);
        post({
          ...base,
          kind: "result",
          requestId: request.requestId,
          operation: "close",
          value: null,
        });
        return;
      }
      if (!allowed()) throw previewError("PREVIEW_ACCESS_DENIED");
      if (request.operation === "open") await openViewer(request, controller, finish);
      else await operateViewer(request, controller, finish);
    } catch (error) {
      const code = safePreviewFailure(error);
      if (
        "viewerId" in request &&
        [
          "PREVIEW_ACCESS_REVOKED",
          "PREVIEW_DISCONNECTED",
          "PREVIEW_SESSION_EXPIRED",
          "PREVIEW_SOURCE_CHANGED",
        ].includes(code)
      )
        retire(request.viewerId, code);
      if (!disposed) post({ ...base, kind: "failure", requestId: request.requestId, code });
    } finally {
      clearTimeout(deadline);
      deadlines.delete(deadline);
      if (pending.get(request.requestId) === controller) pending.delete(request.requestId);
    }
  }
  return {
    receive(message) {
      if (disposed || !matchesPreviewIdentity(message, identity)) return false;
      const parsed = StudioPreviewRequestSchema.safeParse(message);
      if (!parsed.success) {
        if (
          typeof message.requestId === "string" &&
          /^request_[0-9]{1,16}$/.test(message.requestId)
        )
          post({
            ...base,
            kind: "failure",
            requestId: message.requestId,
            code: "PREVIEW_ACCESS_DENIED",
          });
        return true;
      }
      const number = Number(parsed.data.requestId.match(/^request_([0-9]+)$/)?.[1]);
      if (!Number.isSafeInteger(number) || number <= highestRequest) return false;
      highestRequest = number;
      if (
        pending.size >= PREVIEW_MAX_PENDING_REQUESTS &&
        parsed.data.operation !== "cancel" &&
        parsed.data.operation !== "close"
      ) {
        post({
          ...base,
          kind: "failure",
          requestId: parsed.data.requestId,
          code: "PREVIEW_BUFFER_LIMIT",
        });
        return true;
      }
      void run(parsed.data);
      return true;
    },
    dispose,
  };
}
