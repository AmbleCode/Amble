// Adapted from matchy233/paseo-token-tally (MIT, Copyright (c) 2026 Matchy).
// See THIRD_PARTY_NOTICES.md. Core Amble usage history reads local agent transcripts on this host.
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import type { UsageHistoryInput, UsageHistorySummary } from "@getpaseo/protocol/usage-history";
import {
  savedAgentDirectory,
  type AgentDirectoryClient,
  type SavedAgent,
} from "./server/agentDirectory.js";
import type { ProviderConfigClient } from "./server/claudeHomes.js";
import { fetchJson } from "./server/usage/rates.js";
import { createUsageService, type UsageService } from "./server/usage/service.js";

const services = new Map<string, UsageService>();

function serviceFor(home: string): UsageService {
  const dataDir = NodePath.join(home, "usage-history");
  let service = services.get(dataDir);
  if (!service) {
    service = createUsageService({
      home: NodeOS.homedir(),
      environment: process.env,
      dataDir,
      fetchJson,
      now: Date.now,
    });
    services.set(dataDir, service);
  }
  return service;
}

interface HeldDirectory {
  list: () => Promise<SavedAgent[]>;
  client: AgentDirectoryClient & ProviderConfigClient;
}

// One directory object per home: the service holds lookups and shares scans by its identity.
const directories = new Map<string, HeldDirectory>();

function directoryFor(home: string, list: () => Promise<SavedAgent[]>) {
  let held = directories.get(home);
  if (!held) {
    const entry: HeldDirectory = { list, client: savedAgentDirectory(() => entry.list()) };
    held = entry;
    directories.set(home, held);
  }
  held.list = list;
  return held.client;
}

/** Reads local coding-agent usage history for one host home without leaving the daemon. */
export function readUsageHistorySummary(
  home: string,
  input: UsageHistoryInput,
  listAgents?: () => Promise<SavedAgent[]>,
): Promise<UsageHistorySummary> {
  return serviceFor(home).readSummary(
    input,
    listAgents ? directoryFor(home, listAgents) : undefined,
  );
}
