import { PreviewDenialSchema } from "@getpaseo/protocol/client-preview";

export type NativePreviewDiagnosticPhase =
  | "viewer-request-parse"
  | "scope-resolution"
  | "admission-parse"
  | "proof-create"
  | "transport-connect"
  | "native-open-response"
  | "native-response"
  | "native-binding"
  | "browser-request";
export type NativePreviewBrowserOperation =
  | "identity-begin"
  | "identity-finish"
  | "identity-cancel"
  | "open-tester"
  | "close"
  | "state"
  | "unknown";
export interface NativePreviewDiagnostic {
  phase: NativePreviewDiagnosticPhase;
  outcome: "started" | "completed" | "failed";
  code?: string;
  operation?: NativePreviewBrowserOperation;
  response?: "native-opened" | "preview-denied" | "unknown";
}
export type NativePreviewDiagnosticObserver = (event: Readonly<NativePreviewDiagnostic>) => void;
const codes = new Set([
  ...PreviewDenialSchema.shape.code.options,
  "PREVIEW_ACCESS_DENIED",
  "PREVIEW_DISCONNECTED",
  "PREVIEW_CONNECTION_TIMEOUT",
  "PREVIEW_RESPONSE_LIMIT_INVALID",
  "PREVIEW_RESPONSE_INVALID",
  "PREVIEW_HOST_UNAVAILABLE",
  "PREVIEW_CLIENT_UNAVAILABLE",
  "PREVIEW_SECURE_STORAGE_UNAVAILABLE",
  "PREVIEW_PAID_REQUIRED",
  "PAIRING_IDENTITY_DENIED",
  "PAIRING_IDENTITY_REQUIRED",
  "E2EE_UPDATE_REQUIRED",
  "NATIVE_RESPONSE_INVALID",
  "NATIVE_FRAME_INVALID",
  "NATIVE_SESSION_STALE",
]);

/** Observe the host's fixed denial envelope without changing its public parsing. */
export function observeNativePreviewResponse(
  observer: NativePreviewDiagnosticObserver | undefined,
  value: unknown,
): void {
  if (!observer) return;
  try {
    const denial = PreviewDenialSchema.safeParse(value);
    let response: NativePreviewDiagnostic["response"] = "unknown";
    if (denial.success) response = "preview-denied";
    else if (
      value &&
      typeof value === "object" &&
      "type" in value &&
      value.type === "lyre.native.opened"
    )
      response = "native-opened";
    observer(
      Object.freeze({
        phase: "native-response",
        outcome: denial.success ? "failed" : "completed",
        response,
        ...(denial.success ? { code: denial.data.code } : {}),
      }),
    );
  } catch {
    // Observation cannot change the original validation/error/cleanup path.
  }
}
const operations = new Set<NativePreviewBrowserOperation>([
  "identity-begin",
  "identity-finish",
  "identity-cancel",
  "open-tester",
  "close",
  "state",
]);
export function nativePreviewBrowserOperation(body: unknown): NativePreviewBrowserOperation {
  try {
    const operation =
      body && typeof body === "object" && "operation" in body ? body.operation : undefined;
    return typeof operation === "string" &&
      operations.has(operation as NativePreviewBrowserOperation)
      ? (operation as NativePreviewBrowserOperation)
      : "unknown";
  } catch {
    return "unknown";
  }
}
function emit(
  observer: NativePreviewDiagnosticObserver | undefined,
  phase: NativePreviewDiagnosticPhase,
  outcome: NativePreviewDiagnostic["outcome"],
  operation?: NativePreviewBrowserOperation,
  error?: unknown,
) {
  if (!observer) return;
  try {
    const message = error instanceof Error ? error.message : undefined;
    observer(
      Object.freeze({
        phase,
        outcome,
        ...(operation ? { operation } : {}),
        ...(outcome === "failed"
          ? { code: message && codes.has(message) ? message : "PREVIEW_ACCESS_DENIED" }
          : {}),
      }),
    );
  } catch {
    // Optional observation cannot change admission, public errors or cleanup.
  }
}
export function diagnoseNativePreview<T>(
  observer: NativePreviewDiagnosticObserver | undefined,
  phase: NativePreviewDiagnosticPhase,
  task: () => T,
): T {
  emit(observer, phase, "started");
  try {
    const value = task();
    emit(observer, phase, "completed");
    return value;
  } catch (error) {
    emit(observer, phase, "failed", undefined, error);
    throw error;
  }
}
export async function diagnoseNativePreviewAsync<T>(
  observer: NativePreviewDiagnosticObserver | undefined,
  phase: NativePreviewDiagnosticPhase,
  task: () => Promise<T>,
  operation?: NativePreviewBrowserOperation,
): Promise<T> {
  emit(observer, phase, "started", operation);
  try {
    const value = await task();
    emit(observer, phase, "completed", operation);
    return value;
  } catch (error) {
    emit(observer, phase, "failed", operation, error);
    throw error;
  }
}
