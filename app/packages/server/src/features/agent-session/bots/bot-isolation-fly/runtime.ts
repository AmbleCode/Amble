import { createHash, randomBytes } from "node:crypto";
import type { BotComputeRuntimePort } from "../bot-isolation/index.js";
import { DEFAULT_EGRESS_POLICY } from "../bot-isolation/index.js";
import type {
  BackendEnsureInput,
  BackendEnsureResult,
  BackendInstance,
} from "../bot-isolation/index.js";
import {
  FLY_BOT_APP_PREFIX,
  FLY_BOT_MOUNT_PATH,
  FLY_BOT_VOLUME_NAME,
  appNameFor,
  botAccessToken,
  machineNameFor,
} from "./naming.js";
import {
  FLY_BOT_PROFILES,
  type FlyApiClient,
  type FlyBotAllowancePort,
  type FlyBotProfileName,
  type FlyBotRegistrationPort,
  type FlyBotsConfig,
} from "./types.js";

export interface FlyChordsRuntimeDeps {
  api: FlyApiClient;
  config: FlyBotsConfig;
  allowance?: FlyBotAllowancePort;
  /** When present and it issues a registration, the VM runs a Amble daemon that registers itself. */
  registration?: FlyBotRegistrationPort;
  /** Which size a bot gets; default is the small chat profile. */
  selectProfile?(botId: string): FlyBotProfileName;
  startTimeoutSeconds?: number;
}

class FlyStepError extends Error {
  constructor(
    readonly step: string,
    readonly status: number,
  ) {
    super(`${step} failed (HTTP ${status})`);
    this.name = "FlyStepError";
  }
}

