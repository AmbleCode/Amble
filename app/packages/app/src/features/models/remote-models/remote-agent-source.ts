import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { hostDisplayName } from "@/types/host-connection";
import {
  collectSelectableModels,
  remoteModelRefKey,
  type RemoteModelRef,
  type RemoteModelSource,
  type SelectableRemoteModel,
} from "./selection";

/**
 * Mode 3 of the Orchestrate sheet: a model on another computer drives an agent
 * that works in this computer's project.
 *
 * The execution host names one provider per source computer, and that id is the
 * only thing `createAgent` accepts. The provider snapshot is the host's own
 * truth about those providers, so the panel reads the id from there instead of
 * recomputing the host's naming convention: a saved route appears as a
 * `remote-` entry whose models are the selection it serves, and its status is
 * the host's own availability answer. A computer with no live route publishes no
 * models, which is how an offline or revoked source stays visible but unusable.
 */

export const REMOTE_PROVIDER_ID_PREFIX = "remote-";

export type RemoteAgentSourceStatus =
  /** The source computer shares models with this one and its catalog is loading. */
  | "loading"
  /** A route is live: the models below can start an agent here. */
  | "ready"
  /** The computer is not connected right now. */
  | "offline"
  /** The computer's host is too old to share models. */
  | "unsupported"
  /** The computer answered, but its model access is unavailable. */
  | "denied";

export interface RemoteAgentModelOption {
  ref: RemoteModelRef;
  label: string;
  providerLabel: string;
  /** Already saved in this computer's remote-model selections. */
  saved: boolean;
  /**
   * The execution-host provider that can run this model now, or null when the
   * model is not saved yet and has to be added before an agent can use it.
   */
  providerId: string | null;
}

export interface RemoteAgentComputer {
  serverId: string;
  label: string;
  status: RemoteAgentSourceStatus;
  /** True when a model on this computer can start an agent right now. */
  selectable: boolean;
  models: RemoteAgentModelOption[];
  /** i18n key suffix under `remoteAgent.state`. */
  stateKey: string;
}

export type RemoteAgentBlocker =
  /** This computer's host cannot run remote models at all. */
  | "host-unsupported"
  /** This computer is not connected. */
  | "host-disconnected"
  /** No other computer is connected. */
  | "no-computer"
  /** Computers are connected but none is currently sharing models. */
  | "no-sharing"
  /** A computer is sharing models but none has been chosen yet. */
  | "no-computer-chosen"
  /** A computer is chosen but no model is selected for it. */
  | "no-model"
  /** Nothing has been written in the task field. */
  | "no-task"
  /** A chosen model is not saved on this computer yet. */
  | "model-not-saved";

export interface RemoteAgentResolution {
  computers: RemoteAgentComputer[];
  selectedComputer: RemoteAgentComputer | null;
  selectedModel: RemoteAgentModelOption | null;
  /** The first unmet requirement, in the order the person meets them. */
  blocker: RemoteAgentBlocker | null;
  /** The provider `createAgent` needs, or null while the run is not startable. */
  providerId: string | null;
}

export interface RemoteAgentHost {
  serverId: string;
  label?: string | null;
  hostname?: string | null;
}

export interface ResolveRemoteAgentInput {
  /** The host of the current chat: the computer the agent will run on. */
  primaryServerId: string;
  hosts: readonly RemoteAgentHost[];
  connectionStatus: ReadonlyMap<string, string>;
  /** Per-computer `remoteModels` feature support. */
  sourceSupport: ReadonlyMap<string, boolean>;
  sources: readonly RemoteModelSource[];
  savedSelections: readonly RemoteModelRef[];
  /** The execution host's providers snapshot. */
  hostEntries: readonly ProviderSnapshotEntry[] | undefined;
  snapshotLoading: boolean;
  executionSupported: boolean;
  executionConnected: boolean;
  selectedComputerId: string | null;
  selectedModelKey: string | null;
  hasTask: boolean;
}

function isRemoteProviderEntry(entry: ProviderSnapshotEntry): boolean {
  return entry.provider.startsWith(REMOTE_PROVIDER_ID_PREFIX);
}

function entryModelIds(entry: ProviderSnapshotEntry): string[] {
  return (entry.models ?? []).map((model) => model.id);
}

/**
 * Find the execution-host provider that can serve one saved tuple.
 *
 * The host publishes one `remote-` provider per source computer, labelled with
 * that computer's display name, whose models are exactly the tuple it serves. A
 * label match is therefore exact; a lone candidate is accepted because the model
 * id already identifies the tuple. Two candidates that both carry the model and
 * neither carries the label stay unresolved rather than guessing a computer.
 */
