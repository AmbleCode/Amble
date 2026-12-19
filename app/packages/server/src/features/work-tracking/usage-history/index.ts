// Adapted from matchy233/paseo-token-tally (MIT, Copyright (c) 2026 Matchy).
// See THIRD_PARTY_NOTICES.md. Core Amble usage history reads local agent transcripts on this host.
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import type { UsageHistoryInput, UsageHistorySummary } from "@getpaseo/protocol/usage-history";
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

/** Reads local coding-agent usage history for one host home without leaving the daemon. */
export function readUsageHistorySummary(
  home: string,
  input: UsageHistoryInput,
): Promise<UsageHistorySummary> {
  return serviceFor(home).readSummary(input);
}