interface FlyMachine {
  id: string;
  name: string;
  state: string;
  botId?: string;
  configHash?: string;
  /** Environment the machine was created with; read only to rebuild it after a host restart. */
  env?: Record<string, string>;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parseMachine(value: unknown): FlyMachine | null {
  const record = asRecord(value);
  if (!record || typeof record.id !== "string" || typeof record.name !== "string") return null;
  const metadata = asRecord(asRecord(record.config)?.metadata);
  const rawEnv = asRecord(asRecord(record.config)?.env);
  const env: Record<string, string> = {};
  for (const [key, envValue] of Object.entries(rawEnv ?? {})) {
    if (typeof envValue === "string") env[key] = envValue;
  }
  return {
    env,
    id: record.id,
    name: record.name,
    state: typeof record.state === "string" ? record.state : "unknown",
    botId: typeof metadata?.amble_bot_id === "string" ? metadata.amble_bot_id : undefined,
    configHash: typeof metadata?.amble_cfg === "string" ? metadata.amble_cfg : undefined,
  };
}

function isRunning(state: string): boolean {
  return state === "started" || state === "starting" || state === "created";
}

/** Fly Machines adapter for isolated Chords bots. One app, volume and machine per bot. */
export function createFlyChordsRuntime(deps: FlyChordsRuntimeDeps): BotComputeRuntimePort {
  const { api, config } = deps;
  const lastInput = new Map<string, BackendEnsureInput>();
  // A daemon-hosting machine needs the larger profile unless the owner chose one.
  const registered = new Set<string>();

  function profileFor(botId: string): FlyBotProfileName {
    return deps.selectProfile?.(botId) ?? (registered.has(botId) ? "bot-tasks" : "bot");
  }

  async function withRegistration(input: BackendEnsureInput): Promise<BackendEnsureInput> {
    const registration = await deps.registration?.issue(input.botId);
    if (!registration) {
      registered.delete(input.botId);
      return input;
    }
    registered.add(input.botId);
    return {
      ...input,
      env: {
        ...input.env,
        AMBLE_CLOUD_COMPUTER_ID: registration.computerId,
        AMBLE_CLOUD_RUNTIME_URL: registration.runtimeUrl,
        AMBLE_CLOUD_RUNTIME_TOKEN: registration.runtimeToken,
      },
    };
  }

  async function call(
    step: string,
    method: "GET" | "POST" | "DELETE",
    path: string,
    body?: unknown,
    accept: readonly number[] = [200, 201, 202, 204],
  ): Promise<unknown> {
    const response = await api.request({ method, path, body });
    if (!accept.includes(response.status)) throw new FlyStepError(step, response.status);
    return response.body;
  }

  async function findMachine(appName: string, machineName: string): Promise<FlyMachine | null> {
    const body = await call(
      "list machines",
      "GET",
      `/v1/apps/${appName}/machines`,
      undefined,
      [200, 404],
    );
    if (!Array.isArray(body)) return null;
    for (const item of body) {
      const machine = parseMachine(item);
      if (machine && machine.name === machineName) return machine;
    }
    return null;
  }

  async function listAllMachines(): Promise<readonly FlyMachine[]> {
    const apps = await call(
      "list apps",
      "GET",
      `/v1/apps?org_slug=${encodeURIComponent(config.organizationSlug)}`,
    );
    const names = (asRecord(apps)?.apps ?? apps) as unknown;
    const out: FlyMachine[] = [];
    if (!Array.isArray(names)) return out;
    for (const entry of names) {
      const name = asRecord(entry)?.name;
      if (typeof name !== "string" || !name.startsWith(FLY_BOT_APP_PREFIX)) continue;
      const machines = await call("list machines", "GET", `/v1/apps/${name}/machines`);
      if (!Array.isArray(machines)) continue;
      for (const item of machines) {
        const machine = parseMachine(item);
        if (machine) out.push(machine);
      }
    }
    return out;
  }

  async function ensureApp(appName: string): Promise<void> {
    const existing = await api.request({ method: "GET", path: `/v1/apps/${appName}` });
    if (existing.status === 200) return;
    if (existing.status !== 404) throw new FlyStepError("read app", existing.status);
    // Own private network per app: bots cannot reach each other.
    await call("create app", "POST", "/v1/apps", {
      name: appName,
      org_slug: config.organizationSlug,
      network: appName,
    });
  }

  async function ensureVolume(appName: string, sizeGb: number): Promise<string> {
    const volumes = await call("list volumes", "GET", `/v1/apps/${appName}/volumes`);
    if (Array.isArray(volumes)) {
      for (const volume of volumes) {
        const record = asRecord(volume);
        if (
          record?.name === FLY_BOT_VOLUME_NAME &&
          typeof record.id === "string" &&
          record.state !== "destroyed" &&
          record.state !== "pending_destroy"
        ) {
          return record.id;
        }
      }
    }
    const created = asRecord(
      await call("create volume", "POST", `/v1/apps/${appName}/volumes`, {
        name: FLY_BOT_VOLUME_NAME,
        region: config.region,
        size_gb: sizeGb,
        encrypted: true,
      }),
    );
    if (typeof created?.id !== "string") throw new FlyStepError("create volume", 200);
    return created.id;
  }

  /** The values that decide whether an existing machine still matches. Secrets are excluded. */
  function configHash(input: BackendEnsureInput, profileName: FlyBotProfileName): string {
    const env: Record<string, string> = {
      ...input.env,
      AMBLE_BOT_EGRESS: JSON.stringify(input.egress),
    };
    for (const name of SECRET_ENV) delete env[name];
    return createHash("sha256")
      .update(JSON.stringify({ image: config.image, profileName, env: sortedEnvForHash(env) }))
      .digest("hex")
      .slice(0, 16);
  }

  function configFor(input: BackendEnsureInput, profileName: FlyBotProfileName, nonce: string) {
    const profile = FLY_BOT_PROFILES[profileName];
    const env: Record<string, string> = {
      ...input.env,
      AMBLE_BOT_TOKEN: botAccessToken(
        config.tokenSecret,
        config.organizationSlug,
        input.botId,
        nonce,
      ),
      AMBLE_BOT_EGRESS: JSON.stringify(input.egress),
    };
    return { profile, env, hash: configHash(input, profileName) };
  }

  async function startFresh(
    input: BackendEnsureInput,
    appName: string,
    machineName: string,
  ): Promise<BackendEnsureResult> {
    const profileName = profileFor(input.botId);
    // Fixed when this machine is created, so replacing the machine replaces its token.
    const nonce = randomBytes(12).toString("hex");
    const { profile, env, hash } = configFor(input, profileName, nonce);
    const volumeId = await ensureVolume(appName, profile.volumeGb);
    const created = parseMachine(
      await call("create machine", "POST", `/v1/apps/${appName}/machines`, {
        name: machineName,
        region: config.region,
        config: {
          image: config.image,
          env,
          guest: { cpu_kind: profile.cpuKind, cpus: profile.cpus, memory_mb: profile.memoryMb },
          restart: { policy: "no" },
          auto_destroy: false,
          // No services: nothing is published, nothing is reachable from the internet.
          services: [],
          mounts: [{ volume: volumeId, path: FLY_BOT_MOUNT_PATH }],
          metadata: {
            amble_bot_id: input.botId,
            amble_cfg: hash,
            amble_tok: nonce,
            amble_role: "chords-bot",
          },
        },
      }),
    );
    if (!created) throw new FlyStepError("create machine", 200);
    return waitStarted(appName, created.id, input.botId);
  }

  async function waitStarted(
    appName: string,
    machineId: string,
    botId: string,
  ): Promise<BackendEnsureResult> {
    const timeout = deps.startTimeoutSeconds ?? 30;
    try {
      await call(
        "wait started",
        "GET",
        `/v1/apps/${appName}/machines/${machineId}/wait?state=started&timeout=${timeout}`,
      );
    } catch (error) {
      // Do not leave a machine that never came up billing seconds.
      await api
        .request({ method: "POST", path: `/v1/apps/${appName}/machines/${machineId}/stop` })
        .catch(() => undefined);
      throw error;
    }
    return { ok: true, instance: instanceOf(appName, machineId, botId, "running") };
  }

  async function waitStopped(appName: string, machineId: string): Promise<void> {
    await call(
      "wait stopped",
      "GET",
      `/v1/apps/${appName}/machines/${machineId}/wait?state=stopped&timeout=${deps.startTimeoutSeconds ?? 30}`,
    );
  }

  async function runEnsure(rawInput: BackendEnsureInput): Promise<BackendEnsureResult> {
    lastInput.set(rawInput.botId, rawInput);
    const input = await withRegistration(rawInput);
    const appName = appNameFor(config.organizationSlug, input.botId);
    const machineName = machineNameFor(config.organizationSlug, input.botId);
    const profileName = profileFor(input.botId);
    const hash = configHash(input, profileName);

    await ensureApp(appName);
    const existing = await findMachine(appName, machineName);
    // A running machine is never destroyed to apply a changed setting: that would cut off work
    // in progress. The change applies at the next start after it stops.
    if (existing && isRunning(existing.state)) {
      return {
        ok: true,
        instance: instanceOf(appName, existing.id, input.botId, "running"),
      };
    }
    if (existing && existing.configHash === hash) {
      // The machine already exists, so only the allowance applies, not the machine cap.
      if (!(await withinCapacity(true))) return noCapacity();
      // Fly stops asynchronously; starting a machine still `stopping` is rejected.
      if (existing.state === "stopping") await waitStopped(appName, existing.id);
      await call("start machine", "POST", `/v1/apps/${appName}/machines/${existing.id}/start`);
      return waitStarted(appName, existing.id, input.botId);
    }

    // Check and create under one lock so two bots starting together cannot both take the last slot.
    return serializeCapacity(async () => {
      if (!(await withinCapacity(existing !== null))) return noCapacity();
      if (existing) {
        // Env/egress/size changed while stopped: replace the machine; the volume is untouched.
        await destroyMachine(appName, existing);
      }
      return startFresh(input, appName, machineName);
    });
  }

  let capacityQueue: Promise<unknown> = Promise.resolve();
  function serializeCapacity<T>(action: () => Promise<T>): Promise<T> {
    const run = capacityQueue.then(action);
    capacityQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async function withinCapacity(replacing: boolean): Promise<boolean> {
    if (deps.allowance && !(await deps.allowance.hasAllowanceLeft())) return false;
    if (replacing) return true;
    const machines = await listAllMachines();
    return machines.length < config.maxMachines;
  }

  function noCapacity(): BackendEnsureResult {
    return {
      ok: false,
      reason: "NO_CAPACITY",
      detail: "Bot compute allowance or machine cap reached",
    };
  }

  async function destroyMachine(appName: string, machine: FlyMachine): Promise<void> {
    if (isRunning(machine.state)) {
      await api.request({
        method: "POST",
        path: `/v1/apps/${appName}/machines/${machine.id}/stop`,
      });
    }
    await call(
      "delete machine",
      "DELETE",
      `/v1/apps/${appName}/machines/${machine.id}?force=true`,
      undefined,
      [200, 202, 204, 404],
    );
  }

  function failure(error: unknown): BackendEnsureResult {
    // Status and step only: Fly bodies can echo configuration, so they are never surfaced.
    const detail =
      error instanceof FlyStepError ? error.message : "Fly request failed before a response";
    return { ok: false, reason: "BACKEND_ERROR", detail };
  }

  return {
    async ensure(input) {
      try {
        return await runEnsure(input);
      } catch (error) {
        return failure(error);
      }
    },
    async stop(botId) {
      const appName = appNameFor(config.organizationSlug, botId);
      const machine = await findMachine(appName, machineNameFor(config.organizationSlug, botId));
      if (machine && isRunning(machine.state)) {
        await call("stop machine", "POST", `/v1/apps/${appName}/machines/${machine.id}/stop`);
        await waitStopped(appName, machine.id);
      }
    },
    async reset(botId) {
      try {
        const appName = appNameFor(config.organizationSlug, botId);
        const machine = await findMachine(appName, machineNameFor(config.organizationSlug, botId));
        // After a host restart the last request is gone; the machine still carries it.
        const input = lastInput.get(botId) ?? (machine ? inputFromMachine(botId, machine) : null);
        if (!input) {
          return {
            ok: false,
            reason: "NO_RUNTIME",
            detail: "Unknown bot; start it before resetting",
          };
        }
        if (machine) await destroyMachine(appName, machine);
        return await runEnsure(input);
      } catch (error) {
        return failure(error);
      }
    },
    async list() {
      const machines = await listAllMachines();
      const out: BackendInstance[] = [];
      for (const machine of machines) {
        if (!machine.botId) continue;
        const appName = appNameFor(config.organizationSlug, machine.botId);
        out.push(
          instanceOf(
            appName,
            machine.id,
            machine.botId,
            isRunning(machine.state) ? "running" : "stopped",
          ),
        );
      }
      return out;
    },
  };
}

function instanceOf(
  appName: string,
  machineId: string,
  botId: string,
  state: "running" | "stopped",
): BackendInstance {
  // Private 6PN address only; there is no public endpoint to hand out.
  return { botId, instanceId: machineId, state, endpoint: `fly-private://${appName}/${machineId}` };
}

/** Secrets that change per machine or per registration; never part of the config hash. */
const SECRET_ENV: readonly string[] = ["AMBLE_BOT_TOKEN", "AMBLE_CLOUD_RUNTIME_TOKEN"];
/** Variables this adapter adds itself; they are rebuilt, never copied back from a machine. */
const ADAPTER_ENV: readonly string[] = [
  "AMBLE_BOT_TOKEN",
  "AMBLE_BOT_EGRESS",
  "AMBLE_CLOUD_COMPUTER_ID",
  "AMBLE_CLOUD_RUNTIME_URL",
  "AMBLE_CLOUD_RUNTIME_TOKEN",
];

function parseEgress(value: string | undefined): BackendEnsureInput["egress"] {
  try {
    const parsed = asRecord(JSON.parse(value ?? "null"));
    if (parsed?.mode === "allow-list" && Array.isArray(parsed.hosts)) {
      const hosts = parsed.hosts.filter((host): host is string => typeof host === "string");
      return { mode: "allow-list", hosts };
    }
  } catch {
    // Fall through to the safe default.
  }
  return DEFAULT_EGRESS_POLICY;
}

/** Rebuild an ensure request from an existing machine. Unreadable egress becomes deny-all. */
function inputFromMachine(botId: string, machine: FlyMachine): BackendEnsureInput {
  const env: Record<string, string> = { ...machine.env };
  const egress = parseEgress(env.AMBLE_BOT_EGRESS);
  for (const name of ADAPTER_ENV) delete env[name];
  return { botId, egress, env };
}

function sortedEnvForHash(env: Record<string, string>): Array<[string, string]> {
  return Object.entries(env).sort(([a], [b]) => (a < b ? -1 : 1));
}
