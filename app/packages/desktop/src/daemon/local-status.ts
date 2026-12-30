import http from "node:http";
import { networkInterfaces } from "node:os";
import {
  readDaemonInstance,
  isSameDaemonInstance,
  readLegacyLocalCredentialForTarget,
  type DaemonInstance,
} from "@getpaseo/server/daemon-files";

const STATUS_TIMEOUT_MS = 5_000;
const STATUS_MAX_BYTES = 65_536;

class StatusHttpError extends Error {
  constructor(readonly statusCode: number | undefined) {
    super(`DAEMON_UNREACHABLE: Desktop host status failed (HTTP ${statusCode}).`);
  }
}

function statusRequestOptions(listen: string): http.RequestOptions {
  const socketPath = /^(pipe|unix):\/\//.test(listen) ? listen.slice(7) : listen;
  if (socketPath.startsWith("\\\\.\\pipe\\") || socketPath.startsWith("/")) {
    return { socketPath, path: "/api/status" };
  }
  let url: URL;
  try {
    url = new URL(`http://${listen}`);
  } catch (cause) {
    throw new Error("DAEMON_UNREACHABLE: Desktop host did not publish a local endpoint.", {
      cause,
    });
  }
  // The lock belongs to this computer. Never send its local credential to a
  // hostname or remote address, even if a malformed lock publishes one.
  const host = url.hostname.toLowerCase();
  const address = host.replace(/^\[|\]$/g, "");
  const localAddress = Object.values(networkInterfaces())
    .flat()
    .some((entry) => entry?.address.toLowerCase() === address);
  if (
    !(localAddress || ["localhost", "127.0.0.1", "[::1]", "0.0.0.0", "[::]"].includes(host)) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("DAEMON_UNREACHABLE: Desktop host did not publish a local endpoint.");
  }
  let hostname = address;
  if (host === "0.0.0.0") hostname = "127.0.0.1";
  if (host === "[::]") hostname = "::1";
  return {
    hostname,
    port: url.port || 80,
    path: "/api/status",
  };
}

async function requestStatus(
  home: string,
  instance: DaemonInstance,
): Promise<Record<string, unknown>> {
  // The owner socket takes no credential. A host without one is reached at its own address.
  const options = statusRequestOptions(instance.ownerEndpoint ?? instance.listen!);
  try {
    return await requestStatusInfo(options);
  } catch (error) {
    // COMPAT(ownerIpc): added in v0.21.4, remove after 2027-06-15.
    // Answer only a real password challenge, and only for a host that predates the owner socket.
    if (!(error instanceof StatusHttpError) || error.statusCode !== 401) throw error;
    const credential = readLegacyLocalCredentialForTarget(home, instance.listen!);
    if (!credential) throw error;
    return requestStatusInfo(options, credential);
  }
}

function requestStatusInfo(
  options: http.RequestOptions,
  credential?: string,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const fail = (cause: Error) =>
      reject(
        cause.message.startsWith("DAEMON_")
          ? cause
          : new Error("DAEMON_UNREACHABLE: Desktop host status could not be read.", { cause }),
      );
    const request = http.get(
      {
        ...options,
        headers: credential ? { Authorization: `Bearer ${credential}` } : {},
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > STATUS_MAX_BYTES) {
            request.destroy(
              new Error("DAEMON_UNREACHABLE: Desktop host status exceeded its size limit."),
            );
          } else chunks.push(chunk);
        });
        response.on("error", fail);
        response.on("end", () => {
          if (size > STATUS_MAX_BYTES) return;
          if (response.statusCode !== 200) {
            reject(new StatusHttpError(response.statusCode));
            return;
          }
          try {
            const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            if (
              !value ||
              typeof value !== "object" ||
              Array.isArray(value) ||
              !("serverId" in value) ||
              typeof value.serverId !== "string" ||
              !value.serverId.trim() ||
              !("version" in value) ||
              typeof value.version !== "string" ||
              !value.version.trim()
            ) {
              throw new Error("DAEMON_UNREACHABLE: Desktop host returned invalid status.");
            }
            resolve(value as Record<string, unknown>);
          } catch (cause) {
            reject(
              new Error("DAEMON_UNREACHABLE: Desktop host returned invalid status.", { cause }),
            );
          }
        });
      },
    );
    // Bound the whole request, including a peer that keeps sending partial data.
    const timer = setTimeout(
      () =>
        request.destroy(new Error("DAEMON_REQUEST_TIMEOUT: Desktop host status did not respond.")),
      STATUS_TIMEOUT_MS,
    );
    request.on("error", fail);
    request.on("close", () => clearTimeout(timer));
  });
}

/** Observe the live local owner without importing a second CLI application. */
export async function readLocalDaemonStatus(home: string): Promise<Record<string, unknown>> {
  const instance = await readDaemonInstance(home);
  if (!instance) return { localDaemon: "stopped" };
  if (!instance.listen) return { ...instance, localDaemon: "not_ready" };
  const info = await requestStatus(home, instance);
  const current = await readDaemonInstance(home);
  if (
    !current ||
    !isSameDaemonInstance(instance, current) ||
    current.listen !== instance.listen ||
    current.serverId !== instance.serverId ||
    (instance.serverId && info.serverId !== instance.serverId)
  ) {
    throw new Error("DAEMON_REPLACED: Desktop host changed during status observation.");
  }
  return {
    ...instance,
    serverId: info.serverId,
    // Agent count is omitted by older daemons; absence means nothing is running here.
    ...(typeof info.runningAgentCount === "number" &&
    Number.isFinite(info.runningAgentCount) &&
    info.runningAgentCount >= 0
      ? { runningAgentCount: Math.floor(info.runningAgentCount) }
      : {}),
    daemonVersion: info.version,
    localDaemon: "running",
  };
}
