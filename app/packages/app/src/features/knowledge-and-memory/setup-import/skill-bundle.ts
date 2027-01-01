// A skill picked as one folder or one zip, turned into the reviewed draft's text files.
// The behaviour follows the skill upload in CopilotKit/OpenBot
// (app/src/components/skills/skill-upload.tsx, MIT), where the server unpacks; here the
// app unpacks into the same review. No code copied. Owner approved 2026-12-30.
import { unzipSync } from "fflate";

const MAX_FILES = 32;
const MAX_FILE_BYTES = 128 * 1024;
const MAX_TOTAL_BYTES = 512 * 1024;
export const MAX_ARCHIVE_BYTES = 2 * 1024 * 1024;

export interface SkillBundleEntry {
  path: string;
  bytes: Uint8Array;
}

export function isSkillArchiveName(name: string): boolean {
  return /\.(zip|skill)$/i.test(name);
}

/** Files a computer adds by itself. Everything else is kept, so review can refuse it. */
export function isSkillBundleNoise(path: string): boolean {
  return /(^|\/)(__MACOSX|\.git)\/|(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/i.test(path);
}

function assertRelativePath(path: string): void {
  const unsafe =
    path.startsWith("/") ||
    path.includes("\\") ||
    /^[a-z]:/i.test(path) ||
    Array.from(path).some((char) => char.charCodeAt(0) < 32) ||
    path.split("/").some((part) => part === "" || part === "." || part === "..");
  if (unsafe) throw new Error("SETUP_IMPORT_INVALID_PATH");
}

/** Refuses on the sizes the archive declares, before anything is inflated. */
export function readSkillArchive(archive: Uint8Array): SkillBundleEntry[] {
  if (archive.length > MAX_ARCHIVE_BYTES) throw new Error("SETUP_IMPORT_TOO_LARGE");
  const seen = new Set<string>();
  let total = 0;
  let refused: Error | null = null;
  const refuse = (code: string) => {
    refused ??= new Error(code);
    return false;
  };
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(archive, {
      filter: ({ name, originalSize }) => {
        if (refused || name.endsWith("/") || isSkillBundleNoise(name)) return false;
        if (seen.has(name.toLowerCase())) return refuse("SETUP_IMPORT_INVALID_PATH");
        seen.add(name.toLowerCase());
        total += originalSize;
        if (seen.size > MAX_FILES || originalSize > MAX_FILE_BYTES || total > MAX_TOTAL_BYTES)
          return refuse("SETUP_IMPORT_TOO_LARGE");
        return true;
      },
    });
  } catch {
    throw new Error("SETUP_IMPORT_ARCHIVE_INVALID");
  }
  if (refused) throw refused;
  return Object.entries(files).map(([path, bytes]) => ({ path, bytes }));
}

/** One skill: SKILL.md at the top, or inside the single folder that holds everything. */
export function skillBundleFiles(
  entries: readonly SkillBundleEntry[],
): { path: string; content: string }[] {
  const kept = entries.filter((entry) => !isSkillBundleNoise(entry.path));
  for (const entry of kept) assertRelativePath(entry.path);
  const top = kept[0]?.path.split("/")[0];
  const wrapped =
    !kept.some((entry) => entry.path === "SKILL.md") &&
    kept.every((entry) => entry.path.startsWith(`${top}/`));
  const prefix = wrapped ? `${top}/` : "";
  if (!kept.some((entry) => entry.path === `${prefix}SKILL.md`))
    throw new Error("SETUP_IMPORT_SKILL_REQUIRED");
  if (kept.length > MAX_FILES) throw new Error("SETUP_IMPORT_TOO_LARGE");
  let total = 0;
  return kept.map((entry) => {
    total += entry.bytes.length;
    if (entry.bytes.length > MAX_FILE_BYTES || total > MAX_TOTAL_BYTES)
      throw new Error("SETUP_IMPORT_TOO_LARGE");
    let content: string;
    try {
      content = new TextDecoder("utf-8", { fatal: true }).decode(entry.bytes);
    } catch {
      throw new Error("SETUP_IMPORT_BINARY");
    }
    return { path: entry.path.slice(prefix.length), content };
  });
}

/** The name SKILL.md gives itself; the host requires the import name to match it. */
export function skillBundleName(definition: string): string | null {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(definition)?.[1];
  const name = /^name:[ \t]*["']?([a-z][a-z0-9-]{0,63})["']?[ \t]*\r?$/m.exec(frontmatter ?? "");
  return name?.[1] ?? null;
}
