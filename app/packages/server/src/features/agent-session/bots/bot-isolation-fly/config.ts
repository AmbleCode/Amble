import type { BotComputeRuntimePort } from "../bot-isolation/index.js";
import { createFlyApiClient } from "./http-client.js";
import { createFlyChordsRuntime } from "./runtime.js";
import type {
  FlyApiClient,
  FlyBotAllowancePort,
  FlyBotProfileName,
  FlyBotsConfig,
} from "./types.js";

export const FLY_BOTS_ENV = {
  token: "FLY_API_TOKEN",
  organization: "AMBLE_FLY_BOTS_ORG",
  region: "AMBLE_FLY_BOTS_REGION",
  image: "AMBLE_FLY_BOTS_IMAGE",
  tokenSecret: "AMBLE_FLY_BOTS_TOKEN_SECRET",
  maxMachines: "AMBLE_FLY_BOTS_MAX_MACHINES",
} as const;

const DEFAULT_REGION = "iad";
const DEFAULT_MAX_MACHINES = 3;
const SLUG = /^[a-z0-9][a-z0-9-]{1,38}$/u;
const REGION = /^[a-z]{3}$/u;
const PINNED_IMAGE = /^registry\.fly\.io\/[a-z0-9-]+@sha256:[0-9a-f]{64}$/u;

export type FlyBotsConfigResult =
  | { ok: true; config: FlyBotsConfig; accessToken: string }
  | { ok: false; reason: "NO_RUNTIME"; detail: string };

/** Reads configuration from an injected environment. Detail names variables, never values. */
export function readFlyBotsConfig(
  env: Readonly<Record<string, string | undefined>>,
): FlyBotsConfigResult {
  const missing: string[] = [];
  const need = (name: string): string => {
    const value = env[name]?.trim();
    if (!value) missing.push(name);
    return value ?? "";
  };
  const accessToken = need(FLY_BOTS_ENV.token);
  const organizationSlug = need(FLY_BOTS_ENV.organization);
  const image = need(FLY_BOTS_ENV.image);
  const tokenSecret = need(FLY_BOTS_ENV.tokenSecret);
  if (missing.length > 0) {
    return { ok: false, reason: "NO_RUNTIME", detail: `Not configured: ${missing.join(", ")}` };
  }
  const region = env[FLY_BOTS_ENV.region]?.trim() || DEFAULT_REGION;
  if (!SLUG.test(organizationSlug)) return invalid(FLY_BOTS_ENV.organization);
  if (!REGION.test(region)) return invalid(FLY_BOTS_ENV.region);
  if (!PINNED_IMAGE.test(image)) return invalid(FLY_BOTS_ENV.image);
  if (tokenSecret.length < 32) return invalid(FLY_BOTS_ENV.tokenSecret);
  const rawMax = env[FLY_BOTS_ENV.maxMachines]?.trim();
  const maxMachines = rawMax ? Number(rawMax) : DEFAULT_MAX_MACHINES;
  if (!Number.isSafeInteger(maxMachines) || maxMachines < 1 || maxMachines > 50) {
    return invalid(FLY_BOTS_ENV.maxMachines);
  }
  return {
    ok: true,
    accessToken,
    config: { organizationSlug, region, image, tokenSecret, maxMachines },
  };
}

function invalid(name: string): FlyBotsConfigResult {
  return { ok: false, reason: "NO_RUNTIME", detail: `Invalid value for ${name}` };
}

export interface FlyChordsRuntimeFromEnvDeps {
  env: Readonly<Record<string, string | undefined>>;
  allowance?: FlyBotAllowancePort;
  selectProfile?(botId: string): FlyBotProfileName;
  /** Test seam; default builds the real HTTP client. */
  api?: FlyApiClient;
  fetcher?: typeof fetch;
}

export type FlyChordsRuntimeResult =
  | { ok: true; runtime: BotComputeRuntimePort }
  | { ok: false; reason: "NO_RUNTIME"; detail: string };

/** Composition entry for bootstrap. Never throws and never reads ambient `process.env`. */
export function createFlyChordsRuntimeFromEnv(
  deps: FlyChordsRuntimeFromEnvDeps,
): FlyChordsRuntimeResult {
  const read = readFlyBotsConfig(deps.env);
  if (!read.ok) return read;
  const api =
    deps.api ??
    createFlyApiClient({ getAccessToken: () => read.accessToken, fetcher: deps.fetcher });
  return {
    ok: true,
    runtime: createFlyChordsRuntime({
      api,
      config: read.config,
      allowance: deps.allowance,
      selectProfile: deps.selectProfile,
    }),
  };
}
