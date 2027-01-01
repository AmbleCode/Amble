import { homedir } from "node:os";
import type { NativeAccountSetup, NativeAccountSetupStatus } from "../index.js";
import type {
  OmpRuntime,
  OmpRuntimeSession,
} from "../../../../server/agent/providers/omp/index.js";
import { nativeAccountService } from "../../../../server/agent/providers/omp/index.js";

const loginTargets: Record<string, { host: string; path: string }> = {
  anthropic: { host: "claude.ai", path: "/oauth/authorize" },
  "openai-codex": { host: "auth.openai.com", path: "/oauth/authorize" },
  "google-gemini-cli": { host: "accounts.google.com", path: "/o/oauth2/v2/auth" },
  "google-antigravity": { host: "accounts.google.com", path: "/o/oauth2/v2/auth" },
};

function validatedLoginInfo(
  service: string | undefined,
  request: { url?: string; instructions?: string },
) {
  try {
    if (!request.url || request.url.length > 2048) return undefined;
    const url = new URL(request.url);
    let target =
      service && Object.hasOwn(loginTargets, service) ? loginTargets[service] : undefined;
    if (service === "openai-codex-device")
      target = { host: "auth.openai.com", path: "/codex/device" };
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.hash ||
      !target ||
      url.hostname !== target.host ||
      url.pathname !== target.path
    )
      return undefined;
    let verification: Pick<NativeAccountSetupStatus, "verificationUrl" | "userCode"> = {};
    if (service === "openai-codex-device") {
      const code = /^Enter code: ([A-Z0-9][A-Z0-9-]{0,31})$/.exec(request.instructions ?? "")?.[1];
      if (!code || url.search) return undefined;
      verification = { verificationUrl: url.href, userCode: code };
    }
    return { url: url.href, verification };
  } catch {
    return undefined;
  }
}

function isPasteFallback(request: { method: string; title?: string }): boolean {
  return request.method === "input" && /^Paste the authorization code\b/.test(request.title ?? "");
}

function selectedNativeProvider(
  providers: Array<{ id: string; available: boolean; authenticated: boolean }>,
  service: string | undefined,
) {
  if (!service || !Object.hasOwn(loginTargets, service)) return undefined;
  const selected = providers.filter((provider) => provider.id === service);
  const row = selected.length === 1 ? selected[0] : undefined;
  return row?.available === true && typeof row.authenticated === "boolean" ? row : undefined;
}

function nativeLoginProvider(
  providers: Array<{ id: string; available: boolean }>,
  service: string,
) {
  if (service !== "openai-codex") return service;
  const device = providers.filter((row) => row.id === "openai-codex-device");
  return device.length === 1 && device[0]?.available === true ? "openai-codex-device" : service;
}

