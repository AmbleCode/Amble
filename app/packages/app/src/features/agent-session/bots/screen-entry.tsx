import { DeferredContent } from "@/components/deferred-content";
import { loadBotsScreen } from "./screen-loader";

/**
 * The Bots workspace is large and only needed on its own route, so the public
 * Bots entry exposes this wrapper. The route still starts from the shared app
 * shell and reports a retryable failure if the chunk cannot load.
 */
export function DotsScreen() {
  return <DeferredContent load={loadBotsScreen} testID="bots-screen" />;
}
