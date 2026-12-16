import path from "node:path";
import { open } from "node:fs/promises";
import { readAmbleEnv } from "../../../utils/amble-env.js";
import { readRuntimeState, writeRuntimeState } from "./private-state.js";
import { z } from "zod";
import {
  CloudRuntimeCommandResultSchema,
  CloudRuntimeHeartbeatSchema,
  CloudRuntimeHeartbeatResponseSchema,
  type CloudRuntimeCommand,
  type CloudRuntimeCommandResult,
  type CloudRuntimeHeartbeat,
} from "@getpaseo/protocol/cloud-runtime";
import type { OwnerInvitation } from "@getpaseo/protocol/remote-access";
import type { HostDirectoryOffer } from "@getpaseo/protocol/host-directory";

export interface CloudRuntimeConfiguration {
  computerId: string;
  endpoint: string;
  token: string;
  stateFile: string;
}
export interface CloudRuntimeHost {
  snapshot(): Promise<
    Omit<CloudRuntimeHeartbeat, "sequence" | "observedAt" | "commandResults" | "bootId">
  >;
  quiesce(input: { allowActiveTasks: boolean; signal: AbortSignal }): Promise<void>;
  quiesceState(): "open" | "tentative" | "quiesced";
  restoreQuiesced(): void;
  createInvitation(signal: AbortSignal): Promise<OwnerInvitation>;
}
const StateSchema = z
  .object({
    bootId: z.string().uuid().optional(),
    sequence: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER - 1),
    commands: z
      .array(
        z
          .object({
            id: z.string().min(1).max(160),
            kind: z.enum(["quiesce", "connection"]),
            principal: z.string().min(1).max(160).optional(),
            state: z.enum(["claimed", "complete"]),
            result: CloudRuntimeCommandResultSchema.optional(),
            acknowledged: z.boolean().optional(),
            invitationExpiresAt: z.number().int().nonnegative().optional(),
          })
          .strict(),
      )
      .max(10000),
  })
  .strict();
type State = z.infer<typeof StateSchema>;
const RUNTIME_FEATURES_HEADER = "X-Amble-Runtime-Features";
const RUNTIME_FEATURES = "command-principal";
const MAX_JOURNAL_BYTES = 4 * 1024 * 1024;

async function runtimeBootId(injected?: string): Promise<string> {
  if (injected !== undefined) return z.string().uuid().parse(injected);
  if (process.platform !== "linux") throw new Error("CLOUD_RUNTIME_BOOT_ID_UNAVAILABLE");
  const handle = await open("/proc/sys/kernel/random/boot_id", "r");
  try {
    const bytes = Buffer.alloc(129);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
    if (bytesRead > 128) throw new Error("CLOUD_RUNTIME_BOOT_ID_INVALID");
    return z.string().uuid().parse(bytes.subarray(0, bytesRead).toString("utf8").trim());
  } finally {
    await handle.close();
  }
}

export function cloudRuntimeConfiguration(
  env: NodeJS.ProcessEnv,
  home: string,
): CloudRuntimeConfiguration | null {
  const values = [
    readAmbleEnv(env, "CLOUD_COMPUTER_ID"),
    readAmbleEnv(env, "CLOUD_RUNTIME_URL"),
    readAmbleEnv(env, "CLOUD_RUNTIME_TOKEN"),
  ];
  if (values.every((value) => !value)) return null;
  const [computerId, endpoint, token] = values;
  if (
    !computerId ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(computerId) ||
    !endpoint ||
    !token ||
    !/^[A-Za-z0-9_-]{32,256}$/.test(token)
  ) {
    throw new Error("CLOUD_RUNTIME_CONFIGURATION_INVALID");
  }
  const url = new URL(endpoint);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== `/v1/cloud-runtime/${encodeURIComponent(computerId)}/heartbeat`
  ) {
    throw new Error("CLOUD_RUNTIME_CONFIGURATION_INVALID");
  }
  return {
    computerId,
    endpoint: url.href,
    token,
    stateFile: path.join(home, "cloud-runtime", "reporter.json"),
  };
}

