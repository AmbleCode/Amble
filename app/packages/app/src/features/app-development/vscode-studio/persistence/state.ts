import {
  classifyStudioPersistenceKey,
  STUDIO_MAX_ENTRIES,
  STUDIO_MAX_STATE_BYTES,
  STUDIO_MAX_VALUE_BYTES,
  studioPersistenceError,
  utf8Bytes,
} from "./policy";

export interface StudioUiPersistenceState {
  namespace: "amble.studio.ui";
  version: 2;
  entries: Record<string, string>;
}
export interface StudioUiStateApi {
  getState(): unknown;
  setState(state: unknown): unknown;
}
export function emptyStudioUiState(): StudioUiPersistenceState {
  return { namespace: "amble.studio.ui", version: 2, entries: {} };
}

/** Read exact foundation-owned bytes; owner migrations/validation still run above this layer. */
export function readStudioUiState(value: unknown): StudioUiPersistenceState {
  if (value === undefined || value === null) return emptyStudioUiState();
  if (typeof value !== "object" || Array.isArray(value))
    throw studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_INVALID");
  const raw = value as Record<string, unknown>;
  const legacy = raw.version === 1 && raw.namespace === undefined;
  if (!legacy && (raw.version !== 2 || raw.namespace !== "amble.studio.ui"))
    throw studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_VERSION");
  if (!raw.entries || typeof raw.entries !== "object" || Array.isArray(raw.entries))
    throw studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_INVALID");
  const keys = Object.keys(raw.entries);
  if (keys.length > STUDIO_MAX_ENTRIES)
    throw studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_LIMIT");
  const entries: Record<string, string> = Object.create(null);
  for (const key of keys) {
    // Unknown/private keys are never restored into the public approved namespace.
    if (classifyStudioPersistenceKey(key) === "private-owner") continue;
    const saved = (raw.entries as Record<string, unknown>)[key];
    if (typeof saved !== "string") throw studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_INVALID");
    if (utf8Bytes(saved) > STUDIO_MAX_VALUE_BYTES)
      throw studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_LIMIT");
    entries[key] = saved;
  }
  const state: StudioUiPersistenceState = { namespace: "amble.studio.ui", version: 2, entries };
  if (utf8Bytes(JSON.stringify(state)) > STUDIO_MAX_STATE_BYTES)
    throw studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_LIMIT");
  return state;
}

/** Synchronous get/setState transaction avoids lost writes from independent owner adapters. */
export function createStudioUiStatePort(api: StudioUiStateApi) {
  let generation = 0;
  const read = () => {
    let raw: unknown;
    try {
      raw = api.getState();
    } catch {
      throw studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_FAILED");
    }
    return readStudioUiState(raw);
  };
  return {
    read() {
      return read();
    },
    mutate(change: (entries: Record<string, string>) => void): void {
      const state = read();
      const entries = { ...state.entries };
      change(entries);
      const next = readStudioUiState({ ...state, entries });
      // Validate the mutation separately: read filters private legacy keys, but new
      // writes must fail rather than silently report that disallowed bytes were saved.
      if (Object.keys(entries).some((key) => classifyStudioPersistenceKey(key) === "private-owner"))
        throw studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_SCOPE");
      try {
        api.setState(next);
      } catch {
        throw studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_FAILED");
      }
      generation++;
    },
    getGeneration: () => generation,
  };
}
