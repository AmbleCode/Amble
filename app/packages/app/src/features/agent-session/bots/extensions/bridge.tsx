import { createContext, useContext } from "react";
import type { ChordsContribution, ChordsHost } from "@amble/plugin/client/chords";
import { ChordsContributionRegistry, type ChordsPluginOwner } from "./registry";

export const ChordsHostContext = createContext<ChordsHost | null>(null);
export function useChordsHost(): ChordsHost {
  const host = useContext(ChordsHostContext);
  if (!host) throw new Error("CHORDS_EXTENSION_UNAVAILABLE");
  return host;
}

export const chordsContributionRegistry = new ChordsContributionRegistry();

/** The evaluator supplies installation identity; plugin code cannot choose it. */
export function createChordsClientBridge(
  owner: ChordsPluginOwner,
  registry = chordsContributionRegistry,
  signal?: AbortSignal,
) {
  let stopped = signal?.aborted ?? false;
  const removals = new Set<() => void>();
  function dispose() {
    signal?.removeEventListener("abort", dispose);
    if (stopped) return;
    stopped = true;
    for (const remove of removals) remove();
  }
  if (!stopped) signal?.addEventListener("abort", dispose);
  return {
    useChordsHost,
    registerChordsContribution(contribution: ChordsContribution): () => void {
      if (stopped) throw new Error("CHORDS_EXTENSION_STOPPED");
      const unregister = registry.register(owner, contribution);
      const remove = () => {
        unregister();
        removals.delete(remove);
      };
      removals.add(remove);
      return remove;
    },
    dispose,
  };
}