async function save(file: string, state: State): Promise<void> {
  await writeRuntimeState(file, state, MAX_JOURNAL_BYTES);
}

function controlFeatureSet(value: string | null): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((feature) => feature.trim())
      .filter(Boolean),
  );
}

type HeartbeatSnapshot = Omit<
  CloudRuntimeHeartbeat,
  "sequence" | "observedAt" | "commandResults" | "bootId"
>;

/** COMPAT(cloud-checkpoint-import): omit imported evidence until control advertises support. */
function buildHeartbeat(input: {
  snapshot: HeartbeatSnapshot;
  bootId: string;
  sequence: number;
  observedAt: string;
  commandResults: CloudRuntimeCommandResult[];
  acceptImport: boolean;
  acceptScheduledWake: boolean;
}): CloudRuntimeHeartbeat {
  const payload: Record<string, unknown> = {
    ...input.snapshot,
    bootId: input.bootId,
    sequence: input.sequence,
    observedAt: input.observedAt,
    commandResults: input.commandResults,
  };
  if (!input.acceptImport) {
    delete payload.importedRevision;
    delete payload.importedAt;
  }
  // COMPAT(cloudScheduledWake): an older control parses heartbeats strictly.
  if (!input.acceptScheduledWake) delete payload.nextWakeAt;
  return CloudRuntimeHeartbeatSchema.parse(payload);
}

