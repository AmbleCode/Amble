import type { Logger } from "pino";

import type { ProviderRuntimeSettings } from "../provider-launch-config.js";
import { createHostCodexUsageResets } from "./codex/host-usage-resets.js";

/**
 * Provider-specific usage reset sources leave the generic daemon bootstrap provider-agnostic.
 * Each adapter reads only its own saved and startup settings.
 */
export function createHostProviderUsageResets(input: {
  logger: Logger;
  started: Partial<Record<string, ProviderRuntimeSettings>> | undefined;
  saved: () => Record<string, unknown> | undefined;
}) {
  return createHostCodexUsageResets({
    logger: input.logger,
    started: input.started?.["codex"],
    saved: () => input.saved()?.["codex"],
  });
}
