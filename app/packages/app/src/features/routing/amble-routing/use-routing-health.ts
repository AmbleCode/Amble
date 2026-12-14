import { useEffect, useState } from "react";
import { createHostAmbleRoutingClient, type AmbleRoutingDaemonClient } from "./host-client";
import { deriveRoutingHealth, type RoutingHealthStatus } from "./routing-health";
import type { AmbleRoutingEntry, AmbleRoutingHealth, AmbleRoutingUsageEntry } from "./types";

const REFRESH_MS = 15_000;
const TICK_MS = 5_000;

interface Reading {
  health: AmbleRoutingHealth | undefined;
  receivedAtMs: number | undefined;
  readFailed: boolean;
  readSucceeded: boolean;
  entries: AmbleRoutingEntry[] | null;
  usage: AmbleRoutingUsageEntry[];
}

const BLANK: Reading = {
  health: undefined,
  receivedAtMs: undefined,
  readFailed: false,
  readSucceeded: false,
  entries: null,
  usage: [],
};

export interface RoutingHealthReading {
  status: RoutingHealthStatus;
  /** The person's name for the entry now serving, when known. */
  entryName: string | null;
  /** The connection, model and the person's key name for the serving entry, when known. */
  providerId: string | null;
  modelId: string | null;
  keyLabel: string | null;
  /** The saved list in priority order; null until it has been read. */
  entries: AmbleRoutingEntry[] | null;
  usage: AmbleRoutingUsageEntry[];
}

/**
 * Polls the host's routing health for a surface that does not own the routing controller (the
 * composer and its picker). It stops with the component or when `enabled` is false.
 */
export function useRoutingHealth(
  daemon: AmbleRoutingDaemonClient | null,
  enabled: boolean,
): RoutingHealthReading {
  const [reading, setReading] = useState<Reading>(BLANK);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled || !daemon) {
      setReading(BLANK);
      return;
    }
    let cancelled = false;
    const client = createHostAmbleRoutingClient(daemon);
    const read = async () => {
      try {
        const usage = await client.getUsage();
        const list = await client.getList().catch(() => null);
        if (cancelled) return;
        setReading((previous) => ({
          health: usage.health,
          receivedAtMs: usage.health ? Date.now() : undefined,
          readFailed: false,
          readSucceeded: true,
          entries: list ? list.entries : previous.entries,
          usage: usage.entries,
        }));
      } catch {
        if (!cancelled) setReading((previous) => ({ ...previous, readFailed: true }));
      }
    };
    void read();
    const refresh = setInterval(() => void read(), REFRESH_MS);
    const tick = setInterval(() => setNowMs(Date.now()), TICK_MS);
    return () => {
      cancelled = true;
      clearInterval(refresh);
      clearInterval(tick);
    };
  }, [daemon, enabled]);

  const status = deriveRoutingHealth({ ...reading, nowMs });
  const entryId =
    status.kind === "running" || status.kind === "failing_over" ? status.entryId : undefined;
  const served = reading.entries?.find((entry) => entry.id === entryId);
  return {
    status,
    entryName: served ? (served.label ?? served.modelId ?? null) : null,
    providerId: served?.providerId ?? null,
    modelId: served?.modelId ?? null,
    keyLabel: served?.label ?? null,
    entries: reading.entries,
    usage: reading.usage,
  };
}
