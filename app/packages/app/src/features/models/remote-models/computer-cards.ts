import {
  collectSelectableModels,
  type RemoteModelSource,
  type SelectableRemoteModel,
} from "./selection";
import { groupLocalModelProviders } from "@/features/models/local-models/provider-groups";

/** Why a discovered provider cannot offer its models to another computer yet. */
export type RemoteShareBlocker = "sign-in" | "unsupported" | "not-ready" | "no-models";

/** Phrases that follow the provider names in a "Not shareable yet" line. */
export const REMOTE_SHARE_BLOCKER_REASONS: Record<RemoteShareBlocker, string> = {
  "sign-in": "use a local account in Connections",
  unsupported: "not supported for sharing yet",
  "not-ready": "not set up on that computer yet",
  "no-models": "has no models to share yet",
};

export interface RemoteReadyProvider {
  provider: string;
  label: string;
  modelCount: number;
}

export interface RemoteBlockedProviderGroup {
  blocker: RemoteShareBlocker;
  labels: string[];
  /** `Codex — use a local account in Connections` */
  text: string;
}

export interface RemoteComputerSummary {
  /**
   * The exact models this computer can offer, resolved by the same rule the
   * model browser uses, so a card's counts cannot drift from what "Choose
   * models" opens.
   */
  selectable: SelectableRemoteModel[];
  readyProviders: RemoteReadyProvider[];
  readyProviderCount: number;
  modelCount: number;
  blockedGroups: RemoteBlockedProviderGroup[];
  turnedOffLabels: string[];
  /** `1 provider ready · 14 models`; empty when nothing is ready. */
  summary: string;
}

function isForwardingProvider(provider: RemoteModelSource["providers"][number]): boolean {
  return provider.source === "remote" || provider.provider.startsWith("remote-");
}

/**
 * Host admission is authoritative, so a provider with no selectable models is
 * blocked for the reason the source host actually reports rather than for the
 * one its id suggests.
 */
function blockerFor(provider: RemoteModelSource["providers"][number]): RemoteShareBlocker {
  if (provider.remoteEligible === false) {
    return provider.provider === "codex" ? "sign-in" : "unsupported";
  }
  if (provider.status !== "ready") return "not-ready";
  return "no-models";
}

function pluralize(count: number, singular: string): string {
  return `${count} ${count === 1 ? singular : `${singular}s`}`;
}

/**
 * Group one computer's discovered providers for its card: how many are ready and
 * how many models they offer, plus the reasons the rest are not shareable.
 *
 * A provider that is switched off on the source computer is its own group: the
 * owner can turn it back on there, which is a different action from adding
 * support for it.
 */
export function summarizeRemoteComputer(
  source: RemoteModelSource | undefined,
  executionHostId: string,
): RemoteComputerSummary {
  const selectable = source ? collectSelectableModels([source], executionHostId) : [];
  const modelCounts = new Map<string, number>();
  for (const model of selectable) {
    modelCounts.set(model.provider, (modelCounts.get(model.provider) ?? 0) + 1);
  }

  const readyRows: (RemoteReadyProvider & { localEndpointKey?: string; status: string })[] = [];
  const blocked = new Map<RemoteShareBlocker, string[]>();
  const turnedOffLabels: string[] = [];
  for (const provider of source?.providers ?? []) {
    // A provider already forwarding elsewhere is routing chrome, not a source.
    if (isForwardingProvider(provider)) continue;
    const modelCount = modelCounts.get(provider.provider) ?? 0;
    if (provider.enabled === false) {
      turnedOffLabels.push(provider.label);
      continue;
    }
    if (modelCount > 0) {
      readyRows.push({
        provider: provider.provider,
        label: provider.label,
        modelCount,
        localEndpointKey: provider.localEndpointKey,
        status: provider.status,
      });
      continue;
    }
    const blocker = blockerFor(provider);
    blocked.set(blocker, [...(blocked.get(blocker) ?? []), provider.label]);
  }

  const readyProviders: RemoteReadyProvider[] = groupLocalModelProviders(
    readyRows,
    () => source?.id ?? "",
  ).map((group) => ({
    provider: group.entries[0]!.provider,
    label: group.entries[0]!.label,
    modelCount: group.entries.reduce((sum, entry) => sum + entry.modelCount, 0),
  }));
  const blockedGroups = [...blocked].map(([blocker, labels]) => ({
    blocker,
    labels,
    text: `${labels.join(", ")} — ${REMOTE_SHARE_BLOCKER_REASONS[blocker]}`,
  }));
  const modelCount = selectable.length;
  return {
    selectable,
    readyProviders,
    readyProviderCount: readyProviders.length,
    modelCount,
    blockedGroups,
    turnedOffLabels,
    summary:
      readyProviders.length === 0
        ? ""
        : `${pluralize(readyProviders.length, "provider")} ready · ${pluralize(modelCount, "model")}`,
  };
}

