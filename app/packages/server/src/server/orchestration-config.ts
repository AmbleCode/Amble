import type { MutableDaemonConfig, OrchestrationModelRef } from "@getpaseo/protocol/messages";

export interface ResolvedOrchestrationSelection {
  enabled: boolean;
  orchestrator: OrchestrationModelRef | null;
  subAgents: OrchestrationModelRef[];
}

/**
 * Typed read of the host-owned multi-model orchestration config.
 *
 * Contract: Settings writes `orchestration` through `patchDaemonConfig`
 * (`packages/protocol/src/messages.ts` `OrchestrationConfigPatchSchema`);
 * the daemon persists it under `agents.orchestration` in config.json
 * (`packages/server/src/server/persisted-config.ts`) and serves it here.
 * Orchestrating agents consume it through the `get_orchestration` MCP tool
 * (`packages/server/src/server/agent/tools/paseo-tools.ts`), copying the
 * returned pairs as `provider: "provider/model"` in `create_agent`. Disabled
 * selections stay saved in daemon config but are not offered to agents.
 */
export function resolveOrchestrationSelection(
  daemonConfig: Pick<MutableDaemonConfig, "orchestration"> | null | undefined,
): ResolvedOrchestrationSelection {
  const orchestration = daemonConfig?.orchestration;
  if (orchestration?.enabled !== true) {
    return { enabled: false, orchestrator: null, subAgents: [] };
  }
  return {
    enabled: true,
    orchestrator: toValidRef(orchestration?.orchestrator),
    subAgents: (orchestration?.subAgents ?? []).flatMap((entry) => {
      const ref = toValidRef(entry);
      return ref ? [ref] : [];
    }),
  };
}

function toValidRef(ref: OrchestrationModelRef | null | undefined): OrchestrationModelRef | null {
  if (!ref || !ref.provider.trim() || !ref.model.trim()) {
    return null;
  }
  return { provider: ref.provider, model: ref.model };
}

/** Keep an absent model-selection preference absent across host startup. */
export function resolveInitialOrchestrationConfig(
  config: { orchestration?: Partial<NonNullable<MutableDaemonConfig["orchestration"]>> },
): MutableDaemonConfig["orchestration"] {
  return {
    enabled: config.orchestration?.enabled ?? false,
    ...(config.orchestration?.autoSelectModels !== undefined
      ? { autoSelectModels: config.orchestration.autoSelectModels }
      : {}),
    ...(config.orchestration?.orchestrator
      ? { orchestrator: config.orchestration.orchestrator }
      : {}),
    subAgents: config.orchestration?.subAgents ?? [],
  };
}
