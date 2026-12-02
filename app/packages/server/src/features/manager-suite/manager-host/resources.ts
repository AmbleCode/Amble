import type {
  ProviderSnapshotEntry,
  AgentModelDefinition,
} from "../../../server/agent/agent-sdk-types.js";
import type { ManagerResourceSelection } from "@getpaseo/protocol/manager";
import type { ManagerAuthority } from "../manager/index.js";
import type { ManagerRuntimePorts } from "./runtime.js";
import { ManagerError } from "../manager/index.js";

export interface ManagerResourcePorts {
  entries(): readonly ProviderSnapshotEntry[];
  maxConcurrentWorkers(): number | null;
  allowsModel(provider: string, model: string): boolean;
  isRemote(provider: string): boolean;
}

/** Exact admission is independent of the bounded discovery page. */
export function createManagerResourceAdmission(
  ports: ManagerResourcePorts,
): ManagerRuntimePorts["authorizeResource"] {
  return async (selection, _scope, authority) =>
    assertManagerResourceCurrent(ports, selection, authority);
}

/** Synchronous final fence over the same configured resource owner used at admission. */
export function assertManagerResourceCurrent(
  ports: ManagerResourcePorts,
  selection: ManagerResourceSelection,
  authority: ManagerAuthority,
): void {
  authority.assertCurrent();
  const entry = ports.entries().find((item) => item.provider === selection.provider);
  const model = entry?.models?.find((item) => item.id === selection.model);
  if (
    !entry?.enabled ||
    entry.status !== "ready" ||
    entry.notInstalled ||
    ports.isRemote(selection.provider) ||
    !model ||
    model.isSelectable === false ||
    (authority.principalKey !== "owner" &&
      !ports.allowsModel(selection.provider, selection.model)) ||
    (selection.modeId !== undefined &&
      !entry.modes?.some((mode) => mode.id === selection.modeId)) ||
    (selection.thinkingOptionId !== undefined &&
      !model.thinkingOptions?.some((option) => option.id === selection.thinkingOptionId))
  )
    throw new ManagerError("MANAGER_PROVIDER_UNSUPPORTED");
  authority.assertCurrent();
}

function modelSelections(
  entry: ProviderSnapshotEntry,
  model: AgentModelDefinition,
): ManagerResourceSelection[] {
  const thinking = [undefined, ...(model.thinkingOptions ?? []).map((option) => option.id)];
  const modes = [undefined, ...(entry.modes ?? []).map((mode) => mode.id)];
  return thinking.flatMap((thinkingOptionId) =>
    modes.map((modeId) => {
      const selection: ManagerResourceSelection = { provider: entry.provider, model: model.id };
      if (thinkingOptionId) selection.thinkingOptionId = thinkingOptionId;
      if (modeId) selection.modeId = modeId;
      return selection;
    }),
  );
}

/** Catalogue metadata only; discovery never starts a provider. */
export function createManagerResourceDiscovery(
  ports: ManagerResourcePorts,
): ManagerRuntimePorts["resources"] {
  return async (_scope, authority: ManagerAuthority, eligibleProviders) => {
    authority.assertCurrent();
    const resources: Awaited<ReturnType<ManagerRuntimePorts["resources"]>>["resources"] = [];
    let incomplete = false;
    const entries = ports.entries();
    for (const entry of entries) {
      if (eligibleProviders && !eligibleProviders.includes(entry.provider)) continue;
      if (
        !entry.enabled ||
        entry.status !== "ready" ||
        entry.notInstalled ||
        ports.isRemote(entry.provider)
      ) {
        if (entry.enabled && entry.status === "loading") incomplete = true;
        continue;
      }
      for (const model of entry.models ?? []) {
        if (
          model.isSelectable === false ||
          (authority.principalKey !== "owner" && !ports.allowsModel(entry.provider, model.id))
        )
          continue;
        for (const selection of modelSelections(entry, model)) {
          if (resources.length >= 100) {
            incomplete = true;
            continue;
          }
          resources.push(selection);
        }
      }
    }
    authority.assertCurrent();
    return {
      resources,
      incomplete,
      limits: {
        maxConcurrentWorkers: ports.maxConcurrentWorkers(),
        runningSeconds: null,
        reportedCostUsd: null,
      },
    };
  };
}
