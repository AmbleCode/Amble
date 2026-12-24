import {
  PreviewAuthCapturedIntentSchema,
  PreviewAuthResponseSchema,
  type PreviewAuthCapturedIntent,
  type PreviewAuthResponse,
} from "@amble/protocol/preview-authentication";
import type { PreviewAuthenticationPort, PreviewAuthControl } from "./contracts";

/** Presentation hint and signal-only app messages, bound to the actual main iframe. */
export function createIframePreviewAuthentication(
  origin: string,
  request: (input: PreviewAuthControl) => Promise<unknown>,
  owner: Window = window,
) {
  let frame: HTMLIFrameElement | null = null,
    revision = 0,
    closed = false;
  let captured: PreviewAuthCapturedIntent | undefined;
  let attempt: { id: string; documentId: string; deadline: number } | undefined;
  const validateOperation = (
    input: PreviewAuthControl,
    intent: typeof captured,
    old: typeof attempt,
  ) => {
    if (
      input.operation === "begin" &&
      (!intent ||
        intent.appAttemptId !== input.intent?.appAttemptId ||
        intent.providerId !== input.intent.providerId)
    )
      throw new Error("PREVIEW_AUTH_CHANGED");
    if (
      (input.operation === "complete" || input.operation === "cancel") &&
      (!old || old.id !== input.attemptId)
    )
      throw new Error("PREVIEW_AUTH_CHANGED");
  };
  const deliverSignal = (
    reply: PreviewAuthResponse,
    target: typeof frame,
    intent: typeof captured,
    old: typeof attempt,
    current: () => void,
  ) => {
    current();
    if (
      attempt !== old ||
      !target?.contentWindow ||
      !intent ||
      intent.documentId !== old?.documentId
    )
      throw new Error("PREVIEW_AUTH_CHANGED");
    if (Date.now() >= old.deadline) throw new Error("PREVIEW_AUTH_EXPIRED");
    target.contentWindow.postMessage(
      {
        type: "amble:preview-auth:signal",
        documentId: old.documentId,
        signal: reply.signal,
        remainingMs: Math.max(0, old.deadline - Date.now()),
      },
      origin,
    );
    attempt = undefined;
  };
  const retire = () => {
    revision++;
    captured = undefined;
    const old = attempt;
    attempt = undefined;
    if (old) void request({ operation: "cancel", attemptId: old.id }).catch(() => undefined);
  };
  const hint = () =>
    frame?.contentWindow?.postMessage(
      { type: "amble:preview-auth:capability", version: 1, parentOrigin: owner.location.origin },
      origin,
    );
  const loaded = () => {
    retire();
    hint();
  };
  const message = (event: MessageEvent) => {
    if (closed || !frame || event.source !== frame.contentWindow || event.origin !== origin) return;
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if (data.type === "amble:preview-auth:hello" && Object.keys(data).length === 1) {
      hint();
      return;
    }
    if (data.type !== "amble:preview-auth:intent" || Object.keys(data).length !== 2) return;
    const parsed = PreviewAuthCapturedIntentSchema.safeParse(data.intent);
    if (!parsed.success) return;
    if (
      captured &&
      (captured.documentId !== parsed.data.documentId ||
        captured.appAttemptId !== parsed.data.appAttemptId)
    )
      retire();
    captured = parsed.data;
  };
  owner.addEventListener("message", message);
  const port: PreviewAuthenticationPort = {
    async control(input, signal) {
      if (closed) throw new Error("PREVIEW_AUTH_CHANGED");
      const generation = revision,
        target = frame,
        intent = captured,
        old = attempt,
        started = Date.now();
      const current = () => {
        signal?.throwIfAborted();
        if (closed || revision !== generation || frame !== target || captured !== intent)
          throw new Error("PREVIEW_AUTH_CHANGED");
      };
      current();
      validateOperation(input, intent, old);
      const reply = PreviewAuthResponseSchema.parse(await request(input));
      current();
      if (
        input.operation === "status" &&
        reply.state === "idle" &&
        reply.previewAuthentication &&
        intent
      )
        return {
          ...reply,
          state: "intent",
          intent: { providerId: intent.providerId, appAttemptId: intent.appAttemptId },
        };
      if (
        input.operation === "begin" &&
        reply.state === "pending" &&
        reply.attemptId &&
        reply.remainingMs !== undefined &&
        intent
      ) {
        attempt = {
          id: reply.attemptId,
          documentId: intent.documentId,
          deadline:
            old?.id === reply.attemptId
              ? Math.min(old.deadline, started + reply.remainingMs)
              : started + reply.remainingMs,
        };
      }
      if ((input.operation === "complete" || input.operation === "cancel") && reply.signal) {
        deliverSignal(reply, target, intent, old, current);
      }
      return reply;
    },
  };
  return {
    port,
    attach(next: HTMLIFrameElement | null) {
      if (next === frame) return;
      frame?.removeEventListener("load", loaded);
      retire();
      frame = next;
      frame?.addEventListener("load", loaded);
      hint();
    },
    close() {
      if (closed) return;
      retire();
      closed = true;
      frame?.removeEventListener("load", loaded);
      frame = null;
      owner.removeEventListener("message", message);
    },
  };
}
