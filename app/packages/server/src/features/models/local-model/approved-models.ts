import type { ApprovedLocalModel } from "@getpaseo/protocol/local-model-recommendation";

/**
 * Approved local artifacts for hardware-aware fit. PRD §11 prefers the IBM Granite 4.2
 * family: 3B for constrained hosts, 8B for mainstream machines, 30B only with substantial
 * headroom, stepping Q2/Q3/Q4 within a tier. The provider interface stays model-neutral so
 * a future benchmark winner can replace this table without touching projects or clients.
 *
 * `artifactBytes` is the download size; `estimatedWorkingSetBytes` adds KV cache and
 * runtime overhead and is always the larger number. Both are provisional: PRD §11 requires
 * a representative coding and latency benchmark before a recommendation is production-grade,
 * so every result reports `provisional: true` until that benchmark lands.
 */
export const APPROVED_LOCAL_MODEL_CATALOG_VERSION = "granite-4.2-2026-09";

const GIB = 1024 ** 3;
const gib = (value: number): number => Math.round(value * GIB);

const GRANITE_REFERENCE_URL = "https://ollama.com/library/granite4.2/tags";
const GRANITE_CONTEXT_LENGTH = 131072;

interface GraniteTier {
  tier: string;
  artifactGib: number;
  workingSetGib: number;
}

const GRANITE_TIERS: readonly GraniteTier[] = [
  { tier: "3B", artifactGib: 2.2, workingSetGib: 3.0 },
  { tier: "8B", artifactGib: 5.0, workingSetGib: 6.5 },
  { tier: "30B", artifactGib: 17.0, workingSetGib: 21.0 },
];

const GRANITE_QUANTIZATIONS = [
  { quantization: "Q2", rank: 2, sizeFactor: 0.68 },
  { quantization: "Q3", rank: 3, sizeFactor: 0.82 },
  { quantization: "Q4", rank: 4, sizeFactor: 1 },
] as const;

function tierRank(tier: string): number {
  return Number.parseInt(tier, 10);
}

function graniteModel(
  tier: GraniteTier,
  quantization: string,
  rank: number,
  sizeFactor: number,
): ApprovedLocalModel {
  return {
    id: `granite-4.2-${tier.tier.toLowerCase()}-${quantization.toLowerCase()}`,
    family: "IBM Granite 4.2",
    tier: tier.tier,
    quantization,
    qualityRank: tierRank(tier.tier) * 10 + rank,
    artifactBytes: gib(tier.artifactGib * sizeFactor),
    estimatedWorkingSetBytes: gib(tier.workingSetGib * sizeFactor),
    contextLength: GRANITE_CONTEXT_LENGTH,
    capabilities: { text: true, tools: true, reasoning: true },
    referenceUrl: GRANITE_REFERENCE_URL,
  };
}

export const APPROVED_LOCAL_MODELS: readonly ApprovedLocalModel[] = GRANITE_TIERS.flatMap((tier) =>
  GRANITE_QUANTIZATIONS.map((quantization) =>
    graniteModel(tier, quantization.quantization, quantization.rank, quantization.sizeFactor),
  ),
);
