import type { SongSpecialistMemory } from "@getpaseo/protocol/song-knowledge";
import type { ProjectMemoryModel } from "@/features/knowledge-and-memory/project-memory";
import { stageBotsMemoryInProjectBrief } from "../knowledge";

/** A close/reopen of the same target is a new activity, never a revival of old approval. */
export async function runBotsReviewOperation<C, T>(
  current: () => boolean,
  guard: () => Promise<C>,
  operation: (client: C) => Promise<T>,
) {
  const check = () => {
    if (!current()) throw new Error("SONG_KNOWLEDGE_REVIEW_CHANGED");
  };
  check();
  const client = await guard();
  check();
  const result = await operation(client);
  const after = await guard();
  check();
  if (after !== client) throw new Error("SONG_KNOWLEDGE_REVIEW_CHANGED");
  return result;
}

export interface BotsMemoryStaging {
  pending: boolean;
  memory: SongSpecialistMemory;
  model: ProjectMemoryModel;
}
/** Failed/hidden initial loads retain the selected source until a later explicit reopen. */
export async function finishBotsMemoryStaging(staging: BotsMemoryStaging, current: () => boolean) {
  if (!staging.pending) return;
  const check = () => {
    if (!current()) throw new Error("SONG_KNOWLEDGE_REVIEW_CHANGED");
  };
  check();
  staging.model.setVisible(true);
  if (staging.model.getState().status !== "ready" || staging.model.getState().error)
    await staging.model.load();
  check();
  const state = staging.model.getState();
  if (state.status !== "ready" || state.busy) throw new Error("SONG_KNOWLEDGE_PROJECT_UNAVAILABLE");
  if (state.draft.id || state.draft.title || state.draft.text) {
    // Someone typed while loading: preserve that draft rather than silently replacing it.
    staging.pending = false;
    return;
  }
  if (!stageBotsMemoryInProjectBrief(staging.memory, staging.model))
    throw new Error("SONG_KNOWLEDGE_REVIEW_CHANGED");
  staging.pending = false;
}
