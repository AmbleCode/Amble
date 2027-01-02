import type { LocalModelRecommendationResult } from "@getpaseo/protocol/local-model-recommendation";
import type { ProviderOverride } from "@getpaseo/protocol/provider-config";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { parseSavedLocalModel } from "./catalog.js";
import { readGraphicsCards } from "./graphics.js";
import { readLocalModelHardware, type LocalModelHardwareEnvironment } from "./hardware.js";
import {
  configuredRemoteProviders,
  fitGraphicsMemory,
  recommendLocalModels,
  type InstalledLocalModel,
} from "./recommendation.js";

/** Saved local models from the existing OpenCode-derived provider profiles. */
function savedLocalModels(providers: Record<string, unknown>): InstalledLocalModel[] {
  const models: InstalledLocalModel[] = [];
  for (const value of Object.values(providers)) {
    if (!value || typeof value !== "object") continue;
    const profile = value as ProviderOverride;
    if (profile.extends !== "opencode") continue;
    const saved = parseSavedLocalModel(profile.params, profile.env);
    if (!saved) continue;
    models.push({
      modelId: saved.model.modelId,
      location: saved.model.location,
      ...(saved.model.sizeBytes !== undefined ? { sizeBytes: saved.model.sizeBytes } : {}),
    });
  }
  return models;
}

/**
 * Recompute at most this often unless a client forces a refresh. PRD §11 forbids scheduled
 * model-channel checks, downloads, activation or rollback; this only re-reads the host's own
 * memory/CPU and the existing provider configuration.
 */
export const DEFAULT_RECOMMENDATION_TTL_MS = 5 * 60 * 1000;

export interface LocalModelRecommendationDependencies {
  store: Pick<DaemonConfigStore, "get">;
  hardwareEnvironment?: LocalModelHardwareEnvironment;
  readGraphics?: typeof readGraphicsCards;
  now?: () => number;
  ttlMs?: number;
}

/**
 * Short-lived cache in front of the pure heuristic. The client opens, focuses or returns to
 * the model sheet and requests a recommendation; the host serves the cached result inside the
 * TTL and recomputes once it expires or the client asks to refresh.
 */
export class LocalModelRecommendationService {
  private readonly now: () => number;
  private readonly ttlMs: number;
  private cached?: { result: LocalModelRecommendationResult; computedAt: number };

  constructor(private readonly dependencies: LocalModelRecommendationDependencies) {
    this.now = dependencies.now ?? Date.now;
    this.ttlMs = dependencies.ttlMs ?? DEFAULT_RECOMMENDATION_TTL_MS;
  }

  async get(force = false): Promise<LocalModelRecommendationResult> {
    const now = this.now();
    if (!force && this.cached && now - this.cached.computedAt < this.ttlMs) {
      return this.cached.result;
    }
    const result = await this.compute(now);
    this.cached = { result, computedAt: now };
    return result;
  }

  private async compute(now: number): Promise<LocalModelRecommendationResult> {
    const hardware = readLocalModelHardware(this.dependencies.hardwareEnvironment);
    const providers = this.dependencies.store.get().providers ?? {};
    const installedModels = savedLocalModels(providers);
    const result = recommendLocalModels({
      hardware,
      remoteProviders: configuredRemoteProviders(providers),
      installedModels,
      generatedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + this.ttlMs).toISOString(),
    });
    // Apple Silicon's graphics memory is the shared pool the budget already measures.
    if (hardware.unifiedMemory) return result;
    const readGraphics = this.dependencies.readGraphics ?? readGraphicsCards;
    const gpus = await readGraphics({ platform: hardware.platform });
    return {
      ...result,
      graphics: fitGraphicsMemory(
        gpus,
        installedModels.filter((model) => model.location === "computer"),
      ),
    };
  }
}
