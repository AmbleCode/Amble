import { cpus, freemem, totalmem } from "node:os";
import type {
  LocalModelHardware,
  LocalModelMemoryBudget,
} from "@getpaseo/protocol/local-model-recommendation";

/**
 * PRD §11 conservative budget: the lesser of 25% of total RAM and 60% of currently free
 * RAM. The smaller share keeps a model from starving the rest of the host.
 */
export const TOTAL_MEMORY_SHARE = 0.25;
export const FREE_MEMORY_SHARE = 0.6;

/** Injectable syscall surface so tests never depend on the machine running them. */
export interface LocalModelHardwareEnvironment {
  platform?: string;
  arch?: string;
  cpus?: () => Array<{ model?: string }>;
  totalmem?: () => number;
  freemem?: () => number;
}

function safeFloor(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export function readLocalModelHardware(
  environment: LocalModelHardwareEnvironment = {},
): LocalModelHardware {
  const platform = environment.platform ?? process.platform;
  const arch = environment.arch ?? process.arch;
  const cores = (environment.cpus ?? cpus)();
  const totalMemoryBytes = safeFloor((environment.totalmem ?? totalmem)());
  const freeMemoryBytes = Math.min(totalMemoryBytes, safeFloor((environment.freemem ?? freemem)()));
  // Apple Silicon shares one memory pool between CPU and GPU. Everything else stays
  // unknown until a GPU/accelerator probe exists; this is never a performance claim.
  const unifiedMemory = platform === "darwin" && arch === "arm64";
  const cpuModel = cores[0]?.model?.trim();
  return {
    platform,
    arch,
    cpuCount: Math.max(1, cores.length),
    ...(cpuModel ? { cpuModel } : {}),
    totalMemoryBytes,
    freeMemoryBytes,
    accelerator: unifiedMemory ? "apple-silicon" : "unknown",
    unifiedMemory,
  };
}

export function computeLocalModelMemoryBudget(
  hardware: LocalModelHardware,
): LocalModelMemoryBudget {
  const totalBudget = hardware.totalMemoryBytes * TOTAL_MEMORY_SHARE;
  const freeBudget = hardware.freeMemoryBytes * FREE_MEMORY_SHARE;
  const limitedBy = totalBudget <= freeBudget ? "total" : "free";
  return {
    totalMemoryBytes: hardware.totalMemoryBytes,
    freeMemoryBytes: hardware.freeMemoryBytes,
    budgetBytes: safeFloor(Math.min(totalBudget, freeBudget)),
    limitedBy,
    totalShare: TOTAL_MEMORY_SHARE,
    freeShare: FREE_MEMORY_SHARE,
  };
}
