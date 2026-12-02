import AsyncStorage from "@/storage/legacy-key-storage";
import { createDotsRepository } from "./repository";

// Device-local store, intentionally independent of cloud account sign-in. No import-time I/O.
export const dotsRepository = createDotsRepository(AsyncStorage, async (run) => {
  if (typeof navigator !== "undefined" && navigator.locks)
    await navigator.locks.request("amble-dots-v1", run);
  else await run();
});