/** One outbound loop; command claims survive crashes and never mint an invitation twice. */
export async function createCloudRuntimeReporter(deps: {
  configuration: CloudRuntimeConfiguration;
  host: CloudRuntimeHost;
  fetch?: typeof fetch;
  intervalMs?: number;
  now?: () => number;
  /** Host boot identity; tests on non-Linux inject an explicit UUID. */
  bootId?: string;
}) {
  const config = deps.configuration;
  const fetcher = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const lifetime = new AbortController();
  const bootId = await runtimeBootId(deps.bootId);
  let state: State;
  try {
    try {
      state = StateSchema.parse(await readRuntimeState(config.stateFile, MAX_JOURNAL_BYTES));
      const sameBoot = state.bootId === bootId;
      if (
        sameBoot &&
        state.commands.some(
          (command) =>
            command.kind === "quiesce" && command.result?.ok && command.result.bootId === bootId,
        )
      ) {
        deps.host.restoreQuiesced();
        if (deps.host.quiesceState() !== "quiesced")
          throw new Error("CLOUD_RUNTIME_FENCE_RESTORE_FAILED");
      }
      state.bootId = bootId;
      for (const command of state.commands)
        if (command.kind === "quiesce" && command.result?.bootId !== bootId) {
          // Prior-boot outcomes stay immutable for audit, but cannot acknowledge a
          // current fence. Control owns issuing a new physical command for this boot.
          command.acknowledged = true;
        }
      // The pairing owner keeps invitation authority in memory. A persisted code
      // cannot survive its owner restarting, and must never appear usable afterward.
      for (const command of state.commands)
        if (command.kind === "connection" && command.result?.invitation) {
          // Control may already have accepted this exact success before its reply
          // was lost. Retire its private code without sending a conflicting outcome.
          delete command.result;
          command.acknowledged = true;
          delete command.invitationExpiresAt;
        }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      state = { sequence: 0, commands: [], bootId };
    }
  } catch {
    throw new Error("CLOUD_RUNTIME_STORAGE_INVALID");
  }
  let pending: Promise<void> | null = null;
  let lastSuccessfulReport: number | null = null;
  // Feature support belongs to this connection, never to a persisted journal.
  let controlAcceptsOutcome = false;
  let controlAcceptsCheckpointImport = false;
  let controlAcceptsScheduledWake = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  async function replay(
    existing: State["commands"][number],
    command: CloudRuntimeCommand,
  ): Promise<void> {
    if (existing.kind !== command.kind) throw new Error("CLOUD_RUNTIME_COMMAND_INVALID");
    // An ID belongs to the principal that first claimed it; another issuer can neither
    // read its recorded outcome nor trigger a second execution.
    // A journal entry written before the VM advertised the field is unbound and stays valid.
    if (existing.principal !== undefined && existing.principal !== command.principal)
      throw new Error("CLOUD_RUNTIME_COMMAND_PRINCIPAL_MISMATCH");
    if (existing.state === "claimed") {
      const gate = deps.host.quiesceState();
      // Never acknowledge a failed stop while its admission fence is uncertain.
      if (command.kind === "quiesce" && gate === "tentative") return;
      existing.result = {
        id: command.id,
        kind: command.kind,
        ok: command.kind === "quiesce" && gate === "quiesced",
        ...(command.kind === "quiesce" ? { bootId } : { outcome: "unknown" as const }),
      };
      existing.state = "complete";
    }
    if (existing.result) existing.acknowledged = false;
    await save(config.stateFile, state);
  }

  async function execute(command: CloudRuntimeCommand): Promise<void> {
    if (command.kind === "quiesce" && command.bootId !== bootId)
      throw new Error("CLOUD_RUNTIME_COMMAND_BOOT_MISMATCH");
    const existing = state.commands.find((item) => item.id === command.id);
    if (existing) return replay(existing, command);
    if (state.commands.length >= 10000) throw new Error("CLOUD_RUNTIME_COMMAND_LIMIT");
    const receipt: State["commands"][number] = {
      id: command.id,
      kind: command.kind,
      ...(command.principal === undefined ? {} : { principal: command.principal }),
      state: "claimed",
    };
    state.commands.push(receipt);
    await save(config.stateFile, state);
    let result: CloudRuntimeCommandResult | undefined;
    const timeout = AbortSignal.timeout(30000);
    const signal = AbortSignal.any([lifetime.signal, timeout]);
    try {
      if (command.kind === "quiesce") {
        await deps.host.quiesce({ allowActiveTasks: command.allowActiveTasks === true, signal });
        if (deps.host.quiesceState() !== "quiesced")
          throw new Error("CLOUD_RUNTIME_FENCE_REQUIRED");
        result = { id: command.id, kind: command.kind, ok: true, bootId };
      } else {
        const invitation = await deps.host.createInvitation(signal);
        result = { id: command.id, kind: command.kind, ok: true, invitation };
        receipt.invitationExpiresAt = now() + 295000;
      }
    } catch {
      const gate = deps.host.quiesceState();
      if (command.kind !== "quiesce" || gate !== "tentative") {
        result = {
          id: command.id,
          kind: command.kind,
          ok: command.kind === "quiesce" && gate === "quiesced",
        };
        if (command.kind === "quiesce") result.bootId = bootId;
        else if (signal.aborted) result.outcome = "unknown";
      }
    }
    if (!result) return;
    receipt.state = "complete";
    receipt.result = CloudRuntimeCommandResultSchema.parse(result);
    await save(config.stateFile, state);
  }

  async function exchange(): Promise<void> {
    const snapshot = await deps.host.snapshot();
    for (const item of state.commands)
      if (
        item.result?.invitation &&
        (item.invitationExpiresAt === undefined || now() >= item.invitationExpiresAt)
      ) {
        delete item.result;
        item.acknowledged = true;
        delete item.invitationExpiresAt;
      }
    state.sequence++;
    await save(config.stateFile, state);
    const results = state.commands
      .flatMap((item) => (item.result && !item.acknowledged ? [item.result] : []))
      .slice(0, 32)
      .map((result) => {
        // COMPAT(cloud-command-outcome): preserve strict older controls through 2027-10-28.
        if (controlAcceptsOutcome || result.outcome === undefined) return result;
        const { outcome: _outcome, ...legacy } = result;
        return legacy;
      });
    const heartbeat = buildHeartbeat({
      snapshot,
      bootId,
      sequence: state.sequence,
      observedAt: new Date(now()).toISOString(),
      commandResults: results,
      acceptImport: controlAcceptsCheckpointImport,
      acceptScheduledWake: controlAcceptsScheduledWake,
    });
    const response = await fetcher(config.endpoint, {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        // COMPAT(cloud-command-principal): added in v0.1.9, remove after 2027-06-30.
        // A header, not a body field: an older strict control ignores it instead of rejecting.
        [RUNTIME_FEATURES_HEADER]: RUNTIME_FEATURES,
        // COMPAT(lyreWireNames): a pre-rename control plane reads the old spelling; remove after 2027-05-16.
        "X-Lyre-Runtime-Features": RUNTIME_FEATURES,
      },
      body: JSON.stringify(heartbeat),
      signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(15000)]),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("CLOUD_RUNTIME_REPORT_UNAVAILABLE");
    }
    const bytes = await boundedBody(response, 65536);
    const reply = CloudRuntimeHeartbeatResponseSchema.parse(JSON.parse(bytes));
    const controlFeatures = controlFeatureSet(
      response.headers.get("x-amble-control-features") ??
        response.headers.get("x-lyre-control-features"),
    );
    controlAcceptsOutcome = controlFeatures.has("command-outcome");
    controlAcceptsCheckpointImport = controlFeatures.has("checkpoint-import");
    controlAcceptsScheduledWake = controlFeatures.has("scheduled-wake");
    if (lifetime.signal.aborted) return;
    lastSuccessfulReport = now();
    // A successful response acknowledges the submitted results. Keep unfinished
    // claims and pending command IDs; their effects must never be retried blindly.
    const acknowledged = new Set(results.map((item) => item.id));
    for (const item of state.commands) {
      if (acknowledged.has(item.id) && !reply.commands.some((command) => command.id === item.id)) {
        item.acknowledged = true;
        // Keep the quiesce outcome for exact same-ID redelivery. Invitations are
        // short-lived authority and are discarded after delivery is acknowledged.
        if (item.kind === "connection") delete item.result;
      }
    }
    await save(config.stateFile, state);
    let denied: Error | undefined;
    for (const command of reply.commands) {
      if (lifetime.signal.aborted) return;
      try {
        await execute(command);
      } catch (error) {
        // A principal collision must not block unrelated commands in the same reply.
        if ((error as Error).message !== "CLOUD_RUNTIME_COMMAND_PRINCIPAL_MISMATCH") throw error;
        denied ??= error as Error;
      }
    }
    if (denied) throw denied;
  }
  function tick(): Promise<void> {
    if (lifetime.signal.aborted) return Promise.resolve();
    if (pending) return pending;
    pending = exchange().finally(() => {
      pending = null;
    });
    return pending;
  }
  return {
    tick,
    start() {
      if (timer || lifetime.signal.aborted) return;
      timer = setInterval(() => {
        void tick().catch(() => undefined);
      }, deps.intervalMs ?? 5000);
      timer.unref?.();
      void tick().catch(() => undefined);
    },
    status: () => ({
      connected: lastSuccessfulReport !== null && now() - lastSuccessfulReport < 30000,
      lastSuccessfulReport,
    }),
    async close() {
      lifetime.abort();
      if (timer) clearInterval(timer);
      timer = null;
      await pending?.catch(() => undefined);
    },
  };
}

async function boundedBody(response: Response, maximum: number): Promise<string> {
  if (!response.body || Number(response.headers.get("content-length")) > maximum) {
    await response.body?.cancel();
    throw new Error("CLOUD_RUNTIME_RESPONSE_INVALID");
  }
  const reader = response.body.getReader();
  let size = 0;
  const parts: Uint8Array[] = [];
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > maximum) throw new Error("CLOUD_RUNTIME_RESPONSE_INVALID");
      parts.push(next.value);
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts));
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export type CloudRuntimeReporter = Awaited<ReturnType<typeof createCloudRuntimeReporter>>;
export type CloudRuntimeConnectionOffer = HostDirectoryOffer;
