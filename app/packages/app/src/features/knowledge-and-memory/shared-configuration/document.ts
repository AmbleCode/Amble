import {
  AGENT_PROFILES_FORMATS,
  AGENT_PROFILES_FORMAT_EMIT,
} from "@getpaseo/protocol/lyre-wire-names";
import { z } from "zod";
import type { AgentProfile } from "@getpaseo/protocol/messages";
import { utf8ByteLength } from "./utf8";

export const MAX_CONFIGURATION_BYTES = 256 * 1024;
export const fields = [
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
const ProfileSchema = z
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
const ProfilesSchema = z
  .array(ProfileSchema)
  .max(100)
  .refine((profiles) => new Set(profiles.map((profile) => profile.id)).size === profiles.length);
const DocumentSchema = z
  .object({
    format: z.enum(AGENT_PROFILES_FORMATS),
    version: z.literal(1),
    base: ProfilesSchema,
    profiles: ProfilesSchema,
  })
  .strict();
export type PortableProfile = z.infer<typeof ProfileSchema>;
export type ProfileDocument = z.infer<typeof DocumentSchema>;

function containsCredential(value: unknown): boolean {
  if (typeof value === "string")
    return /-----BEGIN [^-]*(?:PRIVATE KEY|PGP PRIVATE)|\b(?:sk-[A-Za-z0-9_-]{16,}|(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{16,}|xox[baprs]-[A-Za-z0-9-]{16,}|AKIA[A-Z0-9]{16})|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b|(?:api[_ -]?key|access[_ -]?token|password|secret|authorization)\s*["']?\s*[:=]\s*["']?[^\s"',}]{4,}/i.test(
      value,
    );
  if (Array.isArray(value)) return value.some(containsCredential);
  if (value && typeof value === "object") return Object.values(value).some(containsCredential);
  return false;
}
function validateSecrets(value: unknown): void {
  if (containsCredential(value))
    throw new Error(
      "SHARED_CONFIGURATION_CREDENTIAL: Remove credentials from profile text before sharing.",
    );
}

export function portableProfiles(profiles: readonly AgentProfile[]): PortableProfile[] {
  const selected = profiles.map((profile) =>
    Object.fromEntries(
      fields
        .filter((field) => profile[field] !== undefined)
        .map((field) => [field, profile[field]]),
    ),
  );
  const parsed = ProfilesSchema.safeParse(selected);
  if (!parsed.success)
    throw new Error("SHARED_CONFIGURATION_INVALID: Profiles exceed the portable format limits.");
  validateSecrets(parsed.data);
  return parsed.data;
}

export function parseDocument(raw: string): ProfileDocument {
  if (raw.length > MAX_CONFIGURATION_BYTES || utf8ByteLength(raw) > MAX_CONFIGURATION_BYTES)
    throw new Error("SHARED_CONFIGURATION_TOO_LARGE: Maximum 256 KiB.");
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("SHARED_CONFIGURATION_INVALID: Paste valid JSON.");
  }
  const parsed = DocumentSchema.safeParse(value);
  if (!parsed.success)
    throw new Error(
      "SHARED_CONFIGURATION_INVALID: Expected portable agent profiles version 1 without extra fields.",
    );
  validateSecrets(parsed.data);
  return parsed.data;
}

export function exportDocument(profiles: readonly AgentProfile[]): string {
  const portable = portableProfiles(profiles);
  const raw = JSON.stringify(
    { format: AGENT_PROFILES_FORMAT_EMIT, version: 1, base: portable, profiles: portable },
    null,
    2,
  );
  parseDocument(raw);
  return raw;
}
