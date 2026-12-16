import type { BotDesktopRequest, BotDesktopResult } from "@getpaseo/protocol/bot-desktop";
import { cloudRuntimeConfiguration } from "../../../cloud/cloud-runtime/reporter.js";
import type {
  BotDesktopEnsureResult,
  BotDesktopOpenResult,
  BotDesktopSessionPort,
  BotDesktopStatus,
} from "./desktop-session.js";

/** Public Amble Cloud control service (the Fly app `amble-cloud-control`). Location only; it carries
 * no credential. Same override variables as the desktop app, so one setting selects a staging
 * service for both. */
export const DEFAULT_BOT_DESKTOP_BROKER_ORIGIN = "https://amble-cloud-control.fly.dev";

/** `null` turns the broker off (an empty override) or rejects an unsafe value; it never falls back
 * to the default after an invalid override. */
export function resolveBotDesktopBrokerOrigin(
  env: Readonly<Record<string, string | undefined>>,
): string | null {
  // COMPAT(ambleEnvNames): the LYRE_ name is read until the dated removal.
  const override = env.AMBLE_CLOUD_CONTROL_URL ?? env.LYRE_CLOUD_CONTROL_URL;
  const value = override === undefined ? DEFAULT_BOT_DESKTOP_BROKER_ORIGIN : override;
  if (!value || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/"
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

const REASONS: ReadonlySet<string> = new Set([
  "NO_ENTITLEMENT",
  "WEB_ACCESS_OFF",
  "NO_CAPACITY",
  "NO_RUNTIME",
  "REVOKED",
  "BACKEND_ERROR",
]);
const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;

/** Narrow check of the reply instead of a schema parse: the control service is a separate
 * deployment, so anything that is not exactly a known shape is treated as unavailable. */
function readResult(value: unknown): BotDesktopResult | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (v.kind === "status" && typeof v.status === "object" && v.status !== null) {
    const s = v.status as Record<string, unknown>;
    if (s.state === "starting") return { kind: "status", status: { state: "starting" } };
    if (s.state === "running" && isText(s.sessionId, 160)) {
      return { kind: "status", status: { state: "running", sessionId: s.sessionId } };
    }
    if (s.state === "unavailable" && typeof s.reason === "string" && REASONS.has(s.reason)) {
      return {
        kind: "status",
        status: {
          state: "unavailable",
          reason: s.reason as never,
          ...(isText(s.detail, 200) ? { detail: s.detail } : {}),
        },
      };
    }
    return null;
  }
  if (v.kind === "open") {
    if (v.ok === true && isText(v.url, 2048) && Number.isSafeInteger(v.expiresAtMs)) {
      let url: URL;
      try {
        url = new URL(v.url);
      } catch {
        return null;
      }
      // The takeover page is a desktop on the provider's HTTPS origin, never a script or http URL.
      if (url.protocol !== "https:") return null;
      return { kind: "open", ok: true, url: v.url, expiresAtMs: v.expiresAtMs as number };
    }
    if (
      v.ok === false &&
      typeof v.reason === "string" &&
      (REASONS.has(v.reason) || v.reason === "NOT_RUNNING")
    ) {
      return { kind: "open", ok: false, reason: v.reason as never };
    }
    return null;
  }
  if (v.kind === "act") return typeof v.ok === "boolean" ? { kind: "act", ok: v.ok } : null;
  if (v.kind === "preview") {
    if (v.frame === null) return { kind: "preview", frame: null };
    const f = v.frame as Record<string, unknown> | undefined;
    if (f && isText(f.dataBase64, 6_000_000) && f.mimeType === "image/png") {
      return { kind: "preview", frame: { dataBase64: f.dataBase64, mimeType: "image/png" } };
    }
  }
  return null;
}

export interface BrokerBotDesktopClientDeps {
  origin: string;
  /** Route on the control service. Default: the account route. */
  path?: string;
  /** The signed-in host account's bearer, or null when nobody is signed in. Never logged. */
  accessToken(): string | null;
  fetcher?: typeof fetch;
}

const MAX_RESPONSE_CHARS = 7_000_000;
// Starting a machine waits on the provider; everything else is a quick read.
const START_TIMEOUT_MS = 90_000;
const READ_TIMEOUT_MS = 20_000;

type Outcome =
  | { kind: "result"; result: BotDesktopResult }
  | {
      kind: "unavailable";
      reason: "NO_ENTITLEMENT" | "NO_RUNTIME" | "BACKEND_ERROR";
      detail: string;
    };

/**
 * Host side of ADR-0169: the same `BotDesktopSessionPort` a host's own Fly adapter offers, backed by
 * the Cloud control service. The host holds no provider credential; the control service scopes the
 * desktop to the account on the bearer. Failures become unavailable results, never thrown errors.
 */
export function createBrokerBotDesktopSession(
  deps: BrokerBotDesktopClientDeps,
): BotDesktopSessionPort {
  const fetcher = deps.fetcher ?? fetch;

  async function call(request: BotDesktopRequest): Promise<Outcome> {
    const token = deps.accessToken();
    if (!token) {
      return {
        kind: "unavailable",
        reason: "NO_ENTITLEMENT",
        detail: "Sign in to use Amble Cloud",
      };
    }
    try {
      const response = await fetcher(`${deps.origin}${deps.path ?? "/v1/bot-desktops"}`, {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        signal: AbortSignal.timeout(
          request.action === "ensure" ? START_TIMEOUT_MS : READ_TIMEOUT_MS,
        ),
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify(request),
      });
      if (response.status === 404) {
        return {
          kind: "unavailable",
          reason: "NO_RUNTIME",
          detail: "Cloud desktops are not offered yet",
        };
      }
      if (response.status === 401 || response.status === 403) {
        return {
          kind: "unavailable",
          reason: "NO_ENTITLEMENT",
          detail: "Amble Cloud is not available to this account",
        };
      }
      if (!response.ok) throw new Error("status");
      const text = await response.text();
      if (text.length > MAX_RESPONSE_CHARS) throw new Error("size");
      const parsed = readResult(JSON.parse(text));
      if (!parsed) throw new Error("shape");
      return { kind: "result", result: parsed };
    } catch {
      return {
        kind: "unavailable",
        reason: "BACKEND_ERROR",
        detail: "Amble Cloud could not be reached",
      };
    }
  }

  const toStatus = (outcome: Outcome): BotDesktopStatus => {
    if (outcome.kind === "unavailable") {
      return { state: "unavailable", reason: outcome.reason, detail: outcome.detail };
    }
    const result = outcome.result;
    if (result.kind !== "status") {
      return { state: "unavailable", reason: "BACKEND_ERROR", detail: "Unexpected reply" };
    }
    const status = result.status;
    if (status.state === "running") {
      return { state: "running", sessionId: status.sessionId, previewEndpoint: deps.origin };
    }
    if (status.state === "starting") return { state: "starting" };
    return {
      state: "unavailable",
      reason: status.reason,
      ...(status.detail ? { detail: status.detail } : {}),
    };
  };

  return {
    async ensure(botId): Promise<BotDesktopEnsureResult> {
      const status = toStatus(await call({ action: "ensure", botId }));
      return status.state === "unavailable"
        ? { ok: false, reason: status.reason, ...(status.detail ? { detail: status.detail } : {}) }
        : { ok: true, status };
    },
    async status(botId) {
      return toStatus(await call({ action: "status", botId }));
    },
    async open(botId): Promise<BotDesktopOpenResult> {
      const outcome = await call({ action: "open", botId });
      if (outcome.kind === "unavailable") {
        return { ok: false, reason: outcome.reason, detail: outcome.detail };
      }
      const result = outcome.result;
      if (result.kind !== "open") return { ok: false, reason: "BACKEND_ERROR" };
      return result.ok
        ? { ok: true, sessionId: "cloud", url: result.url, expiresAtMs: result.expiresAtMs }
        : { ok: false, reason: result.reason };
    },
    async preview(botId) {
      const outcome = await call({ action: "preview", botId });
      return outcome.kind === "result" && outcome.result.kind === "preview"
        ? outcome.result.frame
        : null;
    },
    async stop(botId) {
      await call({ action: "stop", botId });
    },
    async act(botId, input) {
      const outcome = await call({ action: "act", botId, input });
      return outcome.kind === "result" && outcome.result.kind === "act" && outcome.result.ok;
    },
  };
}

/**
 * ADR-0169: a host with its own desktop adapter keeps it (self-hosting). Otherwise it uses the Cloud
 * control service, which holds the provider credential, meters the account and checks the
 * entitlement. `undefined` when the control service is switched off.
 */
export function chooseBotDesktopSession(options: {
  direct: BotDesktopSessionPort | undefined;
  env: Readonly<Record<string, string | undefined>>;
  accessToken(): string | null;
}): BotDesktopSessionPort | undefined {
  if (options.direct) return options.direct;
  // An Amble Cloud computer has no signed-in account. It asks with its own runtime token, which
  // the control service resolves to the account that owns the computer.
  const computer = cloudRuntimeConfiguration(options.env as NodeJS.ProcessEnv, "/");
  if (computer) {
    const endpoint = new URL(computer.endpoint);
    return createBrokerBotDesktopSession({
      origin: endpoint.origin,
      path: endpoint.pathname.replace(/\/heartbeat$/u, "/bot-desktops"),
      accessToken: () => computer.token,
    });
  }
  const origin = resolveBotDesktopBrokerOrigin(options.env);
  return origin
    ? createBrokerBotDesktopSession({ origin, accessToken: options.accessToken })
    : undefined;
}
