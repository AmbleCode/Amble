import type { OpencodeClient } from "@opencode-ai/sdk/v2/client";
import type { Logger } from "pino";
import {
  OpenCodeNativeOAuthSetup,
  openCodeAccountServices,
  OPENCODE_ACCOUNT_AUTH_UNVERIFIED,
  type NativeAccountSetup,
  type NativeAccountSetupInput,
} from "../../../../features/providers/provider-setup/index.js";
import type { ProviderRuntimeSettings } from "../../provider-launch-config.js";
import {
  openCodeCliIdentity,
  redactedOpenCodeAccountLogger,
  selectedOpenCodeAccountEnv,
} from "./accounts.js";

export function stringEnvironment(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}

/** A managed native account runs with only the environment its own account selects. */
export function managedOpenCodeRuntimeSettings(
  runtimeSettings?: ProviderRuntimeSettings,
): ProviderRuntimeSettings | undefined {
  if (!runtimeSettings?.env?.LYRE_OPENCODE_ACCOUNT_HOME) return runtimeSettings;
  return {
    ...runtimeSettings,
    env: stringEnvironment(selectedOpenCodeAccountEnv({ ...process.env, ...runtimeSettings.env })),
  };
}

export function accountAllowsOpenCodeRole(
  agent: { model?: { providerID: string } },
  service?: string,
): boolean {
  return !service || !agent.model || agent.model.providerID === service;
}

export function openCodeClientLogger(
  logger: Logger,
  runtimeSettings?: ProviderRuntimeSettings,
): Logger {
  return runtimeSettings?.env?.LYRE_OPENCODE_ACCOUNT_HOME
    ? redactedOpenCodeAccountLogger(logger)
    : logger;
}

export interface OpenCodeNativeAccountSetupDeps {
  runtimeSettings?: ProviderRuntimeSettings;
  homeDir(): string;
  acquireDedicated(input: {
    env: Record<string, string>;
  }): Promise<{ server: { url: string }; release: () => Promise<void> }>;
  createClient(options: { baseUrl: string; directory: string }): OpencodeClient;
}

/** Sign-in for a native OpenCode account; undefined when the service cannot be signed in here. */
export function createOpenCodeNativeAccountSetup(
  input: NativeAccountSetupInput,
  deps: OpenCodeNativeAccountSetupDeps,
): NativeAccountSetup | undefined {
  if (!input.service) {
    const discovery = async () => ({
      auth: "unknown" as const,
      accountServices: [...openCodeAccountServices],
      diagnosticCode: OPENCODE_ACCOUNT_AUTH_UNVERIFIED,
    });
    return { check: discovery, login: discovery, cancel: async () => undefined };
  }
  if (!openCodeAccountServices.some((service) => service.id === input.service) || !input.openUrl)
    return undefined;
  if (!openCodeCliIdentity({ ...process.env, ...deps.runtimeSettings?.env }, input.service))
    return undefined;
  const cwd = input.cwd ?? deps.homeDir();
  return new OpenCodeNativeOAuthSetup({
    service: input.service,
    cwd,
    openUrl: input.openUrl,
    connect: async (signal) => {
      signal.throwIfAborted();
      const acquisition = await deps.acquireDedicated({
        env: stringEnvironment(
          selectedOpenCodeAccountEnv({ ...process.env, ...deps.runtimeSettings?.env }),
        ),
      });
      if (signal.aborted) {
        await acquisition.release();
        signal.throwIfAborted();
      }
      return {
        client: deps.createClient({ baseUrl: acquisition.server.url, directory: cwd }),
        release: acquisition.release,
      };
    },
  });
}
