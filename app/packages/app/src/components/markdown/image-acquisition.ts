import type { AssistantImageAcquisitionCache } from "@/assistant-image/acquisition-cache";

/** A mounted renderer retains pending acquisitions as well as decoded image URLs. */
export function createMarkdownImageLeases<T>(cache: AssistantImageAcquisitionCache<T>) {
  const leases = new Map<
    string,
    ReturnType<AssistantImageAcquisitionCache<T>["acquireRetained"]>
  >();
  const release = (key: string) => {
    leases.get(key)?.release();
    leases.delete(key);
  };
  return {
    acquire(key: string, locate: () => Promise<T>): Promise<T> {
      let lease = leases.get(key);
      if (!lease) {
        lease = cache.acquireRetained(key, locate);
        leases.set(key, lease);
        const captured = lease;
        void lease.promise.catch(() => {
          if (leases.get(key) === captured) release(key);
        });
      }
      return lease.promise;
    },
    releaseExcept(keys: ReadonlySet<string>) {
      for (const key of leases.keys()) if (!keys.has(key)) release(key);
    },
    dispose() {
      for (const key of leases.keys()) release(key);
    },
  };
}
