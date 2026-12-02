import { z } from "zod";

export const MAX_CONFIGURATION_BYTES = 256 * 1024;
export const portableFields = [
  "id",
  "name",
  "provider",
  "icon",
  "color",
  "model",
  "modeId",
  "thinkingOptionId",
  "notes",
] as const;
export const PortableProfileSchema = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().min(1).max(256),
    provider: z.string().min(1).max(128),
    icon: z.string().max(64).optional(),
    color: z.string().max(64).optional(),
    model: z.string().max(256).optional(),
    modeId: z.string().max(256).optional(),
    thinkingOptionId: z.string().max(256).optional(),
    notes: z.string().max(8192).optional(),
  })
  .strict();
export const ProfilesSchema = z
  .array(PortableProfileSchema)
  .max(100)
  .refine((profiles) => new Set(profiles.map((profile) => profile.id)).size === profiles.length);
export const ImportPatchSchema = z
  .object({
    sharedAgentProfilesImport: z
      .object({
        version: z.literal(1),
        expectedRevision: z.string().regex(/^[a-f0-9]{64}$/),
        profiles: ProfilesSchema,
      })
      .strict(),
  })
  .strict();

// Fail closed for recognized credentials. Portable notes remain human-reviewed text.
export function containsCredential(value: unknown): boolean {
  if (typeof value === "string")
    return /-----BEGIN [^-]*(?:PRIVATE KEY|PGP PRIVATE)|\b(?:sk-[A-Za-z0-9_-]{16,}|(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{16,}|xox[baprs]-[A-Za-z0-9-]{16,}|AKIA[A-Z0-9]{16})|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b|(?:api[_ -]?key|access[_ -]?token|password|secret|authorization)\s*["']?\s*[:=]\s*["']?[^\s"',}]{4,}/i.test(
      value,
    );
  if (Array.isArray(value)) return value.some(containsCredential);
  if (value && typeof value === "object") return Object.values(value).some(containsCredential);
  return false;
}
