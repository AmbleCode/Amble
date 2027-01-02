// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { Command } from "commander";
import { DaemonConnectionError } from "@getpaseo/client/internal/daemon-client-core";
import {
  readDaemonInstance,
  readDaemonConfigSummary,
  isSameDaemonInstance,
  DaemonInstanceError,
} from "@getpaseo/server/daemon-control";
import {
  connectToDaemon,
  defaultConnectTimeout,
  buildDaemonConnectionCommandError,
} from "../../utils/client.js";
import { withOutput, toCommandError, type CommandOptions } from "../../output/index.js";
import { addJsonAndDaemonHostOptions } from "../../utils/command-options.js";
import { describeDaemonTarget, type DaemonTarget } from "../../utils/daemon-target.js";
import type { DaemonRelayStatus } from "@getpaseo/protocol/messages";
import { describeRelayStatus } from "./relay-status.js";

// Leave room for the first provider availability pass on a busy host.
// Successful replies still return immediately.
const STATUS_TIMEOUT_MS = 10_000;

export function daemonStatusCommand(): Command {
  return addJsonAndDaemonHostOptions(
    new Command("status").description("Observe the selected daemon and its published endpoint"),
  )
    .allowExcessArguments(false)
    .action(withOutput(runStatusCommand));
}

export async function runStatusCommand(options: CommandOptions, _command: Command) {
  const target = options.daemonTarget;
  const instance = target.kind === "instance" ? await readDaemonInstance(target.home) : null;
  const local =
    target.kind === "instance"
      ? await localStatus(target.home, instance)
      : { host: describeDaemonTarget(target) };
  const timeout = defaultConnectTimeout(target, STATUS_TIMEOUT_MS);
  const observed =
    target.kind === "endpoint" || instance?.listen
      ? await probeDaemonStatus({ target, instance, local, timeout })
      : {
          connectedDaemon: "not_probed",
          statusDetails: instance ? "starting" : "unavailable",
          note: instance
            ? "Daemon is starting; its endpoint is not published yet. Retry daemon status shortly."
            : undefined,
        };
  const data: Record<string, unknown> = { ...local, ...observed };
  return {
    type: "single" as const,
    data,
    schema: {
      idField: () => "daemon",
      columns: [],
      renderHuman: () =>
        Object.entries(data)
          .filter(([, value]) => value !== undefined)
          .map(([key, value]) => {
            if (key === "relay" && value) return describeRelayStatus(value as DaemonRelayStatus);
            return `${key}: ${typeof value === "object" ? JSON.stringify(value) : value}`;
          })
          .join("\n"),
    },
  };
}

async function probeDaemonStatus({
  target,
  instance,
  local,
  timeout,
}: {
  target: DaemonTarget;
  instance: Awaited<ReturnType<typeof readDaemonInstance>>;
  local: Record<string, unknown>;
  timeout: number;
}) {
  let connectedDaemon = "unreachable";
  let note: string | undefined;
  let statusDetails: "available" | "starting_or_busy" | "unavailable" = "unavailable";
  let live: Record<string, unknown> = {};
  let client: Awaited<ReturnType<typeof connectToDaemon>> | undefined;
  try {
    client = await connectToDaemon({
      target,
      instance: instance ?? undefined,
      timeout,
    });
  } catch (error) {
    const failure = buildDaemonConnectionCommandError({ target, error });
    if (target.kind === "endpoint") throw failure;
    connectedDaemon = "unreachable";
    if (failure.code === "AUTH_REQUIRED") connectedDaemon = "auth_required";
    if (failure.code === "AUTH_FAILED") connectedDaemon = "auth_failed";
    note = failure.message;
  }
  if (!client) return { connectedDaemon, statusDetails, note };
  try {
    let requestError: unknown;
    const status = await client.getDaemonStatus({ timeout }).catch((error: unknown) => {
      requestError = error;
      return null;
    });
    // Recheck even when the RPC times out before combining local and live observations.
    const current = target.kind === "instance" ? await readDaemonInstance(target.home) : null;
    if (instance && (!current || !isSameDaemonInstance(instance, current)))
      throw new DaemonInstanceError(
        "DAEMON_REPLACED",
        "Supervisor exited or was replaced during status observation.",
      );
    const info = client.getLastServerInfoMessage();
    live = { serverId: info?.serverId, daemonVersion: info?.version };
    connectedDaemon = client.isConnected ? "reachable" : "unreachable";
    if (!status) {
      const failure = toCommandError(requestError);
      note = `Status details unavailable (${failure.code}): ${failure.message}`;
      if (
        target.kind === "endpoint" ||
        !client.isConnected ||
        !(requestError instanceof DaemonConnectionError) ||
        requestError.code !== "DAEMON_REQUEST_TIMEOUT"
      ) {
        throw {
          ...failure,
          message: note,
          details: { ...local, ...live, connectedDaemon, statusDetails },
        };
      }
      statusDetails = "starting_or_busy";
      note = `Daemon is still starting or busy. ${note} Retry daemon status shortly.`;
    } else {
      statusDetails = "available";
      live = {
        ...live,
        daemonVersion: status.version,
        workerPid: status.pid,
        daemonNode: status.nodePath,
        providers: status.providers,
        relay: status.relay,
        tailscale: status.tailscale,
        extraListeners: status.extraListeners,
        ...(status.terminalsUnavailable ? { terminals: status.terminalsUnavailable } : {}),
        terminalCleanupUnconfirmed: status.terminalCleanupUnconfirmed,
      };
    }
  } finally {
    await client.close();
  }
  return { ...live, connectedDaemon, statusDetails, note };
}

async function localStatus(home: string, instance: Awaited<ReturnType<typeof readDaemonInstance>>) {
  let localDaemon = "stopped";
  if (instance) localDaemon = instance.listen ? "running" : "not_ready";
  const { configuredListen, logPath } = await readDaemonConfigSummary(home);
  return {
    home,
    pid: instance?.pid ?? null,
    startedAt: instance?.startedAt ?? null,
    listen: instance?.listen ?? null,
    ownerEndpoint: instance?.ownerEndpoint,
    serverId: instance?.serverId ?? undefined,
    hostname: instance?.hostname ?? null,
    configuredListen,
    localDaemon,
    desktopManaged: instance?.desktopManaged === true,
    logPath,
  };
}
