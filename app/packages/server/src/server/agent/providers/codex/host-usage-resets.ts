import type { Logger } from "pino";
import { ProviderOverrideSchema } from "@getpaseo/protocol/provider-config";
import type { UsageResetProvider } from "../../../usage-resets/index.js";
import type { ProviderRuntimeSettings } from "../../provider-launch-config.js";
import { createCodexUsageResets } from "./usage-resets.js";

/** The saved Codex command and environment, over the settings the host started with. */
export function codexResetRuntimeSettings(
  started: ProviderRuntimeSettings | undefined,
  saved: unknown,
): ProviderRuntimeSettings {
  const provider = ProviderOverrideSchema.safeParse(saved).data;
  return {
    ...started,
    ...(provider?.command ? { command: { mode: "replace" as const, argv: provider.command } } : {}),
    env: { ...started?.env, ...provider?.env },
  };
}

/** The Codex usage reset source startup hands to the plugin service. */
export function createHostCodexUsageResets(options: {
  logger: Logger;
  started: ProviderRuntimeSettings | undefined;
  saved: () => unknown;
}): UsageResetProvider {
  return createCodexUsageResets({
    logger: options.logger,
    runtimeSettings: () => codexResetRuntimeSettings(options.started, options.saved()),
  });
}
