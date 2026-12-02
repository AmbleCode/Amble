// Modified by Amble Contributors. See app/MODIFICATIONS.md.
/** Auxiliary paired-relay RTT probe. The installed phone owns the five-stage budget. */
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  buildRelayWebSocketUrl,
  DEFAULT_RELAY_ENDPOINT,
  shouldUseTlsForDefaultHostedRelay,
} from "@getpaseo/protocol/daemon-endpoints";

export interface RelayLatencyTarget {
  serverId: string;
  publicKeyB64: string;
  daemonPassword: string;
  endpoint: string;
}

/** Secrets are accepted only from the local environment and never included in errors. */
export function relayLatencyTarget(env: NodeJS.ProcessEnv): RelayLatencyTarget {
  const serverId = env.LYRE_LATENCY_SERVER_ID?.trim();
  const publicKeyB64 = env.LYRE_LATENCY_PUBLIC_KEY_B64?.trim();
  const daemonPassword = env.LYRE_LATENCY_DAEMON_PASSWORD;
  const endpoint = env.LYRE_LATENCY_RELAY_ENDPOINT?.trim() || DEFAULT_RELAY_ENDPOINT;
  if (!serverId || !publicKeyB64 || !daemonPassword) throw new Error("LATENCY_INPUT_MISSING");
  if (
    !/^[A-Za-z0-9+/]{43}=$/.test(publicKeyB64) ||
    Buffer.from(publicKeyB64, "base64").length !== 32
  )
    throw new Error("LATENCY_INPUT_INVALID");
  try {
    buildRelayWebSocketUrl({
      endpoint,
      useTls: shouldUseTlsForDefaultHostedRelay(endpoint),
      serverId,
      role: "client",
    });
  } catch {
    throw new Error("LATENCY_INPUT_INVALID");
  }
  return { serverId, publicKeyB64, daemonPassword, endpoint };
}

export async function measureRelayLatency(
  target: RelayLatencyTarget,
  count = 20,
): Promise<{ min: number; p50: number; p95: number; max: number; samples: number }> {
  const client = new DaemonClient({
    url: buildRelayWebSocketUrl({
      endpoint: target.endpoint,
      useTls: shouldUseTlsForDefaultHostedRelay(target.endpoint),
      serverId: target.serverId,
      role: "client",
    }),
    clientId: randomUUID(),
    clientType: "cli",
    password: target.daemonPassword,
    e2ee: { enabled: true, daemonPublicKeyB64: target.publicKeyB64 },
    reconnect: { enabled: false },
    connectTimeoutMs: 15_000,
    logger: { debug() {}, info() {}, warn() {}, error() {} },
  });
  try {
    await client.connect();
    for (let i = 0; i < 3; i++) await client.ping({ timeoutMs: 10_000 });
    const samples: number[] = [];
    for (let i = 0; i < count; i++) samples.push((await client.ping({ timeoutMs: 10_000 })).rttMs);
    samples.sort((a, b) => a - b);
    return {
      min: samples[0],
      p50: samples[Math.floor(count * 0.5)],
      p95: samples[Math.floor(count * 0.95)],
      max: samples[count - 1],
      samples: count,
    };
  } finally {
    await client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const target = relayLatencyTarget(process.env);
    const result = await measureRelayLatency(target);
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch {
    process.stderr.write(
      "Relay latency probe failed (check explicit paired-host inputs and reachability).\n",
    );
    process.exitCode = 1;
  }
}
