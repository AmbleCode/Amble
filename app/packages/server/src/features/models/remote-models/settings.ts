import { createHash } from "node:crypto";
import {
  RemoteModelRefSchema,
  RemoteModelSelectionsSchema,
  type RemoteModelRef,
} from "@getpaseo/protocol/remote-models";
import type { ProviderOverride } from "@getpaseo/protocol/provider-config";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import {
  migrateManagedRemoteToolPolicy,
  migrateNativeRemoteToolPolicy,
} from "./tool-policy/index.js";

/** One provider per source computer; its label is the computer's display name. */
export function remoteProviderId(sourceServerId: string): string {
  return `remote-${createHash("sha256").update(sourceServerId).digest("hex").slice(0, 24)}`;
}

function remoteSelectionKey(ref: RemoteModelRef): string {
  return JSON.stringify([ref.sourceServerId, ref.provider, ref.model]);
}

/** Keep familiar model IDs unless two source providers advertise the same ID. */
export function remoteModelChoices(refs: readonly RemoteModelRef[]) {
  const counts = new Map<string, number>();
  for (const ref of refs) counts.set(ref.model, (counts.get(ref.model) ?? 0) + 1);
  // The first occurrence keeps its old ID so saved agents still select the
  // same source model after this disambiguation is introduced.
  const reserved = new Set(refs.map((ref) => ref.model));
  const used = new Set<string>();
  return refs.map((ref) => {
    let id = ref.model;
    if (used.has(id)) {
      const base = `remote:${JSON.stringify([ref.provider, ref.model])}`;
      id = base;
      let suffix = 2;
      while (reserved.has(id) || used.has(id)) id = `${base}:${suffix++}`;
    }
    used.add(id);
    return {
      ref,
      id,
      label: counts.get(ref.model)! > 1 ? `${ref.model} · ${ref.provider}` : ref.model,
    };
  });
}

/** Read both the grouped binding and the per-model records older hosts saved. */
function savedRefs(provider: ProviderOverride): RemoteModelRef[] {
  let candidates: readonly RemoteModelRef[] = provider.remoteModels ?? [];
  if (candidates.length === 0 && provider.remoteModel) candidates = [provider.remoteModel];
  return candidates.flatMap((candidate) => {
    const parsed = RemoteModelRefSchema.safeParse(candidate);
    return parsed.success ? [parsed.data] : [];
  });
}

export function readRemoteSelections(store: Pick<DaemonConfigStore, "get">): RemoteModelRef[] {
  const refs = Object.values(store.get().providers).flatMap((provider) =>
    provider.extends === "remote" ? savedRefs(provider) : [],
  );
  return [...new Map(refs.map((ref) => [remoteSelectionKey(ref), ref])).values()];
}

export function saveRemoteSelections(
  store: Pick<DaemonConfigStore, "get" | "patch">,
  input: RemoteModelRef[],
  sourceLabels?: Record<string, string>,
): RemoteModelRef[] {
  const selections = [
    ...new Map(
      RemoteModelSelectionsSchema.parse(input).map((ref) => [remoteSelectionKey(ref), ref]),
    ).values(),
  ];
  const grouped = new Map<string, RemoteModelRef[]>();
  for (const ref of selections) {
    const refs = grouped.get(ref.sourceServerId);
    if (refs) refs.push(ref);
    else grouped.set(ref.sourceServerId, [ref]);
  }
  const existing = store.get().providers;
  const providers: Record<string, ProviderOverride> = Object.fromEntries(
    [...grouped].map(([sourceServerId, refs]) => [
      remoteProviderId(sourceServerId),
      {
        extends: "remote",
        label: sourceLabels?.[sourceServerId]?.trim() || sourceServerId,
        description: "Models on another computer; tools run in this computer's workspace.",
        enabled: true,
        remoteModels: refs,
        paseoTools: existing[remoteProviderId(sourceServerId)]
          ? (migrateManagedRemoteToolPolicy(
              remoteProviderId(sourceServerId),
              existing[remoteProviderId(sourceServerId)]!,
            ).paseoTools ?? { enabled: true })
          : { enabled: true },
        params: { ambleRemoteToolsPolicyVersion: 1 },
        models: remoteModelChoices(refs).map((choice, index) => ({
          id: choice.id,
          label: choice.label,
          isDefault: index === 0,
        })),
      },
    ]),
  );
  for (const [id, provider] of Object.entries(providers)) {
    const nativeId = `${id}-opencode`;
    const previous = existing[nativeId];
    providers[`${id}-opencode`] = {
      ...provider,
      label: `${provider.label} · OpenCode`,
      description:
        "Desktop inference with OpenCode tools on this computer. Requires Owner access and OpenCode.",
      paseoTools: previous
        ? (migrateNativeRemoteToolPolicy(nativeId, previous).paseoTools ?? { enabled: true })
        : { enabled: true },
      params: { ambleRemoteExecutor: "opencode", ambleRemoteToolsPolicyVersion: 1 },
    };
  }
  for (const id of Object.keys(providers)) {
    if (existing[id] && existing[id].extends !== "remote") throw new Error("REMOTE_MODEL_DENIED");
  }
  const removeProviders = Object.entries(existing)
    .filter(([id, value]) => value.extends === "remote" && !(id in providers))
    .map(([id]) => id);
  store.patch({ providers, removeProviders });
  return selections;
}
