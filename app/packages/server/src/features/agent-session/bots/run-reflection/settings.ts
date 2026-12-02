import {
  SongRunReflectionRequestSchema,
  SongRunReflectionThresholdsSchema,
  type SongRunReflectionResult,
  type SongRunReflectionThresholds,
} from "@getpaseo/protocol/song-run-reflection";
import { DEFAULT_RUN_REFLECTION_CONFIG, type RunReflectionConfig } from "./contracts.js";
import { resolveConfig } from "./decision.js";

/** The persisted record (`daemon.chordsRunReflection`). Every field is optional; absence is off/defaults. */
export type ReflectionSettingsRecord = Partial<
  Pick<
    RunReflectionConfig,
    | "enabled"
    | "minToolCalls"
    | "minDistinctTools"
    | "minDurationMs"
    | "maxPerBotPerDay"
    | "maxPerDayTotal"
    | "minGapBetweenBotMs"
  >
>;

export interface ReflectionSettingsStore {
  read(): ReflectionSettingsRecord | undefined;
  write(next: ReflectionSettingsRecord): void;
}

const THRESHOLD_KEYS = [
  "minToolCalls",
  "minDistinctTools",
  "minDurationMs",
  "maxPerBotPerDay",
  "maxPerDayTotal",
  "minGapBetweenBotMs",
] as const satisfies readonly (keyof SongRunReflectionThresholds)[];

export type BotsRunReflectionErrorCode =
  | "SONG_RUN_REFLECTION_DENIED"
  | "SONG_RUN_REFLECTION_INVALID"
  | "SONG_RUN_REFLECTION_UNAVAILABLE";

export class BotsRunReflectionError extends Error {
  constructor(readonly code: BotsRunReflectionErrorCode) {
    super(code);
    this.name = "SongRunReflectionError";
  }
}

function thresholdsOf(config: RunReflectionConfig): SongRunReflectionThresholds {
  const out = {} as SongRunReflectionThresholds;
  for (const key of THRESHOLD_KEYS) out[key] = config[key];
  return out;
}

/** What the host is using now: saved choices clamped by `resolveConfig`, merged over defaults. */
export function describeReflectionSettings(
  record: ReflectionSettingsRecord | undefined,
): SongRunReflectionResult {
  const resolved = resolveConfig(record ?? {});
  return {
    enabled: resolved.enabled,
    thresholds: thresholdsOf(resolved),
    defaults: thresholdsOf(DEFAULT_RUN_REFLECTION_CONFIG),
  };
}

/**
 * Owner-session entry for the reflection setting. Owner authority is checked before the request
 * is parsed and again before the write. It never starts a reflection and has no approve, publish
 * or install operation: it only reads and writes the persisted setting.
 */
export function createBotsRunReflectionRpc(store: ReflectionSettingsStore) {
  return {
    async execute(
      access: { ownerAllowed(): boolean },
      raw: unknown,
    ): Promise<SongRunReflectionResult> {
      if (!access.ownerAllowed()) throw new BotsRunReflectionError("SONG_RUN_REFLECTION_DENIED");
      const parsed = SongRunReflectionRequestSchema.safeParse(raw);
      if (!parsed.success) throw new BotsRunReflectionError("SONG_RUN_REFLECTION_INVALID");
      const request = parsed.data;
      try {
        if (request.action === "get") return describeReflectionSettings(store.read());
        const current = store.read() ?? {};
        const next: ReflectionSettingsRecord = {};
        if (request.enabled !== undefined) next.enabled = request.enabled;
        else if (current.enabled !== undefined) next.enabled = current.enabled;
        const kept = request.resetThresholds ? {} : current;
        for (const key of THRESHOLD_KEYS) {
          const value = request.thresholds?.[key] ?? kept[key];
          if (value !== undefined) next[key] = value;
        }
        // A saved value that the schema no longer allows is dropped instead of re-persisted.
        for (const key of THRESHOLD_KEYS) {
          const check = SongRunReflectionThresholdsSchema.shape[key].safeParse(next[key]);
          if (next[key] !== undefined && !check.success) delete next[key];
        }
        if (!access.ownerAllowed()) throw new BotsRunReflectionError("SONG_RUN_REFLECTION_DENIED");
        store.write(next);
        return describeReflectionSettings(store.read());
      } catch (error) {
        if (error instanceof BotsRunReflectionError) throw error;
        throw new BotsRunReflectionError("SONG_RUN_REFLECTION_UNAVAILABLE");
      }
    },
  };
}
