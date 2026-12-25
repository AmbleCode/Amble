import type { BotDesktopInput } from "@amble/protocol/bot-desktop";
import { createHash } from "node:crypto";
import type {
  BotDesktopEnsureResult,
  BotDesktopFrame,
  BotDesktopOpenResult,
  BotDesktopSessionPort,
  BotDesktopStatus,
  BotDesktopUnavailableReason,
  CloudBotGatePorts,
  EgressPolicy,
} from "../bot-isolation/index.js";
import { botHash } from "./naming.js";
import { desktopAccessToken, mintTakeoverToken } from "./desktop-token.js";
import type { FlyApiClient, FlyBotAllowancePort, FlyBotsConfig } from "./types.js";

export const FLY_DESKTOP_APP_PREFIX = "amble-desk-";
const AGENT_PORT = 8080;
const FRAME_LIMIT_BYTES = 4 * 1024 * 1024;
/** 2 shared vCPUs / 2 GiB: Xvfb, a light window manager, a browser and the capture agent. */
const DESKTOP_GUEST = { cpu_kind: "shared", cpus: 2, memory_mb: 2048 } as const;

export interface FlyDesktopSessionDeps {
  api: FlyApiClient;
  config: FlyBotsConfig;
  /** The same Cloud owners that gate bot compute; none is re-implemented here. */
  gates: CloudBotGatePorts;
  allowance?: FlyBotAllowancePort;
  /** Fixed-origin HTTPS to the desktop agent only (health and frames). */
  fetcher?: typeof fetch;
  now?(): number;
  takeoverTtlMs?: number;
  egressFor?(botId: string): EgressPolicy;
  startTimeoutSeconds?: number;
  /** A running desktop nobody has opened, previewed or started for this long is stopped by `sweep`. */
  idleMs?: number;
}

interface Machine {
  id: string;
  name: string;
  state: string;
  configHash?: string;
}

class StepError extends Error {
  constructor(step: string, status: number) {
    super(`${step} failed (HTTP ${status})`);
  }
}

const record = (v: unknown): Record<string, unknown> | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

function parseMachine(value: unknown): Machine | null {
  const r = record(value);
  if (!r || typeof r.id !== "string" || typeof r.name !== "string") return null;
  const metadata = record(record(r.config)?.metadata);
  return {
    id: r.id,
    name: r.name,
    state: typeof r.state === "string" ? r.state : "unknown",
    configHash: typeof metadata?.amble_cfg === "string" ? metadata.amble_cfg : undefined,
  };
}

const isRunning = (state: string) =>
  state === "started" || state === "starting" || state === "created";

/**
 * Fly Machines adapter for a bot's streamable desktop. One app and machine per bot, in an app
 * separate from the chat-bot compute so only the desktop agent has a public service. Every
 * request is authenticated by a derived token; nothing here reaches the network in tests.
 */
