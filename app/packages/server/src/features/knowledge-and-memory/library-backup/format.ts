import { z } from "zod";
import { LIBRARY_BACKUP_MAX_BYTES } from "@getpaseo/protocol/library-backup";
import { hasCredential } from "../../agent-session/bots/knowledge/learning-guards.js";

export const BACKUP_FORMAT = "amble-backup";
export const SKILL_ROOTS = ["agents", "claude", "codex", "gemini"] as const;
export type SkillRoot = (typeof SKILL_ROOTS)[number];
export const MAX_SKILL_FILES = 64;
export const MAX_SKILL_FILE_BYTES = 256 * 1024;

const SKILL_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u;
// Characters no supported system accepts in a file name, plus both separators' escape routes.
// oxlint-disable-next-line no-control-regex -- control characters must be refused
const UNSAFE_CHARS = /[<>:"\\|?*\u0000-\u001f\u007f]/u;
const DEVICE_NAME = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/iu;
const SECRET_FILE =
  /^(?:\.env(?!\.(?:example|sample|template)$)(?:\..*)?|\.npmrc|\.netrc|\.git-credentials|id_(?:rsa|dsa|ecdsa|ed25519)|credentials(?:\.json)?|auth\.json|.*\.(?:pem|key|p12|pfx|keystore))$/iu;

const safeSegment = (segment: string) =>
  segment !== "" &&
  segment !== "." &&
  segment !== ".." &&
  segment.length <= 120 &&
  !UNSAFE_CHARS.test(segment) &&
  !/[. ]$/u.test(segment) &&
  !DEVICE_NAME.test(segment);

export const isSkillName = (name: string) => SKILL_NAME.test(name) && safeSegment(name);

/** A `/`-separated path that stays inside its skill folder on every system. */
export function isSkillFilePath(file: string): boolean {
  const segments = file.split("/");
  return file.length <= 240 && segments.length <= 8 && segments.every(safeSegment);
}

export const isSecretFile = (file: string) => SECRET_FILE.test(file.split("/").at(-1) ?? "");

/** Credential-shaped text. A backup leaves the item out and a restore refuses it. */
export const holdsSecret = (...texts: Array<string | undefined>) =>
  texts.some((text) => text !== undefined && hasCredential(text));

const FlagsSchema = z.record(z.string().max(80), z.union([z.boolean(), z.number()]));

/** What a preset carries: the launch choices, never free-form provider settings. */
export const BackupPresetSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(200),
  icon: z.string().max(80).optional(),
  color: z.string().max(80).optional(),
  provider: z.string().min(1).max(120),
  model: z.string().max(200).optional(),
  modeId: z.string().max(120).optional(),
  thinkingOptionId: z.string().max(120).optional(),
  systemPrompt: z.string().max(100_000).optional(),
  notes: z.string().max(10_000).optional(),
  featureValues: FlagsSchema.optional(),
  options: FlagsSchema.optional(),
});
export type BackupPreset = z.infer<typeof BackupPresetSchema>;

const BackupSkillSchema = z.object({
  root: z.enum(SKILL_ROOTS),
  name: z.string().max(100),
  files: z
    .array(z.object({ path: z.string().max(240), content: z.string().max(MAX_SKILL_FILE_BYTES) }))
    .min(1)
    .max(MAX_SKILL_FILES),
});
export type BackupSkill = z.infer<typeof BackupSkillSchema>;

const Notes = z.array(z.string().max(4000)).max(200);

export const BackupFileSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(1),
  createdAt: z.string().max(40),
  memory: z.object({ memory: Notes, user: Notes }),
  presets: z.array(BackupPresetSchema).max(200),
  skills: z.array(BackupSkillSchema).max(500),
});
export type BackupFile = z.infer<typeof BackupFileSchema>;

/** The file is untrusted: sized first, then parsed against the whole shape. */
export function parseBackup(content: string): BackupFile {
  if (Buffer.byteLength(content, "utf8") > LIBRARY_BACKUP_MAX_BYTES)
    throw new LibraryBackupError("That file is too large.");
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw new LibraryBackupError("That is not a backup file.");
  }
  const parsed = BackupFileSchema.safeParse(value);
  if (!parsed.success) throw new LibraryBackupError("That is not a backup file.");
  return parsed.data;
}

/** A refusal whose message is safe to show. */
export class LibraryBackupError extends Error {}
