import { z } from "zod";
import {
  SongSkillFileDraftSchema,
  SongSkillPublicationPreviewSchema,
  type SongLearningRequest,
  type SongLearningResult,
  type SongSkillPublicationPreview,
  type SongPublishedSkill,
} from "@getpaseo/protocol/song-learning";

export interface BotsSkillPublicationPorts {
  request(input: SongLearningRequest): Promise<SongLearningResult>;
  isCurrent(): boolean;
}
export interface BotsSkillPublicationState {
  draft: string;
  preview: SongSkillPublicationPreview | null;
  busy: boolean;
  error: string | null;
  published: SongPublishedSkill | null;
}
/** Owner-authored text companions remain a draft until the exact host preview is explicitly published. */
export function createBotsSkillPublication(
  source: { agentId: string; proposalId: string; proposalDigest: string },
  ports: BotsSkillPublicationPorts,
) {
  let state: BotsSkillPublicationState = {
    draft: "[]",
    preview: null,
    busy: false,
    error: null,
    published: null,
  };
  let sequence = 0;
  const listeners = new Set<() => void>();
  const update = (patch: Partial<BotsSkillPublicationState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const base = {
    agentId: source.agentId,
    proposalId: source.proposalId,
    expectedDigest: source.proposalDigest,
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    edit(draft: string) {
      if (state.busy || state.published) return;
      sequence++;
      update({ draft, preview: null, error: null });
    },
    async preview() {
      if (state.busy || state.published || !ports.isCurrent()) return;
      const token = ++sequence;
      update({ busy: true, error: null, preview: null });
      try {
        if (state.draft.length > 256 * 1024) throw Error("SONG_LEARNING_LIMIT");
        const files = z.array(SongSkillFileDraftSchema).max(8).parse(JSON.parse(state.draft));
        const result = await ports.request({ action: "preview_publication", ...base, files });
        if (token !== sequence || !ports.isCurrent()) return;
        if (result.type !== "publication-preview") throw Error("SONG_LEARNING_UNAVAILABLE");
        const preview = SongSkillPublicationPreviewSchema.parse(result.preview);
        if (
          preview.proposalId !== source.proposalId ||
          preview.proposalDigest !== source.proposalDigest
        )
          throw Error("SONG_LEARNING_REVIEW_CHANGED");
        update({ preview });
      } catch (error) {
        if (token === sequence && ports.isCurrent()) update({ error: publicationError(error) });
      } finally {
        if (token === sequence) update({ busy: false });
      }
    },
    async publish(expected: SongSkillPublicationPreview): Promise<SongPublishedSkill | null> {
      if (state.busy || state.published || state.preview !== expected || !ports.isCurrent())
        return null;
      const token = ++sequence;
      update({ busy: true, error: null });
      try {
        const result = await ports.request({
          action: "publish",
          ...base,
          expectedBundleDigest: expected.bundleDigest,
          files: expected.files
            .filter((file) => file.path !== "SKILL.md")
            .map(({ path, content }) => ({ path, content })),
        });
        if (token !== sequence || !ports.isCurrent()) return null;
        if (result.type !== "published" || result.skill.digest !== expected.bundleDigest)
          throw Error("SONG_LEARNING_REVIEW_CHANGED");
        update({ published: result.skill });
        return result.skill;
      } catch (error) {
        if (token === sequence && ports.isCurrent()) update({ error: publicationError(error) });
        return null;
      } finally {
        if (token === sequence) update({ busy: false });
      }
    },
  };
}
function publicationError(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  if (
    /^SONG_LEARNING_(INVALID|DENIED|LIMIT|REVIEW_CHANGED|CONFLICT|UNAVAILABLE|CANCELLED)$/.test(
      code,
    )
  )
    return code;
  if (error instanceof z.ZodError || error instanceof SyntaxError) return "SONG_LEARNING_INVALID";
  return "SONG_LEARNING_UNAVAILABLE";
}