export type RemoteComputerStatus =
  | "connected"
  | "checking"
  | "offline"
  | "not-paired"
  | "update-needed"
  | "unavailable"
  | "no-models";

export interface RemoteComputerState {
  status: RemoteComputerStatus;
  label: string;
  tone: "success" | "warning" | "error" | "muted";
  /** The one line under the summary. Empty when the card's rows already say it. */
  hint: string;
  canChooseModels: boolean;
}

/**
 * The card's own state. Each state keeps its own message, because an offline
 * computer, an older host, a computer that is not sharing, and a computer with
 * nothing configured all need different next steps.
 */
export function describeRemoteComputer(input: {
  online: boolean;
  supported: boolean;
  source: RemoteModelSource | undefined;
  summary: RemoteComputerSummary;
  notOwner?: boolean;
  computerLabel?: string;
}): RemoteComputerState {
  const { online, supported, source, summary, notOwner, computerLabel } = input;
  if (!online) {
    return {
      status: "offline",
      label: "Offline",
      tone: "warning",
      hint: "Reconnect this computer to see its models",
      canChooseModels: false,
    };
  }
  if (!supported) {
    return {
      status: "update-needed",
      label: "Update needed",
      tone: "warning",
      hint: "This computer uses an older version · update it to share models",
      canChooseModels: false,
    };
  }
  if (!source || source.discovery === "loading") {
    return {
      status: "checking",
      label: "Checking",
      tone: "muted",
      hint: "Checking models on this computer",
      canChooseModels: false,
    };
  }
  if (source.discovery === "unavailable") {
    return {
      status: "unavailable",
      label: "Access unavailable",
      tone: "error",
      hint: "Check the source computer's model access and reconnect",
      canChooseModels: false,
    };
  }
  if (summary.readyProviderCount === 0) {
    return {
      status: "no-models",
      label: "Nothing to share",
      tone: "muted",
      hint: notOwner
        ? `${computerLabel ?? "This computer"} hasn't shared any models with you yet.`
        : "No eligible models shared from this computer",
      canChooseModels: false,
    };
  }
  return {
    status: "connected",
    label: "Connected",
    tone: "success",
    hint: "",
    canChooseModels: true,
  };
}

export type RemoteSelectionTone = "success" | "warning" | "error" | "muted";

export interface RemoteSelectionHealth {
  label: "Ready" | "Offline" | "Unavailable";
  tone: RemoteSelectionTone;
  /**
   * Why a saved model is not usable, when the word alone does not say it.
   * Empty when the label already carries the whole reason.
   */
  reason: string;
}

/**
 * A saved model stays listed while its computer is away. The status word names
 * the condition and the reason only adds what the word cannot: a computer that
 * is merely offline has nothing to add to "Offline", while an older host or a
 * refused policy does.
 */
export function describeSelectionHealth(input: {
  available: boolean;
  online: boolean;
  supported: boolean;
  discovery: "loading" | "ready" | "unavailable" | undefined;
}): RemoteSelectionHealth {
  if (input.available) return { label: "Ready", tone: "success", reason: "" };
  if (!input.online) return { label: "Offline", tone: "warning", reason: "" };
  if (!input.supported) {
    return { label: "Unavailable", tone: "warning", reason: "Source computer needs an update" };
  }
  if (input.discovery === "unavailable") {
    return { label: "Unavailable", tone: "error", reason: "Source access unavailable" };
  }
  return {
    label: "Unavailable",
    tone: "muted",
    reason: "Model unavailable from this source",
  };
}
