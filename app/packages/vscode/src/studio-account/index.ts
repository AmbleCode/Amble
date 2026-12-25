import {
  buildAuthorizeUrl,
  type OAuthProvider,
} from "../../../app/src/features/account-billing/account/oauth-callback/index";
const CHANNEL = "amble.studio.account";
const STATE = /^[A-Za-z0-9_-]{16,256}$/u;
const CODE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/iu;

function billingUrl(value: Record<string, unknown>, highest: number): URL | null {
  if (
    value.kind !== "billing" ||
    Object.keys(value).length !== 6 ||
    (value.requestId as number) <= highest ||
    typeof value.url !== "string" ||
    value.url.length > 8192
  )
    return null;
  try {
    const url = new URL(value.url);
    if (
      url.protocol !== "https:" ||
      !["checkout.stripe.com", "billing.stripe.com"].includes(url.hostname) ||
      url.username ||
      url.password ||
      url.port
    )
      return null;
    return url;
  } catch {
    return null;
  }
}

function validStart(value: Record<string, unknown>, highest: number) {
  return (
    value.kind === "start" &&
    Object.keys(value).length === 8 &&
    (value.requestId as number) > highest &&
    ["github", "google", "apple"].includes(value.provider as string) &&
    typeof value.state === "string" &&
    STATE.test(value.state) &&
    typeof value.challenge === "string" &&
    /^[\w-]{43}$/u.test(value.challenge)
  );
}

function resultFields(code?: string, opened?: boolean) {
  if (code) return { code };
  if (opened) return { opened: true };
  return { failed: true };
}
export interface StudioAccountDependencies {
  sessionId: string;
  publicAccountUrl: string | null;
  callbackBase: string;
  externalCallback(uri: string): Promise<string>;
  openExternal(url: string): Promise<boolean>;
  subscribeCallback(listener: (uri: string) => void): () => void;
  isTrusted(): boolean;
  postMessage(message: unknown): unknown;
}
function postAccountResult(deps: StudioAccountDependencies, message: unknown) {
  // Fixed injected VS Code API; not Window.postMessage.
  // oxlint-disable-next-line unicorn/require-post-message-target-origin
  return deps.postMessage(message);
}
/** Fixed provider OAuth and verified Stripe links; account credentials stay in their owner. */
export function createStudioAccountBridge(deps: StudioAccountDependencies) {
  let disposed = false,
    highest = 0;
  let pending:
    | { requestId: number; state?: string; timer: ReturnType<typeof setTimeout> }
    | undefined;
  const callback = new URL(deps.callbackBase);
  if (
    !/^vscode(?:-insiders)?:$/u.test(callback.protocol) ||
    !callback.host ||
    callback.search ||
    callback.hash ||
    callback.pathname !== "/account-callback"
  )
    throw new Error("ACCOUNT_PROVIDER_UNAVAILABLE");
  const finish = (code?: string, opened?: boolean) => {
    const previous = pending;
    pending = undefined;
    if (!previous) return;
    clearTimeout(previous.timer);
    if (!disposed) {
      try {
        Promise.resolve(
          postAccountResult(deps, {
            channel: CHANNEL,
            version: 1,
            sessionId: deps.sessionId,
            kind: "result",
            requestId: previous.requestId,
            ...resultFields(code, opened),
          }),
        ).catch(() => {});
      } catch {
        /* The disposed editor cannot receive a callback. */
      }
    }
  };
  const unsubscribe = deps.subscribeCallback((raw) => {
    if (!pending || disposed || !deps.isTrusted() || typeof raw !== "string" || raw.length > 4096)
      return;
    try {
      const uri = new URL(raw);
      if (
        uri.protocol !== callback.protocol ||
        uri.host !== callback.host ||
        uri.pathname !== callback.pathname ||
        uri.hash ||
        uri.username ||
        uri.password
      )
        return;
      const states = uri.searchParams.getAll("state"),
        codes = uri.searchParams.getAll("code");
      if (
        states.length !== 1 ||
        codes.length !== 1 ||
        states[0] !== pending.state ||
        !CODE.test(codes[0]) ||
        [...uri.searchParams.keys()].some((key) => key !== "state" && key !== "code")
      )
        return;
      finish(codes[0]);
    } catch {
      /* A malformed/stale callback cannot settle this attempt. */
    }
  });
  const receiveBilling = (value: Record<string, unknown>): boolean => {
    const url = billingUrl(value, highest);
    if (!url) return false;
    highest = value.requestId as number;
    if (pending) finish();
    pending = { requestId: highest, timer: setTimeout(() => finish(), 30_000) };
    if (!deps.isTrusted()) {
      finish();
      return true;
    }
    const current = pending;
    void deps.openExternal(url.href).then(
      (opened) => {
        if (pending === current && !disposed) finish(undefined, opened && deps.isTrusted());
        return undefined;
      },
      () => {
        if (pending === current) finish();
      },
    );
    return true;
  };
  const receiveStart = (value: Record<string, unknown>): boolean => {
    if (!validStart(value, highest)) return false;
    highest = value.requestId as number;
    if (pending) finish();
    pending = {
      requestId: highest,
      state: value.state as string,
      timer: setTimeout(() => finish(), 180_000),
    };
    if (
      !deps.isTrusted() ||
      !deps.publicAccountUrl ||
      !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/u.test(deps.publicAccountUrl)
    ) {
      finish();
      return true;
    }
    const current = pending;
    const redirect = new URL(callback);
    redirect.searchParams.set("state", current.state!);
    void deps
      .externalCallback(redirect.href)
      .then(async (uri) => {
        if (pending !== current || disposed || !deps.isTrusted()) return;
        const authorize = buildAuthorizeUrl(
          deps.publicAccountUrl!,
          value.provider as OAuthProvider,
          uri,
          value.challenge as string,
        );
        if (!(await deps.openExternal(authorize)) && pending === current) finish();
        return undefined;
      })
      .catch(() => {
        if (pending === current) finish();
      });
    return true;
  };
  return {
    receive(raw: unknown): boolean {
      if (disposed || !raw || typeof raw !== "object") return false;
      const value = raw as Record<string, unknown>;
      if (
        value.channel !== CHANNEL ||
        value.version !== 1 ||
        value.sessionId !== deps.sessionId ||
        !Number.isSafeInteger(value.requestId) ||
        (value.requestId as number) < 1
      )
        return false;
      if (value.kind === "cancel" && Object.keys(value).length === 5) {
        if (pending?.requestId === value.requestId) finish();
        return true;
      }
      if (value.kind === "billing") return receiveBilling(value);
      return receiveStart(value);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      finish();
      unsubscribe();
    },
  };
}
