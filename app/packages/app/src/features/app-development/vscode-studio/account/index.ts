import type { WebAccountOAuthPort } from "../../../account-billing/account/oauth-port/index";
export const STUDIO_ACCOUNT_CHANNEL = "amble.studio.account";
const CODE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/iu;
/** PKCE verifier/account tokens stay with the existing account owner. */
export function createStudioAccountOAuthPort(deps: {
  sessionId: string;
  postMessage(message: unknown): void;
  subscribe(listener: (message: unknown) => void): () => void;
}): WebAccountOAuthPort & { dispose(): void } {
  const sendToHost = (message: unknown) => {
    // This injected VS Code host port has no browser targetOrigin parameter.
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    deps.postMessage(message);
  };
  let serial = 0;
  let pending:
    | {
        requestId: number;
        billing?: boolean;
        resolve(code: string): void;
        reject(error: Error): void;
        timer: ReturnType<typeof setTimeout>;
      }
    | undefined;
  const cancel = () => {
    const previous = pending;
    pending = undefined;
    if (!previous) return;
    clearTimeout(previous.timer);
    try {
      sendToHost({
        channel: STUDIO_ACCOUNT_CHANNEL,
        version: 1,
        sessionId: deps.sessionId,
        kind: "cancel",
        requestId: previous.requestId,
      });
    } catch {
      /* Disposal still rejects the pending request. */
    }
    previous.reject(new Error("ACCOUNT_SIGN_IN_CANCELLED"));
  };
  let disposed = false;
  const unsubscribe = deps.subscribe((raw) => {
    if (!raw || typeof raw !== "object" || disposed) return;
    const message = raw as Record<string, unknown>;
    if (
      !pending ||
      message.channel !== STUDIO_ACCOUNT_CHANNEL ||
      message.version !== 1 ||
      message.sessionId !== deps.sessionId ||
      message.kind !== "result" ||
      message.requestId !== pending.requestId
    )
      return;
    const previous = pending;
    pending = undefined;
    clearTimeout(previous.timer);
    if (previous.billing && message.opened === true) previous.resolve("");
    else if (!previous.billing && typeof message.code === "string" && CODE.test(message.code))
      previous.resolve(message.code);
    else previous.reject(new Error("ACCOUNT_PROVIDER_UNAVAILABLE"));
  });
  return {
    startProvider(input) {
      if (disposed || pending) return Promise.reject(new Error("ACCOUNT_REQUEST_INVALID"));
      const requestId = ++serial;
      return new Promise<string>((resolve, reject) => {
        pending = { requestId, resolve, reject, timer: setTimeout(cancel, 180_000) };
        try {
          sendToHost({
            channel: STUDIO_ACCOUNT_CHANNEL,
            version: 1,
            sessionId: deps.sessionId,
            kind: "start",
            requestId,
            ...input,
          });
        } catch {
          cancel();
        }
      });
    },
    openBilling(url) {
      if (disposed || pending) return Promise.reject(new Error("BILLING_BUSY"));
      const requestId = ++serial;
      return new Promise<string>((resolve, reject) => {
        pending = { requestId, billing: true, resolve, reject, timer: setTimeout(cancel, 30_000) };
        try {
          sendToHost({
            channel: STUDIO_ACCOUNT_CHANNEL,
            version: 1,
            sessionId: deps.sessionId,
            kind: "billing",
            requestId,
            url,
          });
        } catch {
          cancel();
        }
      }).then(() => undefined);
    },
    cancel,
    dispose() {
      if (disposed) return;
      disposed = true;
      cancel();
      unsubscribe();
    },
  };
}
