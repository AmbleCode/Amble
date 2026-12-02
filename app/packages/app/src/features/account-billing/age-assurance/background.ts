import { parseAgeAccessState, permitsAgeAccess, type AgeAssuranceBridge } from "./contracts";
import { createAgeAssuranceBridge } from "./platform";

const BACKGROUND_CHECK_TIMEOUT_MS = 5_000;

/**
 * Asks Apple again, from the background, whether this account may use the app without a screen.
 * Only an account Apple reports as outside the age rules (or an older system) passes. Everyone
 * else waits for the foreground gate. Failure, timeout or a missing native check refuses.
 */
export function createBackgroundAgeProbe(
  bridge: AgeAssuranceBridge | null = createAgeAssuranceBridge(),
  { timeoutMs = BACKGROUND_CHECK_TIMEOUT_MS }: { timeoutMs?: number } = {},
): () => Promise<boolean> {
  return async () => {
    // No bridge means this platform has no Apple age gate.
    if (!bridge) return true;
    if (!bridge.checkBackgroundAccess) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        bridge.checkBackgroundAccess(),
        new Promise<{ status: string }>((resolve) => {
          timer = setTimeout(() => resolve({ status: "unavailable" }), timeoutMs);
        }),
      ]);
      return permitsAgeAccess(parseAgeAccessState(result));
    } catch {
      return false;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };
}