export function resolveRemoteProviderId(input: {
  entries: readonly ProviderSnapshotEntry[] | undefined;
  model: string;
  sourceLabel: string;
}): string | null {
  const candidates = (input.entries ?? []).filter(
    (entry) => isRemoteProviderEntry(entry) && entryModelIds(entry).includes(input.model),
  );
  if (candidates.length === 0) return null;
  const labelled = candidates.filter((entry) => (entry.label ?? "").trim() === input.sourceLabel);
  if (labelled.length === 1) return labelled[0].provider;
  return candidates.length === 1 ? candidates[0].provider : null;
}

/** The computer whose saved selections this host provider serves. */
function providerForModel(
  entries: readonly ProviderSnapshotEntry[] | undefined,
  ref: RemoteModelRef,
  label: string,
): string | null {
  return resolveRemoteProviderId({ entries, model: ref.model, sourceLabel: label });
}

function computerStatus(
  input: ResolveRemoteAgentInput,
  host: RemoteAgentHost,
): RemoteAgentSourceStatus {
  if ((input.connectionStatus.get(host.serverId) ?? "offline") !== "online") return "offline";
  if (input.sourceSupport.get(host.serverId) !== true) return "unsupported";
  const source = input.sources.find((candidate) => candidate.id === host.serverId);
  if (!source || source.discovery === "loading" || input.snapshotLoading) return "loading";
  if (source.discovery === "unavailable") return "denied";
  return "ready";
}

const STATE_KEYS: Record<RemoteAgentSourceStatus, string> = {
  loading: "loading",
  ready: "ready",
  offline: "offline",
  unsupported: "unsupported",
  denied: "denied",
};

/** Every model this computer offers, saved or not, in a stable order. */
function computerModels(
  input: ResolveRemoteAgentInput,
  host: RemoteAgentHost,
): RemoteAgentModelOption[] {
  const label = hostDisplayName(host);
  const source = input.sources.find((candidate) => candidate.id === host.serverId);
  const discovered: SelectableRemoteModel[] = source
    ? collectSelectableModels([source], input.primaryServerId)
    : [];
  const savedKeys = new Set(input.savedSelections.map(remoteModelRefKey));
  const options = new Map<string, RemoteAgentModelOption>();
  for (const model of discovered) {
    options.set(remoteModelRefKey(model), {
      ref: { sourceServerId: model.sourceServerId, provider: model.provider, model: model.model },
      label: model.modelLabel,
      providerLabel: model.providerLabel,
      saved: savedKeys.has(remoteModelRefKey(model)),
      providerId: providerForModel(input.hostEntries, model, label),
    });
  }
  // A saved model whose catalog cannot be listed right now still has to be
  // offered: the saved selection is what the host can actually run.
  for (const ref of input.savedSelections) {
    if (ref.sourceServerId !== host.serverId) continue;
    const key = remoteModelRefKey(ref);
    if (options.has(key)) continue;
    options.set(key, {
      ref,
      label: ref.model,
      providerLabel: ref.provider,
      saved: true,
      providerId: providerForModel(input.hostEntries, ref, label),
    });
  }
  return [...options.values()];
}

function firstBlocker(
  input: ResolveRemoteAgentInput,
  computers: RemoteAgentComputer[],
  selectedComputer: RemoteAgentComputer | null,
  selectedModel: RemoteAgentModelOption | null,
): RemoteAgentBlocker | null {
  if (!input.executionSupported) return "host-unsupported";
  if (!input.executionConnected) return "host-disconnected";
  const others = input.hosts.filter((host) => host.serverId !== input.primaryServerId);
  if (others.length === 0) return "no-computer";
  // Environment problems first: they need a different action, not more typing.
  const sharing = computers.filter(
    (computer) => computer.status === "ready" || computer.status === "loading",
  );
  if (sharing.length === 0) return "no-sharing";
  // Then the person's own input, in the order the sheet shows it.
  if (!input.hasTask) return "no-task";
  if (!selectedComputer) return "no-computer-chosen";
  if (!selectedModel) return "no-model";
  if (!selectedModel.providerId) return "model-not-saved";
  return null;
}

export function resolveRemoteAgent(input: ResolveRemoteAgentInput): RemoteAgentResolution {
  const computers: RemoteAgentComputer[] = input.hosts
    .filter((host) => host.serverId !== input.primaryServerId)
    .map((host) => {
      const status = computerStatus(input, host);
      const models = computerModels(input, host);
      return {
        serverId: host.serverId,
        label: hostDisplayName(host),
        status,
        selectable: status === "ready" && models.some((model) => model.providerId !== null),
        models,
        stateKey: STATE_KEYS[status],
      };
    });
  // No implicit computer: the person names the computer whose model runs here.
  const selectedComputer =
    computers.find((computer) => computer.serverId === input.selectedComputerId) ?? null;
  const selectedModel =
    selectedComputer?.models.find(
      (model) => remoteModelRefKey(model.ref) === input.selectedModelKey,
    ) ?? null;
  const blocker = firstBlocker(input, computers, selectedComputer, selectedModel);
  return {
    computers,
    selectedComputer,
    selectedModel,
    blocker,
    providerId: blocker === null && selectedModel ? selectedModel.providerId : null,
  };
}
