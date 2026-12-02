import type { ConnectedBuildReceipt } from "@getpaseo/protocol/connected-build";
import type {
  NativeArtifactExportScope,
  NativeArtifactExportMethod,
  NativeArtifactExportInspection,
  NativeArtifactExportReceipt,
  NativeArtifactExportJob,
} from "@getpaseo/protocol/native-artifact-export";
import type { NativeBuildTimeline } from "@getpaseo/protocol/native-preview-control";
import type { NativeArtifactExportUiClient, NativeArtifactSaveResult } from "./download";

export interface NativeArtifactExportInput {
  scope: NativeArtifactExportScope;
  sourceReceipt: ConnectedBuildReceipt;
  labels: { project: string; mac: string; target: string };
  recoverOperationId?: string;
}
export interface NativeArtifactExportState {
  input: NativeArtifactExportInput;
  method: NativeArtifactExportMethod;
  phase:
    | "idle"
    | "reviewing"
    | "reviewed"
    | "running"
    | "unknown"
    | "completed"
    | "cancelled"
    | "failed"
    | "downloading"
    | "saved"
    | "handed-off";
  inspection: NativeArtifactExportInspection | null;
  receipt: NativeArtifactExportReceipt | null;
  operationId: string | null;
  code: string | null;
  progress: { received: number; total: number } | null;
  busy: boolean;
  timeline?: NativeBuildTimeline;
}
export interface NativeArtifactExportModelOptions {
  input: NativeArtifactExportInput;
  connection(): { identity: string; client: NativeArtifactExportUiClient } | null;
  beforeEffect?(input: {
    kind: "review" | "start";
    input: NativeArtifactExportInput;
  }): Promise<boolean>;
  download(input: {
    operationId: string;
    artifactId: string;
    receipt: NativeArtifactExportReceipt;
    signal: AbortSignal;
    progress(received: number, total: number): void;
  }): Promise<NativeArtifactSaveResult>;
  operationId?(): string;
}
function exportErrorCode(error: unknown) {
  if (error instanceof Error && error.message.startsWith("NATIVE_EXPORT_")) return error.message;
  return "NATIVE_EXPORT_FAILED";
}
function downloadErrorCode(error: unknown, aborted: boolean) {
  if (aborted) return "DOWNLOAD_CANCELLED";
  if (error instanceof Error && /^(?:NATIVE_EXPORT_|DOWNLOAD_)/u.test(error.message))
    return error.message;
  return "DOWNLOAD_SAVE_FAILED";
}
function assertReviewedInspection(
  inspection: NativeArtifactExportInspection,
  input: NativeArtifactExportInput,
  method: NativeArtifactExportMethod,
) {
  if (
    JSON.stringify(inspection.scope) !== JSON.stringify(input.scope) ||
    inspection.sourceDigest !== input.sourceReceipt.digest ||
    inspection.method !== method
  )
    throw new Error("NATIVE_EXPORT_INVALID");
}
export function createNativeArtifactExportModel(options: NativeArtifactExportModelOptions) {
  let currentInput = structuredClone(options.input);
  let operationInput: NativeArtifactExportInput | null = options.input.recoverOperationId
    ? structuredClone(options.input)
    : null;
  let state: NativeArtifactExportState = {
    input: currentInput,
    method: "development",
    phase: options.input.recoverOperationId ? "unknown" : "idle",
    inspection: null,
    receipt: null,
    operationId: options.input.recoverOperationId ?? null,
    code: null,
    progress: null,
    busy: false,
  };
  let inputRevision = 0,
    closed = false,
    active = false,
    timer: ReturnType<typeof setTimeout> | undefined,
    downloadController: AbortController | undefined;
  const listeners = new Set<() => void>();
  const publish = (update: Partial<NativeArtifactExportState>) => {
    if (closed) return;
    state = { ...state, ...update };
    for (const listener of listeners) listener();
  };
  const clear = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const connection = () => {
    const value = options.connection();
    if (!value) throw new Error("NATIVE_EXPORT_UNAVAILABLE");
    return value;
  };
  const sameConnection = (identity: string) =>
    !closed && options.connection()?.identity === identity;
  const beforeEffect = (kind: "review" | "start", input: NativeArtifactExportInput) =>
    options.beforeEffect?.({ kind, input }) ?? Promise.resolve(true);
  const newOperationId = () =>
    options.operationId?.() ?? "export-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  const schedule = () => {
    clear();
    if (active && !closed && state.phase === "running")
      timer = setTimeout(() => {
        void check();
      }, 1000);
  };
  const apply = (job: NativeArtifactExportJob) => {
    if (job.operationId !== state.operationId || !operationInput)
      throw new Error("NATIVE_EXPORT_INVALID");
    if (
      job.receipt &&
      (JSON.stringify(job.receipt.scope) !== JSON.stringify(operationInput.scope) ||
        JSON.stringify(job.receipt.source.receipt) !== JSON.stringify(operationInput.sourceReceipt))
    )
      throw new Error("NATIVE_EXPORT_INVALID");
    publish({ phase: job.state, receipt: job.receipt, code: job.code, timeline: job.timeline });
  };
  const check = async () => {
    if (closed || state.busy || !state.operationId || !operationInput) return;
    publish({ busy: true });
    try {
      const peer = connection();
      const result = await peer.client.request({
        workspaceId: operationInput.scope.target.workspaceId,
        action: { kind: "status", operationId: state.operationId },
      });
      if (!sameConnection(peer.identity)) throw new Error("NATIVE_EXPORT_TARGET_CHANGED");
      if (result.kind !== "status")
        throw new Error(result.kind === "failed" ? result.code : "NATIVE_EXPORT_INVALID");
      apply(result.job);
    } catch {
      publish({ phase: "unknown", code: "NATIVE_EXPORT_UNKNOWN" });
    } finally {
      publish({ busy: false });
      schedule();
    }
  };
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getState: () => state,
    setActive(value: boolean) {
      active = value;
      clear();
      if (value && state.operationId && (state.phase === "running" || state.phase === "unknown"))
        void check();
    },
    setInput(input: NativeArtifactExportInput) {
      if (closed) return;
      if (JSON.stringify(input.scope) !== JSON.stringify(currentInput.scope)) {
        publish({ code: "NATIVE_EXPORT_TARGET_CHANGED" });
        return;
      }
      const changed =
        JSON.stringify(input.sourceReceipt) !== JSON.stringify(currentInput.sourceReceipt);
      currentInput = structuredClone(input);
      if (changed) inputRevision++;
      publish({
        input: currentInput,
        ...(changed
          ? {
              inspection: null,
              code: "NATIVE_EXPORT_SOURCE_CHANGED",
              ...(state.phase === "reviewed" ? { phase: "idle" as const } : {}),
            }
          : {}),
      });
    },
    setMethod(method: NativeArtifactExportMethod) {
      if (
        state.busy ||
        state.phase === "running" ||
        state.phase === "downloading" ||
        state.phase === "unknown"
      )
        return;
      inputRevision++;
      operationInput = null;
      publish({
        method,
        phase: "idle",
        inspection: null,
        receipt: null,
        operationId: null,
        code: null,
        timeline: undefined,
      });
    },
    async review() {
      if (closed || state.busy || state.phase === "running" || state.phase === "unknown") return;
      const previous = state,
        opened = structuredClone(currentInput),
        revision = inputRevision;
      publish({ phase: "reviewing", busy: true, code: null });
      try {
        const peer = connection();
        const permitted = await beforeEffect("review", opened);
        if (!permitted || revision !== inputRevision) {
          publish({ phase: previous.phase, code: "NATIVE_EXPORT_SOURCE_CHANGED" });
          return;
        }
        if (!sameConnection(peer.identity)) throw new Error("NATIVE_EXPORT_TARGET_CHANGED");
        const result = await peer.client.request({
          workspaceId: opened.scope.target.workspaceId,
          action: {
            kind: "inspect",
            targetId: opened.scope.nativeTargetId,
            method: state.method,
            sourceReceipt: opened.sourceReceipt,
          },
        });
        if (closed) return;
        if (revision !== inputRevision) {
          publish({
            phase: state.receipt ? previous.phase : "idle",
            code: "NATIVE_EXPORT_SOURCE_CHANGED",
          });
          return;
        }
        if (!sameConnection(peer.identity)) throw new Error("NATIVE_EXPORT_TARGET_CHANGED");
        if (result.kind !== "reviewed")
          throw new Error(result.kind === "failed" ? result.code : "NATIVE_EXPORT_INVALID");
        assertReviewedInspection(result.inspection, opened, state.method);
        operationInput = null;
        publish({
          phase: "reviewed",
          inspection: result.inspection,
          receipt: null,
          operationId: null,
          timeline: undefined,
        });
      } catch (error) {
        publish({
          phase: previous.receipt ? previous.phase : "failed",
          code: exportErrorCode(error),
        });
      } finally {
        publish({ busy: false });
      }
    },
    async start() {
      if (closed || state.busy || !state.inspection?.canExport || state.phase !== "reviewed")
        return;
      const review = state.inspection,
        opened = structuredClone(currentInput),
        revision = inputRevision;
      if (review.sourceDigest !== opened.sourceReceipt.digest) {
        publish({ code: "NATIVE_EXPORT_SOURCE_CHANGED" });
        return;
      }
      publish({ busy: true, code: null });
      let submitted = false;
      try {
        const peer = connection();
        const permitted = await beforeEffect("start", opened);
        if (!permitted || revision !== inputRevision || state.inspection !== review) {
          publish({ code: "NATIVE_EXPORT_SOURCE_CHANGED" });
          return;
        }
        if (!sameConnection(peer.identity)) throw new Error("NATIVE_EXPORT_TARGET_CHANGED");
        const operationId = newOperationId();
        operationInput = opened;
        publish({ operationId, phase: "running" });
        submitted = true;
        const result = await peer.client.request({
          workspaceId: opened.scope.target.workspaceId,
          action: { kind: "start", reviewId: review.reviewId, operationId, confirm: true },
        });
        if (!sameConnection(peer.identity)) throw new Error("NATIVE_EXPORT_TARGET_CHANGED");
        if (result.kind !== "status")
          throw new Error(result.kind === "failed" ? result.code : "NATIVE_EXPORT_INVALID");
        apply(result.job);
      } catch {
        publish({
          phase: submitted ? "unknown" : "reviewed",
          code: submitted ? "NATIVE_EXPORT_UNKNOWN" : "NATIVE_EXPORT_TARGET_CHANGED",
        });
      } finally {
        publish({ busy: false });
        schedule();
      }
    },
    check,
    async cancel() {
      if (downloadController) {
        downloadController.abort();
        return;
      }
      if (closed || !state.operationId || !operationInput || state.busy) return;
      publish({ busy: true });
      clear();
      try {
        const peer = connection();
        const result = await peer.client.request({
          workspaceId: operationInput.scope.target.workspaceId,
          action: { kind: "cancel", operationId: state.operationId },
        });
        if (!sameConnection(peer.identity) || result.kind !== "status")
          throw new Error("NATIVE_EXPORT_UNKNOWN");
        apply(result.job);
      } catch {
        publish({ phase: "unknown", code: "NATIVE_EXPORT_UNKNOWN" });
      } finally {
        publish({ busy: false });
        schedule();
      }
    },
    async download() {
      if (closed || downloadController || state.busy || !state.receipt) return;
      const receipt = state.receipt,
        controller = new AbortController();
      downloadController = controller;
      publish({
        phase: "downloading",
        code: null,
        progress: { received: 0, total: receipt.artifact.size },
      });
      try {
        const result = await options.download({
          operationId: receipt.operationId,
          artifactId: receipt.artifactId,
          receipt,
          signal: controller.signal,
          progress(received, total) {
            publish({ progress: { received, total } });
          },
        });
        publish({ phase: result.status });
      } catch (error) {
        publish({ phase: "completed", code: downloadErrorCode(error, controller.signal.aborted) });
      } finally {
        downloadController = undefined;
      }
    },
    close() {
      closed = true;
      inputRevision++;
      clear();
      downloadController?.abort();
      listeners.clear();
    },
  };
}
export type NativeArtifactExportModel = ReturnType<typeof createNativeArtifactExportModel>;
