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
 *
 * There is no orchestrator model to choose: the agent in use is the orchestrator. A value an
 * earlier version saved still parses and stays on disk, but is always read as `null`.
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
    orchestrator: null,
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
export function resolveInitialOrchestrationConfig(config: {
  orchestration?: Partial<NonNullable<MutableDaemonConfig["orchestration"]>>;
}): MutableDaemonConfig["orchestration"] {
  // Everything saved is kept, the worker limit included; only a cleared orchestrator is dropped.
  const { orchestrator, ...saved } = config.orchestration ?? {};
  return {
    ...saved,
    enabled: saved.enabled ?? false,
    ...(orchestrator ? { orchestrator } : {}),
    subAgents: saved.subAgents ?? [],
  };
}
