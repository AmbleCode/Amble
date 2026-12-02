export interface StudioStorageState {
  version: 1;
  entries: Record<string, string>;
}
export interface StudioStateApi {
  getState(): unknown;
  setState(state: StudioStorageState): unknown;
}
const LIMIT = 8 * 1024 * 1024;

/** Explicit UI keys only. Registry, pairing, client identity and secrets have different owners. */
export function createStudioStorage(api: StudioStateApi, approvedKeys: readonly string[]) {
  const approved = new Set(approvedKeys);
  const forbidden = /registry|credential|secret|token|password|identity|e2e|owner|pair|account/i;
  if (approvedKeys.some((key) => forbidden.test(key)))
    throw Object.assign(new Error("Studio storage key requires a private owner."), {
      code: "AMBLE_STUDIO_STORAGE_SCOPE",
    });
  const entries: Record<string, string> = Object.create(null);
  const initial = api.getState();
  if (
    typeof initial === "object" &&
    initial !== null &&
    (initial as StudioStorageState).version === 1
  ) {
    const saved = (initial as StudioStorageState).entries;
    if (typeof saved === "object" && saved !== null && !Array.isArray(saved)) {
      for (const [key, value] of Object.entries(saved)) {
        if (approved.has(key) && typeof value === "string" && value.length <= LIMIT)
          entries[key] = value;
      }
    }
  }
  const requireKey = (key: string) => {
    if (!approved.has(key))
      throw Object.assign(new Error("Studio storage key is not admitted."), {
        code: "AMBLE_STUDIO_STORAGE_SCOPE",
      });
  };
  const commit = (next: Record<string, string>) => {
    if (JSON.stringify(next).length > LIMIT)
      throw Object.assign(new Error("Studio saved work exceeds the storage bound."), {
        code: "AMBLE_STUDIO_STORAGE_LIMIT",
      });
    api.setState({ version: 1, entries: { ...next } });
    for (const key of Object.keys(entries)) delete entries[key];
    Object.assign(entries, next);
  };
  return {
    async getItem(key: string): Promise<string | null> {
      requireKey(key);
      return entries[key] ?? null;
    },
    async setItem(key: string, value: string): Promise<void> {
      requireKey(key);
      commit({ ...entries, [key]: value });
    },
    async removeItem(key: string): Promise<void> {
      requireKey(key);
      const next = { ...entries };
      delete next[key];
      commit(next);
    },
    async getAllKeys(): Promise<string[]> {
      return Object.keys(entries);
    },
    async multiGet(keys: string[]): Promise<[string, string | null][]> {
      keys.forEach(requireKey);
      return keys.map((key) => [key, entries[key] ?? null]);
    },
    async multiSet(pairs: [string, string][]): Promise<void> {
      pairs.forEach(([key]) => requireKey(key));
      commit({ ...entries, ...Object.fromEntries(pairs) });
    },
    async multiRemove(keys: string[]): Promise<void> {
      keys.forEach(requireKey);
      const next = { ...entries };
      keys.forEach((key) => {
        delete next[key];
      });
      commit(next);
    },
  };
}
