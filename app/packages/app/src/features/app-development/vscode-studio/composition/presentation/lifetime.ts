import { createStudioRuntime, type StudioRuntimePorts } from "../../runtime";
import { mountStudioPersistenceCheckpoint } from "../../persistence";

/** Panel lifetime; renderer navigation subscribers may detach and remount independently. */
export function createStudioPresentationLifetime(input: {
  ports: Omit<StudioRuntimePorts, "navigate" | "disposeResources" | "setTheme">;
  flushComposerDrafts(): Promise<void>;
  flushFileDrafts(): Promise<void>;
  disposeResources(): void;
}) {
  const navigators = new Set<(route: string) => void>();
  const checkpoint = mountStudioPersistenceCheckpoint({
    sessionId: input.ports.sessionId,
    subscribe: input.ports.subscribeMessage,
    postMessage: input.ports.postMessage,
    flushComposerDrafts: input.flushComposerDrafts,
    flushFileDrafts: input.flushFileDrafts,
  });
  const runtime = createStudioRuntime({
    ...input.ports,
    setTheme: () => {}, // Runtime snapshot drives the foundation appearance context.
    navigate: (route) => {
      for (const navigate of navigators) navigate(route);
    },
    disposeResources: () => {
      checkpoint.dispose();
      navigators.clear();
      input.disposeResources();
    },
  });
  return {
    runtime,
    attachNavigator(navigate: (route: string) => void, currentRoute?: () => string) {
      if (runtime.getSnapshot().disposed) return () => {};
      // ExpoRoot already seeds the selected route. Replacing it again remounts
      // the adapter and can continuously rewrite the navigation state.
      const navigateIfChanged = (route: string) => {
        if (currentRoute?.() !== route) navigate(route);
      };
      navigators.add(navigateIfChanged);
      if (runtime.getSnapshot().initialized) navigateIfChanged(runtime.getSnapshot().route);
      return () => {
        navigators.delete(navigateIfChanged);
      };
    },
    checkpoint: checkpoint.checkpoint,
  };
}