export function createFlyBotDesktopSession(deps: FlyDesktopSessionDeps): BotDesktopSessionPort {
  const { api, config, gates } = deps;
  const now = deps.now ?? Date.now;
  const fetcher = deps.fetcher ?? fetch;
  const ttl = deps.takeoverTtlMs ?? 5 * 60_000;
  const timeout = deps.startTimeoutSeconds ?? 45;
  const idleMs = deps.idleMs ?? 30 * 60_000;
  /** Last person-driven use per desktop app. A host restart re-adopts running desktops as fresh. */
  const lastUsed = new Map<string, number>();
  const touch = (botId: string) => lastUsed.set(appName(botId), now());

  const appName = (botId: string) =>
    `${FLY_DESKTOP_APP_PREFIX}${botHash(config.organizationSlug, botId)}`;
  const machineName = (botId: string) => `d-${botHash(config.organizationSlug, botId)}`;
  const baseUrl = (botId: string) => `https://${appName(botId)}.fly.dev`;
  const token = (botId: string) =>
    desktopAccessToken(config.tokenSecret, config.organizationSlug, botId);

  async function gate(): Promise<BotDesktopUnavailableReason | null> {
    // Same order as the Cloud placement backend: most actionable reason first.
    if (await gates.isRevoked()) return "REVOKED";
    if (!(await gates.hasCloudEntitlement())) return "NO_ENTITLEMENT";
    if (!(await gates.isWebAccessOn())) return "WEB_ACCESS_OFF";
    if (!(await gates.hasCapacity())) return "NO_CAPACITY";
    return null;
  }

  async function call(
    step: string,
    method: "GET" | "POST" | "DELETE",
    path: string,
    body?: unknown,
    accept: readonly number[] = [200, 201, 202, 204],
  ): Promise<unknown> {
    const response = await api.request({ method, path, body });
    if (!accept.includes(response.status)) throw new StepError(step, response.status);
    return response.body;
  }

  async function findMachine(botId: string): Promise<Machine | null> {
    const body = await call(
      "list machines",
      "GET",
      `/v1/apps/${appName(botId)}/machines`,
      undefined,
      [200, 404],
    );
    if (!Array.isArray(body)) return null;
    for (const item of body) {
      const machine = parseMachine(item);
      if (machine && machine.name === machineName(botId)) return machine;
    }
    return null;
  }

  async function countDesktops(): Promise<number> {
    const apps = await call(
      "list apps",
      "GET",
      `/v1/apps?org_slug=${encodeURIComponent(config.organizationSlug)}`,
    );
    const list = (record(apps)?.apps ?? apps) as unknown;
    if (!Array.isArray(list)) return 0;
    let total = 0;
    for (const entry of list) {
      const name = record(entry)?.name;
      if (typeof name !== "string" || !name.startsWith(FLY_DESKTOP_APP_PREFIX)) continue;
      const machines = await call("list machines", "GET", `/v1/apps/${name}/machines`);
      if (Array.isArray(machines)) total += machines.filter((m) => parseMachine(m)).length;
    }
    return total;
  }

  /** Fly documents only 200 for GET /apps/{app}. A missing app is a 404 in practice, but Fly has
   * also answered 401/403/422 with an "app not found" error body, so those count as missing only
   * when the body says so. Anything else (a bad token, an outage) fails instead of creating. */
  function appIsMissing(status: number, body: unknown): boolean {
    if (status === 404) return true;
    if (![400, 401, 403, 422].includes(status)) return false;
    const text = JSON.stringify(record(body)?.error ?? "").toLowerCase();
    return /app not found|could not find app|could not resolve app/u.test(text);
  }

  async function ensureApp(botId: string): Promise<void> {
    const name = appName(botId);
    const existing = await api.request({ method: "GET", path: `/v1/apps/${name}` });
    if (existing.status === 200) return;
    if (!appIsMissing(existing.status, existing.body))
      throw new StepError("read app", existing.status);
    const created = await api.request({
      method: "POST",
      path: "/v1/apps",
      body: { name, org_slug: config.organizationSlug, network: name },
    });
    if (created.status === 409 || created.status === 422) {
      // Lost a race with another start, or the app exists but was not visible yet.
      const again = await api.request({ method: "GET", path: `/v1/apps/${name}` });
      if (again.status === 200) return;
    }
    if (![200, 201, 202, 204].includes(created.status)) {
      throw new StepError("create app", created.status);
    }
    // Public HTTPS needs an address. Only the token-checking desktop agent listens behind it.
    await call("allocate ip", "POST", `/v1/apps/${name}/ip_assignments`, { type: "shared_v4" });
    await call("allocate ip", "POST", `/v1/apps/${name}/ip_assignments`, { type: "v6" });
  }

  function machineConfig(botId: string) {
    const egress = deps.egressFor?.(botId) ?? { mode: "deny-all" as const };
    const env: Record<string, string> = {
      AMBLE_DESKTOP_BOT_ID: botId,
      AMBLE_DESKTOP_TOKEN: token(botId),
      AMBLE_DESKTOP_PORT: String(AGENT_PORT),
      AMBLE_BOT_EGRESS: JSON.stringify(egress),
    };
    const hash = createHash("sha256")
      .update(
        JSON.stringify({ image: config.image, guest: DESKTOP_GUEST, egress, proxy: "no-auto" }),
      )
      .digest("hex")
      .slice(0, 16);
    return {
      hash,
      config: {
        image: config.image,
        env,
        guest: DESKTOP_GUEST,
        restart: { policy: "no" },
        auto_destroy: false,
        services: [
          {
            protocol: "tcp",
            internal_port: AGENT_PORT,
            // Only an explicit ensure starts the desktop. Fly's proxy otherwise wakes a stopped
            // machine on any request (a status probe or an open takeover tab), which would defeat
            // stop(), revocation and the Cloud running-hour allowance (observed on live Fly).
            autostart: false,
            autostop: "off",
            ports: [{ port: 443, handlers: ["tls", "http"] }],
          },
        ],
        checks: {
          agent: {
            type: "http",
            port: AGENT_PORT,
            method: "GET",
            path: "/healthz",
            interval: "15s",
            timeout: "5s",
          },
        },
        metadata: { amble_bot_id: botId, amble_cfg: hash, amble_role: "chords-bot-desktop" },
      },
    };
  }

  async function waitFor(botId: string, machineId: string, state: "started" | "stopped") {
    await call(
      `wait ${state}`,
      "GET",
      `/v1/apps/${appName(botId)}/machines/${machineId}/wait?state=${state}&timeout=${timeout}`,
    );
  }

  async function withinCapacity(replacing: boolean): Promise<boolean> {
    if (deps.allowance && !(await deps.allowance.hasAllowanceLeft())) return false;
    if (replacing) return true;
    return (await countDesktops()) < config.maxMachines;
  }

  async function destroy(botId: string, machine: Machine): Promise<void> {
    if (isRunning(machine.state)) {
      await api.request({
        method: "POST",
        path: `/v1/apps/${appName(botId)}/machines/${machine.id}/stop`,
      });
    }
    await call(
      "delete machine",
      "DELETE",
      `/v1/apps/${appName(botId)}/machines/${machine.id}?force=true`,
      undefined,
      [200, 202, 204, 404],
    );
  }

  /** True only when the agent itself answers; a started VM alone is not a working desktop. */
  async function agentHealthy(botId: string): Promise<boolean> {
    try {
      const response = await fetcher(`${baseUrl(botId)}/healthz`, {
        redirect: "error",
        credentials: "omit",
        signal: AbortSignal.timeout(3000),
      });
      return response.status === 200;
    } catch {
      return false;
    }
  }

  async function stopQuietly(botId: string): Promise<void> {
    try {
      const machine = await findMachine(botId);
      if (machine && isRunning(machine.state)) {
        await call(
          "stop machine",
          "POST",
          `/v1/apps/${appName(botId)}/machines/${machine.id}/stop`,
        );
      }
    } catch {
      // Best effort; the placement owner's revoke path also stops compute.
    }
  }

  async function blocked(botId: string): Promise<BotDesktopUnavailableReason | null> {
    const reason = await gate();
    // Ended authority stops the desktop, not only new requests (security over continuity).
    if (reason === "REVOKED") await stopQuietly(botId);
    return reason;
  }

  function failure(error: unknown): { ok: false; reason: "BACKEND_ERROR"; detail: string } {
    // Step and status only: Fly bodies can echo configuration.
    return {
      ok: false,
      reason: "BACKEND_ERROR",
      detail: error instanceof StepError ? error.message : "Fly request failed before a response",
    };
  }

  async function statusFor(botId: string, machineId: string): Promise<BotDesktopEnsureResult> {
    return (await agentHealthy(botId))
      ? {
          ok: true,
          status: { state: "running", sessionId: machineId, previewEndpoint: baseUrl(botId) },
        }
      : { ok: true, status: { state: "starting" } };
  }

  return {
    async ensure(botId): Promise<BotDesktopEnsureResult> {
      const reason = await blocked(botId);
      if (reason) return { ok: false, reason };
      try {
        await ensureApp(botId);
        const desired = machineConfig(botId);
        const existing = await findMachine(botId);
        // A running desktop is never destroyed to apply a changed setting; that would cut off the
        // person's session. The change applies at the next start after it stops.
        if (existing && isRunning(existing.state)) {
          touch(botId);
          return await statusFor(botId, existing.id);
        }
        if (existing && existing.configHash === desired.hash) {
          if (!(await withinCapacity(true))) return { ok: false, reason: "NO_CAPACITY" };
          if (existing.state === "stopping") await waitFor(botId, existing.id, "stopped");
          await call(
            "start machine",
            "POST",
            `/v1/apps/${appName(botId)}/machines/${existing.id}/start`,
          );
          await waitFor(botId, existing.id, "started");
          touch(botId);
          return { ok: true, status: { state: "starting" } };
        }
        if (!(await withinCapacity(existing !== null))) {
          return { ok: false, reason: "NO_CAPACITY" };
        }
        if (existing) await destroy(botId, existing);
        const created = parseMachine(
          await call("create machine", "POST", `/v1/apps/${appName(botId)}/machines`, {
            name: machineName(botId),
            region: config.region,
            config: desired.config,
          }),
        );
        if (!created) throw new StepError("create machine", 200);
        try {
          await waitFor(botId, created.id, "started");
        } catch (error) {
          await api
            .request({
              method: "POST",
              path: `/v1/apps/${appName(botId)}/machines/${created.id}/stop`,
            })
            .catch(() => undefined);
          throw error;
        }
        touch(botId);
        return { ok: true, status: { state: "starting" } };
      } catch (error) {
        return failure(error);
      }
    },

    async status(botId): Promise<BotDesktopStatus> {
      const reason = await blocked(botId);
      if (reason) return { state: "unavailable", reason };
      try {
        const machine = await findMachine(botId);
        if (!machine || !isRunning(machine.state)) {
          return { state: "unavailable", reason: "NO_RUNTIME", detail: "No desktop is running" };
        }
        const result = await statusFor(botId, machine.id);
        return result.ok ? result.status : { state: "unavailable", reason: result.reason };
      } catch (error) {
        return { state: "unavailable", reason: "BACKEND_ERROR", detail: failure(error).detail };
      }
    },

    async open(botId): Promise<BotDesktopOpenResult> {
      const reason = await blocked(botId);
      if (reason) return { ok: false, reason };
      try {
        const machine = await findMachine(botId);
        if (!machine || !isRunning(machine.state) || !(await agentHealthy(botId))) {
          return { ok: false, reason: "NOT_RUNNING" };
        }
      } catch (error) {
        return { ok: false, reason: "BACKEND_ERROR", detail: failure(error).detail };
      }
      touch(botId);
      const expiresAtMs = now() + ttl;
      const url = `${baseUrl(botId)}/?t=${mintTakeoverToken(token(botId), botId, expiresAtMs)}`;
      return { ok: true, sessionId: machineName(botId), url, expiresAtMs };
    },

    async act(botId, input): Promise<boolean> {
      if (await blocked(botId)) return false;
      const send = async (path: string, body: unknown) => {
        const response = await fetcher(`${baseUrl(botId)}${path}`, {
          method: "POST",
          redirect: "error",
          credentials: "omit",
          signal: AbortSignal.timeout(10_000),
          headers: {
            authorization: `Bearer ${token(botId)}`,
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
        });
        return response.ok;
      };
      try {
        for (const [path, body] of agentRequests(input)) {
          if (!(await send(path, body))) return false;
        }
        touch(botId);
        return true;
      } catch {
        return false;
      }
    },

    async preview(botId): Promise<BotDesktopFrame | null> {
      if (await blocked(botId)) return null;
      try {
        const response = await fetcher(`${baseUrl(botId)}/v1/screenshot`, {
          redirect: "error",
          credentials: "omit",
          signal: AbortSignal.timeout(5000),
          headers: { authorization: `Bearer ${token(botId)}` },
        });
        if (
          response.status !== 200 ||
          !response.headers.get("content-type")?.startsWith("image/png")
        ) {
          return null;
        }
        const bytes = Buffer.from(await response.arrayBuffer());
        if (bytes.length === 0 || bytes.length > FRAME_LIMIT_BYTES) return null;
        touch(botId);
        return { dataBase64: bytes.toString("base64"), mimeType: "image/png" };
      } catch {
        return null;
      }
    },

    /**
     * Stops running desktops whose Cloud authority has ended, and ones idle past `idleMs`.
     * Web Access being off never stops a Cloud computer (Design.md), so it is not checked here.
     * Per-desktop failures are skipped and retried on the next sweep.
     */
    async sweep(): Promise<{ stopped: number }> {
      let stopped = 0;
      let lapsed: boolean;
      try {
        lapsed = (await gates.isRevoked()) || !(await gates.hasCloudEntitlement());
      } catch {
        // An unreadable entitlement is not proof it ended; idle shutdown still applies below.
        lapsed = false;
      }
      const stopIdleMachine = async (
        name: string,
        item: unknown,
        entitlementLapsed: boolean,
      ): Promise<number> => {
        const machine = parseMachine(item);
        if (!machine || !isRunning(machine.state)) return 0;
        const seen = lastUsed.get(name);
        if (seen === undefined) lastUsed.set(name, now());
        if (!entitlementLapsed && (seen === undefined || now() - seen < idleMs)) return 0;
        await call("stop machine", "POST", `/v1/apps/${name}/machines/${machine.id}/stop`);
        lastUsed.delete(name);
        return 1;
      };
      try {
        const apps = await call(
          "list apps",
          "GET",
          `/v1/apps?org_slug=${encodeURIComponent(config.organizationSlug)}`,
        );
        const list = (record(apps)?.apps ?? apps) as unknown;
        if (!Array.isArray(list)) return { stopped };
        for (const entry of list) {
          const name = record(entry)?.name;
          if (typeof name !== "string" || !name.startsWith(FLY_DESKTOP_APP_PREFIX)) continue;
          try {
            const machines = await call("list machines", "GET", `/v1/apps/${name}/machines`);
            if (!Array.isArray(machines)) continue;
            for (const item of machines) stopped += await stopIdleMachine(name, item, lapsed);
          } catch {
            // Retried on the next sweep.
          }
        }
      } catch {
        // Fly unreachable; the next sweep retries.
      }
      return { stopped };
    },

    async stop(botId): Promise<void> {
      const machine = await findMachine(botId);
      if (machine && isRunning(machine.state)) {
        await call(
          "stop machine",
          "POST",
          `/v1/apps/${appName(botId)}/machines/${machine.id}/stop`,
        );
        await waitFor(botId, machine.id, "stopped");
      }
    },
  };
}

/** The desktop agent's own requests for one input. A click is a press and a release. */
function agentRequests(input: BotDesktopInput): Array<[string, unknown]> {
  switch (input.type) {
    case "launch":
      return [["/v1/launch", { url: input.url }]];
    case "click": {
      const at = { type: "mouse", button: input.button, x: input.x, y: input.y };
      return [
        ["/v1/input", { ...at, action: "down" }],
        ["/v1/input", { ...at, action: "up" }],
      ];
    }
    case "text":
      return [["/v1/input", { type: "text", text: input.text }]];
    case "key":
      return [["/v1/input", { type: "key", key: input.key }]];
    case "scroll":
      return [["/v1/input", { type: "wheel", deltaY: input.deltaY, x: input.x, y: input.y }]];
  }
}