export function createOmpCliAccountSetup(input: {
  runtime: OmpRuntime;
  env: Record<string, string>;
  service?: string;
  cwd?: string;
  openUrl?: (url: string) => Promise<void> | void;
}): NativeAccountSetup {
  let pending: Promise<OmpRuntimeSession> | undefined;
  let active: OmpRuntimeSession | undefined;
  let cancelled = false;
  let loginFailed = false;
  let loginWork: Promise<NativeAccountSetupStatus> | undefined;
  let loginRunning = false;
  let lastStatus: NativeAccountSetupStatus | undefined;
  let verification: Pick<NativeAccountSetupStatus, "verificationUrl" | "userCode"> = {};
  let unsubscribe: (() => void) | undefined;
  const service = nativeAccountService(input.service);
  let loginProviderId = service;
  let selectedMethod: "browser" | "code" | undefined;
  let openedBrowser = false;
  const unknown = (diagnosticCode = "OMP_ACCOUNT_AUTH_UNSUPPORTED"): NativeAccountSetupStatus => ({
    auth: "unknown",
    diagnosticCode,
    ...(service ? { accountService: service } : {}),
  });
  const cancel = async () => {
    cancelled = true;
    verification = {};
    unsubscribe?.();
    unsubscribe = undefined;
    const session = active ?? (await pending?.catch(() => undefined));
    await session?.close().catch(() => undefined);
  };
  const runtime = async () => {
    if (cancelled) throw new Error("OMP_ACCOUNT_AUTH_UNSUPPORTED");
    pending ??= input.runtime.startSession({
      cwd: input.cwd ?? homedir(),
      env: input.env,
      noSession: true,
      protocolMode: "rpc-ui",
    });
    const session = await pending;
    if (cancelled) {
      await session.close();
      throw new Error("OMP_ACCOUNT_AUTH_UNSUPPORTED");
    }
    if (!active) {
      active = session;
      unsubscribe = session.onEvent((event) => {
        if (event.type !== "extension_ui_request") return;
        const request = event as {
          id: string;
          method: string;
          url?: string;
          instructions?: string;
          title?: string;
        };
        if (request.method === "open_url") {
          const info = validatedLoginInfo(loginProviderId, request);
          if (info?.verification.userCode && selectedMethod === "code") {
            verification = info.verification;
          } else if (info && input.openUrl) {
            verification = info.verification;
            openedBrowser = true;
            void Promise.resolve()
              .then(() => input.openUrl!(info.url))
              .catch(() => {
                loginFailed = true;
                void cancel();
              });
          } else {
            loginFailed = true;
            void cancel();
          }
        } else if (openedBrowser && isPasteFallback(request)) {
          // OMP offers a paste box beside its own loopback callback. Leave it
          // unanswered: the browser returns to the callback and finishes sign-in.
        } else if (["input", "editor", "confirm", "select"].includes(request.method)) {
          // Pasted callbacks and secret inputs need a separately authorized host terminal.
          loginFailed = true;
          session.cancelExtensionUiRequest(request.id);
          void cancel();
        }
      });
    }
    return session;
  };
  const check = async (): Promise<NativeAccountSetupStatus> => {
    try {
      if (input.service !== undefined && !service) return unknown();
      // Native RPC serializes login with ordinary commands. Poll the sanitized
      // pre-login state until the login response, rather than queueing status behind it.
      if (loginRunning && !cancelled) return { ...(lastStatus ?? unknown()), ...verification };
      const session = await runtime();
      if (!session.getLoginProviders) return unknown();
      const providers = await session.getLoginProviders();
      if (cancelled) return unknown(loginFailed ? "OMP_ACCOUNT_LOGIN_FAILED" : undefined);
      // Fixed native IDs double as labels; arbitrary provider names cannot leak output.
      const accountServices = providers
        .filter((p) => p.available === true && Object.hasOwn(loginTargets, p.id))
        .map((p) => ({ id: p.id, label: p.id }));
      const row = selectedNativeProvider(providers, service);
      if (!service || !row) return { ...unknown(), accountServices };
      loginProviderId = nativeLoginProvider(providers, service);
      lastStatus = {
        auth: row.authenticated ? "authenticated" : "required",
        accountServices,
        accountService: service,
        ...(input.openUrl && loginProviderId !== service ? { canLoginWithCode: true } : {}),
      };
      if (row.authenticated) verification = {};
      return row.authenticated ? lastStatus : { ...lastStatus, ...verification };
    } catch {
      return unknown(loginFailed ? "OMP_ACCOUNT_LOGIN_FAILED" : undefined);
    }
  };
  return {
    check,
    cancel,
    login(method) {
      loginWork ??= (async () => {
        const state = await check();
        if (method === "code" && !state.canLoginWithCode) return unknown();
        if (state.auth !== "required" || !service || !input.openUrl)
          return state.auth === "authenticated" ? state : unknown();
        try {
          const session = await runtime();
          if (!session.login) return unknown();
          selectedMethod = method;
          openedBrowser = false;
          loginProviderId = method === "browser" ? service : (loginProviderId ?? service);
          loginRunning = true;
          await session.login(loginProviderId);
          loginRunning = false;
          if (loginFailed || cancelled) return unknown("OMP_ACCOUNT_LOGIN_FAILED");
          return await check();
        } catch {
          verification = {};
          return unknown("OMP_ACCOUNT_LOGIN_FAILED");
        }
      })().finally(() => {
        loginWork = undefined;
        loginRunning = false;
      });
      return loginWork;
    },
  };
}
