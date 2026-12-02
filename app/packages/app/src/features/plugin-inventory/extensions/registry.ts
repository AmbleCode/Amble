import { z } from "zod";

const displayText = (maximum: number) =>
  z
    .string()
    .min(1)
    .max(maximum)
    .refine((value) => value.trim() === value)
    .refine((value) => {
      for (const character of value) {
        const code = character.codePointAt(0)!;
        const control = code <= 0x1f || (code >= 0x7f && code <= 0x9f);
        const directional = code >= 0x202a && code <= 0x202e;
        const isolate = code >= 0x2066 && code <= 0x2069;
        if (character === "<" || character === ">" || control || directional || isolate)
          return false;
      }
      return true;
    });

const repositoryPath = displayText(240).regex(
  /^[A-Za-z0-9_][A-Za-z0-9_.-]*(?:\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/u,
);
const unique = <T>(values: T[]) => new Set(values).size === values.length;
export const extensionPlatforms = ["windows", "macos", "linux", "ios", "android"] as const;
const version = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[A-Za-z0-9.-]+)?$/u;

const extensionSchema = z.strictObject({
  id: displayText(100).regex(/^[a-z0-9][a-z0-9-]*\.[a-z0-9][a-z0-9-]*$/u),
  name: displayText(80),
  summary: displayText(280),
  author: displayText(80),
  repository: z
    .string()
    .regex(/^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_][A-Za-z0-9_.-]*$/u)
    .refine((value) => !value.endsWith(".git")),
  commit: z
    .string()
    .regex(/^[a-f0-9]{40}$/u)
    .refine((value) => !/^0+$/u.test(value)),
  directory: z.union([z.literal("."), repositoryPath]),
  version: displayText(60).regex(version),
  license: z.strictObject({
    id: z.enum([
      "MIT",
      "Apache-2.0",
      "BSD-2-Clause",
      "BSD-3-Clause",
      "ISC",
      "MPL-2.0",
      "GPL-3.0-only",
      "GPL-3.0-or-later",
      "AGPL-3.0-only",
      "AGPL-3.0-or-later",
      "LicenseRef-Custom",
    ]),
    path: repositoryPath,
  }),
  compatibility: z.strictObject({
    testedAmbleVersions: z
      .array(displayText(60).regex(/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/u))
      .min(1)
      .max(10)
      .refine(unique),
    platforms: z.array(z.enum(extensionPlatforms)).min(1).max(5).refine(unique),
    evidence: repositoryPath,
  }),
  permissions: z.array(displayText(200)).max(20).refine(unique),
  installation: repositoryPath,
  security: repositoryPath,
  screenshots: z
    .array(repositoryPath.regex(/\.(png|jpg|jpeg|webp)$/u))
    .max(6)
    .refine(unique),
  status: z.enum(["listed", "withdrawn"]),
});

const registrySchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    revision: z.number().int().positive().refine(Number.isSafeInteger),
    extensions: z.array(extensionSchema).max(200),
  })
  .refine((registry) =>
    registry.extensions.every(
      (entry, index, entries) => index === 0 || entries[index - 1].id < entry.id,
    ),
  );

export type ExtensionListing = z.infer<typeof extensionSchema>;
export type ExtensionRegistry = z.infer<typeof registrySchema>;
export type ExtensionPlatform = ExtensionListing["compatibility"]["platforms"][number];

export function parseExtensionRegistry(value: unknown): ExtensionRegistry {
  return registrySchema.parse(value);
}

export function filterExtensions(
  registry: ExtensionRegistry | null,
  query: string,
  platform: ExtensionPlatform | "all",
): ExtensionListing[] {
  const search = query.trim().toLocaleLowerCase();
  if (!registry) return [];
  return registry.extensions.filter((entry) => {
    const platformMatches = platform === "all" || entry.compatibility.platforms.includes(platform);
    const text = [entry.id, entry.name, entry.summary, entry.author, entry.license.id]
      .join(" ")
      .toLocaleLowerCase();
    return entry.status === "listed" && platformMatches && text.includes(search);
  });
}

/** Registry file paths are repository-root relative, including monorepo entries. */
export function extensionFileUrl(entry: ExtensionListing, path: string): string {
  return `${entry.repository}/blob/${entry.commit}/${path}`;
}

export function extensionSourceUrl(entry: ExtensionListing): string {
  const root = `${entry.repository}/tree/${entry.commit}`;
  return entry.directory === "." ? root : `${root}/${entry.directory}`;
}
