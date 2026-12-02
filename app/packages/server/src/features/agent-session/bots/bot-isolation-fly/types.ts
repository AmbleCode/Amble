export interface FlyApiRequest {
  method: "GET" | "POST" | "DELETE";
  /** Path under `https://api.machines.dev`, always starting with `/v1/apps`. */
  path: string;
  body?: unknown;
}

export interface FlyApiResponse {
  status: number;
  body: unknown;
}

/** Injected HTTP boundary. The real one is `createFlyApiClient`; tests use `createFakeFlyApi`. */
export interface FlyApiClient {
  request(input: FlyApiRequest): Promise<FlyApiResponse>;
}

export type FlyBotProfileName = "bot" | "bot-tasks";

export interface FlyBotProfile {
  cpuKind: "shared";
  cpus: number;
  memoryMb: number;
  volumeGb: number;
}

export const FLY_BOT_PROFILES: Readonly<Record<FlyBotProfileName, FlyBotProfile>> = {
  /** Chat-style bots: small and cheap. */
  bot: { cpuKind: "shared", cpus: 1, memoryMb: 1024, volumeGb: 1 },
  /** Bots that also run main tasks (builds, a headless browser). */
  "bot-tasks": { cpuKind: "shared", cpus: 2, memoryMb: 4096, volumeGb: 3 },
};

export interface FlyBotsConfig {
  organizationSlug: string;
  region: string;
  /** Digest-pinned image in the Fly registry. */
  image: string;
  /** HMAC key deriving each bot's access token; never stored or sent anywhere. */
  tokenSecret: string;
  /** Machines that may exist at once (running or stopped). */
  maxMachines: number;
}

/** Per-bot values the Cloud control service issues so the VM's daemon can register. */
export interface FlyBotRegistration {
  computerId: string;
  /** Fixed HTTPS control origin. */
  runtimeUrl: string;
  /** Scoped to this one computer; never an account or provider credential. */
  runtimeToken: string;
}

/** The Cloud control service's registration issuer. Null means none is available. */
export interface FlyBotRegistrationPort {
  issue(botId: string): Promise<FlyBotRegistration | null>;
}

/** Remaining Cloud running-hour / storage / egress allowance, owned by the Cloud budget owner. */
export interface FlyBotAllowancePort {
  hasAllowanceLeft(): Promise<boolean>;
}
