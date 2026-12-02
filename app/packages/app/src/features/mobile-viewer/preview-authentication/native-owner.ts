import {
  PreviewAuthCapturedIntentSchema,
  PreviewAuthResponseSchema,
  type PreviewAuthCapturedIntent,
  type PreviewAuthResponse,
  type PreviewAuthSignal,
} from "@getpaseo/protocol/preview-authentication";
import { PreviewAuthenticationController } from "./controller";
import { previewAuthMessage } from "./messages";
import type { PreviewAuthControl } from "./contracts";
export interface NativePreviewAuthPorts {
  assertCurrent(): void;
  request(input: PreviewAuthControl, signal?: AbortSignal): Promise<unknown>;
  authorize(): Promise<void>;
  prompt(json: string): void;
  launch(json: string): Promise<void>;
  complete(json: string): Promise<void>;
  retire(scope: {
    documentId: string;
    appAttemptId: string;
    attemptId?: string;
    cancelledNotification?: true;
  }): void;
}
/** JS presentation owner; native retains authority over document/media/foreground. */
export class NativePreviewAuthenticationOwner {
  private controller?: PreviewAuthenticationController;
  private intent?: PreviewAuthCapturedIntent;
  private prepared?: PreviewAuthResponse;
  private revision = 0;
  private foreground = true;
  private closed = false;
  private timer?: ReturnType<typeof setTimeout>;
  private cancellationTimer?: ReturnType<typeof setTimeout>;
  private pendingReturn?: string;
  private deadline = 0;
  private phase = "idle";
  private cancellation?: {
    documentId: string;
    appAttemptId: string;
    attemptId: string;
    deadline: number;
    signal?: PreviewAuthSignal;
    delivering?: boolean;
  };
  constructor(
    private ports: NativePreviewAuthPorts,
    private title: string,
  ) {}
  accept(raw: string) {
    if (raw.length > 1024 || this.closed) return;
    let parsed: ReturnType<typeof PreviewAuthCapturedIntentSchema.safeParse>;
    try {
      parsed = PreviewAuthCapturedIntentSchema.safeParse(JSON.parse(raw));
    } catch {
      return;
    }
    if (!parsed.success) return;
    if (
      this.intent?.documentId === parsed.data.documentId &&
      this.intent.appAttemptId === parsed.data.appAttemptId
    )
      return;
    this.retire();
    this.intent = parsed.data;
    this.foreground = true;
    const intent = this.intent,
      revision = this.revision;
    const current = () => {
      this.ports.assertCurrent();
      if (this.closed || revision !== this.revision || this.intent !== intent)
        throw new Error("PREVIEW_AUTH_CHANGED");
    };
    this.controller = new PreviewAuthenticationController(
      {
        control: async (input, signal) => {
          current();
          if (!this.foreground && input.operation !== "cancel")
            throw new Error("PREVIEW_AUTH_CHANGED");
          const started = Date.now();
          if (input.operation === "complete") {
            await this.ports.authorize();
            current();
            if (!this.foreground) throw new Error("PREVIEW_AUTH_CHANGED");
          }
          const response = PreviewAuthResponseSchema.parse(await this.ports.request(input, signal));
          current();
          signal?.throwIfAborted();
          if (
            input.operation === "status" &&
            response.state === "idle" &&
            response.previewAuthentication
          )
            return {
              ...response,
              state: "intent",
              intent: { providerId: intent.providerId, appAttemptId: intent.appAttemptId },
            };
          if (
            input.operation === "begin" &&
            response.state === "pending" &&
            response.remainingMs !== undefined
          ) {
            this.retainPrepared(response, started, response.remainingMs);
          }
          if (this.acceptCancellation(input, response)) return response;
          if (
            (input.operation === "complete" || input.operation === "cancel") &&
            response.signal &&
            this.foreground
          ) {
            current();
            if (!this.foreground || Date.now() >= this.deadline)
              throw new Error("PREVIEW_AUTH_EXPIRED");
            await this.ports.complete(
              JSON.stringify({
                documentId: intent.documentId,
                attemptId: input.attemptId,
                signal: response.signal,
                remainingMs: Math.max(0, this.deadline - Date.now()),
                localDeadlineAt: this.deadline,
              }),
            );
            current();
          }
          return response;
        },
      },
      {
        prepare: (id) => ({
          start: async (url) => {
            current();
            if (!this.prepared || this.prepared.attemptId !== id || Date.now() >= this.deadline)
              throw new Error("PREVIEW_AUTH_CHANGED");
            await this.ports.launch(
              JSON.stringify({
                documentId: intent.documentId,
                appAttemptId: intent.appAttemptId,
                attemptId: id,
                url,
                remainingMs: Math.max(0, this.deadline - Date.now()),
                localDeadlineAt: this.deadline,
              }),
            );
            current();
          },
          close: () => {
            this.pendingReturn = undefined;
          },
        }),
      },
    );
    this.controller.subscribe((state) => {
      this.phase = state.phase;
      try {
        current();
        if (["failed", "expired", "returned"].includes(state.phase))
          this.ports.retire({
            documentId: intent.documentId,
            appAttemptId: intent.appAttemptId,
            attemptId: this.prepared?.attemptId,
          });
        this.ports.prompt(
          JSON.stringify({
            documentId: intent.documentId,
            appAttemptId: intent.appAttemptId,
            attemptId: this.prepared?.attemptId ?? null,
            phase: state.phase,
            message: previewAuthMessage(state, this.title),
            providerLabel: state.providerLabel ?? null,
            hostname: state.hostname ?? null,
            remainingMs: Math.max(0, this.deadline - Date.now()),
            localDeadlineAt: this.deadline,
          }),
        );
      } catch {
        /* Retired owner. */
      }
    });
    const poll = async () => {
      if (this.closed || revision !== this.revision) return;
      if (this.foreground) await this.controller?.refresh();
      if (!this.closed && revision === this.revision)
        this.timer = setTimeout(() => void poll(), 1000);
    };
    void poll();
  }
  action(type: "continue" | "cancel" | "return", id: string) {
    if (this.closed || !this.controller || this.prepared?.attemptId !== id) return;
    if (type === "return") {
      if (!this.canReturn(id)) return;
      this.pendingReturn = id;
      if (this.foreground) {
        this.pendingReturn = undefined;
        void this.controller.returned(id);
      }
      return;
    }
    if (type === "cancel" && this.phase === "returning") return;
    if (type === "continue") {
      if (this.foreground) this.controller.continue();
    } else {
      if (!this.intent || !["ready", "waiting"].includes(this.phase)) return;
      this.pendingReturn = undefined;
      this.cancellation = {
        documentId: this.intent.documentId,
        appAttemptId: this.intent.appAttemptId,
        attemptId: id,
        deadline: this.deadline,
      };
      // Retire launch/returned permits before any async host cancellation. Native
      // keeps only a separate cancellation-only notification, never this attempt.
      this.ports.retire({
        documentId: this.intent.documentId,
        appAttemptId: this.intent.appAttemptId,
        attemptId: id,
        cancelledNotification: true,
      });
      const notification = this.cancellation;
      this.cancellationTimer = setTimeout(
        () => {
          if (this.cancellation === notification) this.discardCancellation();
        },
        Math.max(0, this.deadline - Date.now()),
      );
      void this.controller.cancel();
    }
  }
  canReturn(id: string) {
    return (
      !this.closed &&
      !this.cancellation &&
      this.phase === "waiting" &&
      this.prepared?.attemptId === id &&
      !this.pendingReturn &&
      Date.now() < this.deadline
    );
  }
  suspend(ownedDeparture: boolean) {
    this.foreground = false;
    if (!ownedDeparture) this.retire();
  }
  resumed() {
    if (this.closed) return;
    this.foreground = true;
    void this.deliverCancellation();
    if (this.pendingReturn) {
      const id = this.pendingReturn;
      this.pendingReturn = undefined;
      this.action("return", id);
    }
  }
  private discardCancellation() {
    clearTimeout(this.cancellationTimer);
    const notification = this.cancellation;
    this.cancellation = undefined;
    if (notification)
      this.ports.retire({
        documentId: notification.documentId,
        appAttemptId: notification.appAttemptId,
        attemptId: notification.attemptId,
      });
  }
  private acceptCancellation(input: PreviewAuthControl, response: PreviewAuthResponse): boolean {
    const notification = this.cancellation;
    if (input.operation !== "cancel" || !notification || notification.attemptId !== input.attemptId)
      return false;
    if (
      response.state === "cancelled" &&
      response.signal?.outcome === "cancelled" &&
      response.signal.appAttemptId === notification.appAttemptId
    ) {
      notification.signal = response.signal;
      void this.deliverCancellation();
    } else this.discardCancellation();
    return true;
  }
  private retainPrepared(response: PreviewAuthResponse, started: number, remainingMs: number) {
    this.deadline =
      this.prepared?.attemptId === response.attemptId
        ? Math.min(this.deadline, started + remainingMs)
        : started + remainingMs;
    this.prepared = response;
  }
  private async deliverCancellation() {
    const notification = this.cancellation;
    if (!notification?.signal || notification.delivering || !this.foreground) return;
    notification.delivering = true;
    const revision = this.revision;
    const current = () => {
      this.ports.assertCurrent();
      if (
        this.closed ||
        revision !== this.revision ||
        this.cancellation !== notification ||
        !this.foreground ||
        this.intent?.documentId !== notification.documentId ||
        this.intent.appAttemptId !== notification.appAttemptId
      )
        throw new Error("PREVIEW_AUTH_CHANGED");
      if (Date.now() >= notification.deadline) throw new Error("PREVIEW_AUTH_EXPIRED");
    };
    try {
      current();
      await this.ports.authorize();
      current();
      await this.ports.complete(
        JSON.stringify({
          documentId: notification.documentId,
          attemptId: notification.attemptId,
          signal: notification.signal,
          remainingMs: Math.max(0, notification.deadline - Date.now()),
          localDeadlineAt: notification.deadline,
        }),
      );
      current();
    } catch {
      // Cancellation stays terminal even when the original document cannot be
      // notified. Its helper must expire/reset, rather than authenticate on return.
    } finally {
      if (this.cancellation === notification) this.discardCancellation();
    }
  }
  private retire() {
    const previous = this.intent,
      attemptId = this.prepared?.attemptId;
    clearTimeout(this.timer);
    clearTimeout(this.cancellationTimer);
    this.controller?.close();
    this.revision++;
    this.controller = undefined;
    this.intent = undefined;
    this.prepared = undefined;
    this.pendingReturn = undefined;
    this.cancellation = undefined;
    this.deadline = 0;
    if (previous)
      this.ports.retire({
        documentId: previous.documentId,
        appAttemptId: previous.appAttemptId,
        attemptId,
      });
  }
  documentChanged() {
    this.retire();
  }
  close() {
    if (this.closed) return;
    this.retire();
    this.closed = true;
  }
}
