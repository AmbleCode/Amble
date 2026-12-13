import { DeferredContent, preloadDeferredContent } from "@/components/deferred-content";
import { loadBotsScreen, loadNextBotsScreen, opensNextBotsLayout } from "./screen-loader";

/** Fetches the Bots workspace ahead of the first visit. */
export async function preloadBotsScreen(): Promise<void> {
  await preloadDeferredContent(loadBotsScreen);
  if (await opensNextBotsLayout().catch(() => false)) {
    await preloadDeferredContent(loadNextBotsScreen);
  }
}

/**
 * The Bots workspace is large and only needed on its own route, so the public
 * Bots entry exposes this wrapper. The route still starts from the shared app
 * shell and reports a retryable failure if the chunk cannot load.
 */
export function DotsScreen() {
  return <DeferredContent load={loadBotsScreen} testID="bots-screen" />;
}
