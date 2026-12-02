import { createHash } from "node:crypto";
import {
  SongSkillFileDraftSchema,
  type SongPublishedSkill,
  type SongSkillFileDraft,
  type SongSkillFile,
} from "@getpaseo/protocol/song-learning";
import { BotsLearningError } from "./contracts.js";

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, child]) => [key, canonical(child)]),
    );
  return value;
}
export const learningHash = (value: unknown): string =>
  createHash("sha256")
    .update(JSON.stringify(canonical(value)))
    .digest("hex");
/** File bytes use their normal SHA-256; the publication additionally binds path and proposal identity. */
export const skillFileDigest = (content: string): string =>
  createHash("sha256").update(content, "utf8").digest("hex");
type SkillBody = Pick<
  SongPublishedSkill,
  "dotId" | "proposalId" | "proposalDigest" | "name" | "content" | "files"
>;
export function publishedSkillDigest(skill: SkillBody): string {
  const body: unknown[] = [
    skill.dotId,
    skill.proposalId,
    skill.proposalDigest,
    skill.name,
    skill.content,
  ];
  // Do not invalidate already issued SKILL.md-only versions or snapshots.
  if (skill.files?.length) body.push(skill.files);
  return learningHash(body);
}
/** This is a bounded in-memory text bundle, never a filesystem read, archive extraction or installer. */
export function publicationFiles(
  content: string,
  companions: SongSkillFileDraft[] = [],
): SongSkillFile[] {
  if (companions.length > 8) throw new BotsLearningError("SONG_LEARNING_LIMIT");
  const input = [{ path: "SKILL.md", content }, ...companions];
  const seen = new Set<string>();
  let bytes = 0;
  const files = input.map((raw) => {
    const parsed = SongSkillFileDraftSchema.safeParse(raw);
    if (!parsed.success) throw new BotsLearningError("SONG_LEARNING_INVALID");
    const key = parsed.data.path.toLowerCase();
    if (
      [...seen].some(
        (path) => path === key || path.startsWith(`${key}/`) || key.startsWith(`${path}/`),
      )
    )
      throw new BotsLearningError("SONG_LEARNING_INVALID");
    seen.add(key);
    bytes += Buffer.byteLength(parsed.data.content, "utf8");
    return {
      path: parsed.data.path,
      content: parsed.data.content,
      digest: skillFileDigest(parsed.data.content),
    };
  });
  if (bytes > 64 * 1024) throw new BotsLearningError("SONG_LEARNING_LIMIT");
  return [files[0]!, ...files.slice(1).sort((a, b) => a.path.localeCompare(b.path))];
}
