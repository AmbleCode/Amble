import {
  PreviewAuthResponseSchema,
  isPreviewAuthOrigin,
  PREVIEW_AUTH_TIMEOUT_MS,
  type PreviewAuthResponse,
  type PreviewAuthIntent,
} from "@getpaseo/protocol/preview-authentication";
import type {
  PreviewAuthenticationPort,
  PreviewAuthLauncher,
  PreviewAuthLaunch,
  PreviewAuthState,
} from "./contracts";
export class PreviewAuthenticationController {
  private abort = new AbortController();
  private revision = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private listeners = new Set<(state: PreviewAuthState) => void>();
  private busy = false;
  private attempt?: PreviewAuthResponse;
  private launch?: PreviewAuthLaunch;
  private deadline = 0;
  private state: PreviewAuthState = { phase: "idle" };
  private retiredIntent?: string;
  constructor(
    private port: PreviewAuthenticationPort,
    private launcher: PreviewAuthLauncher,
    private now: () => number = Date.now,
    private retention: { retiredIntent?: string; onRetire?(id: string): void } = {},
  ) {
    this.retiredIntent = retention.retiredIntent;
  }
  subscribe(listener: (state: PreviewAuthState) => void) {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }
  private publish(state: PreviewAuthState) {
    if (this.abort.signal.aborted) return;
    if (JSON.stringify(state) === JSON.stringify(this.state)) return;
    this.state = state;
    for (const listener of this.listeners) listener(state);
  }
  private current(revision: number) {
    if (this.abort.signal.aborted || revision !== this.revision)
      throw new Error("PREVIEW_AUTH_CHANGED");
  }
  private isReturning() {
    return this.state.phase === "returning";
  }
  private clear() {
    this.launch?.close();
    this.launch = undefined;
    this.attempt = undefined;
    this.deadline = 0;
  }
  private retire() {
    this.retiredIntent = this.attempt?.appAttemptId ?? this.retiredIntent;
    if (this.retiredIntent) this.retention.onRetire?.(this.retiredIntent);
    this.clear();
  }
  private fail(failure: unknown, checkingStatus = false) {
    const attempt = this.attempt;
    const initialStatusFailure = checkingStatus && !attempt && !this.retiredIntent;
    this.retire();
    if (attempt?.attemptId)
      void this.port
        .control({ operation: "cancel", attemptId: attempt.attemptId })
        .catch(() => undefined);
    const code =
      failure instanceof Error && /^PREVIEW_[A-Z_]+$/.test(failure.message)
        ? failure.message
        : "PREVIEW_AUTH_UNAVAILABLE";
    this.publish({
      phase: code === "PREVIEW_AUTH_EXPIRED" ? "expired" : "failed",
      code,
      ...(initialStatusFailure ? { failureContext: "status" as const } : {}),
    });
  }
  async refresh(): Promise<void> {
    if (this.busy || this.abort.signal.aborted || this.isReturning()) return;
    this.busy = true;
    const revision = this.revision;
    let checkingStatus = true;
    try {
      if (this.attempt && this.now() >= this.deadline) {
        await this.cancel("expired");
        return;
      }
      const status = PreviewAuthResponseSchema.parse(
        await this.port.control({ operation: "status" }, this.abort.signal),
      );
      this.current(revision);
      checkingStatus = false;
      if (status.state === "unavailable" || status.previewAuthentication !== true) {
        this.clear();
        this.publish({ phase: "unavailable" });
        return;
      }
      if (status.state === "failed") {
        this.fail(new Error(status.code ?? "PREVIEW_AUTH_SETUP_REQUIRED"));
        return;
      }
      if (status.state !== "intent" || !status.intent) {
        if (this.attempt) {
          await this.cancel();
          return;
        }
        if (!this.retiredIntent) this.publish({ phase: "idle" });
        return;
      }
      if (status.intent.appAttemptId === this.retiredIntent) return;
      if (this.attempt && this.attempt.appAttemptId !== status.intent.appAttemptId) {
        await this.cancel();
        return;
      }
      await this.prepare(status.intent, revision);
    } catch (error) {
      if (!this.abort.signal.aborted && revision === this.revision)
        this.fail(error, checkingStatus);
    } finally {
      this.busy = false;
    }
  }
  private async prepare(intent: PreviewAuthIntent, revision: number) {
    const started = this.now();
    const prepared = PreviewAuthResponseSchema.parse(
      await this.port.control({ operation: "begin", intent }, this.abort.signal),
    );
    this.current(revision);
    if (
      prepared.state !== "pending" ||
      !prepared.attemptId ||
      !prepared.launchUrl ||
      prepared.remainingMs === undefined
    )
      throw new Error(prepared.code ?? "PREVIEW_AUTH_SETUP_REQUIRED");
    const url = new URL(prepared.launchUrl);
    if (
      !isPreviewAuthOrigin(url.origin) ||
      url.hash ||
      url.username ||
      !url.pathname.startsWith("/") ||
      prepared.remainingMs > PREVIEW_AUTH_TIMEOUT_MS
    )
      throw new Error("PREVIEW_AUTH_SETUP_REQUIRED");
    const same = this.attempt?.attemptId === prepared.attemptId;
    this.deadline = same
      ? Math.min(this.deadline, started + prepared.remainingMs)
      : started + prepared.remainingMs;
    this.attempt = prepared;
    if (!same) {
      this.launch?.close();
      this.launch = this.launcher.prepare(prepared.attemptId, () => {
        void this.returned(prepared.attemptId!);
      });
    }
    if (this.state.phase !== "waiting" && this.state.phase !== "returning")
      this.publish({
        phase: "ready",
        providerLabel: prepared.providerLabel,
        hostname: prepared.hostname,
      });
  }
  startPolling() {
    const poll = async () => {
      await this.refresh();
      if (!this.abort.signal.aborted) this.timer = setTimeout(() => void poll(), 1000);
    };
    void poll();
    return () => this.close();
  }
  /** No await before the prepared launch: web callers retain their user gesture. */
  continue(): void {
    const attempt = this.attempt;
    const launch = this.launch;
    const revision = this.revision;
    if (this.state.phase !== "ready" || !attempt?.attemptId || !attempt.launchUrl || !launch)
      return;
    if (this.now() >= this.deadline) {
      void this.cancel("expired");
      return;
    }
    this.publish({ ...this.state, phase: "waiting" });
    try {
      Promise.resolve(launch.start(attempt.launchUrl)).catch((error) => {
        if (!this.abort.signal.aborted && revision === this.revision) this.fail(error);
      });
    } catch (error) {
      this.fail(error);
    }
  }
  async returned(id: string) {
    if (
      this.abort.signal.aborted ||
      this.state.phase !== "waiting" ||
      this.attempt?.attemptId !== id
    )
      return;
    if (this.now() >= this.deadline) {
      await this.cancel("expired");
      return;
    }
    const revision = ++this.revision;
    this.publish({ ...this.state, phase: "returning" });
    try {
      const value = PreviewAuthResponseSchema.parse(
        await this.port.control({ operation: "complete", attemptId: id }, this.abort.signal),
      );
      this.current(revision);
      if (value.state !== "returned") throw new Error(value.code ?? "PREVIEW_AUTH_CHANGED");
      this.retire();
      this.revision++;
      this.publish({ phase: "returned" });
    } catch (error) {
      if (!this.abort.signal.aborted && revision === this.revision) this.fail(error);
    }
  }
  async cancel(phase: "cancelled" | "expired" = "cancelled") {
    if (this.state.phase === "returning" && phase === "cancelled") return;
    const attempt = this.attempt;
    this.revision++;
    this.retire();
    this.publish({ phase });
    if (attempt?.attemptId)
      await this.port
        .control({ operation: "cancel", attemptId: attempt.attemptId }, this.abort.signal)
        .catch(() => undefined);
  }
  close() {
    if (this.abort.signal.aborted) return;
    clearTimeout(this.timer);
    const attempt = this.attempt;
    this.revision++;
    this.retire();
    this.abort.abort();
    this.listeners.clear();
    if (attempt?.attemptId)
      void this.port
        .control({ operation: "cancel", attemptId: attempt.attemptId })
        .catch(() => undefined);
  }
}
