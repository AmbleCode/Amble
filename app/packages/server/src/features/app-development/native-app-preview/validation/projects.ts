import { readFile } from "node:fs/promises";
import { z } from "zod";
import { VALIDATION_STAGES } from "./matrix.js";

const ALLOWED_LICENSES = ["MIT", "Apache-2.0", "BSD-3-Clause", "BSD-2-Clause", "ISC"] as const;

const ExpectedSchema = z
  .object({
    outcome: z.enum(["passes", "refused", "fails"]),
    stage: z.enum(VALIDATION_STAGES).optional(),
    reason: z.string().min(10),
  })
  .strict()
  .refine(
    (value) => value.outcome === "passes" || value.stage !== undefined,
    "a stop needs its stage",
  );

const ProjectSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,63}$/u),
    name: z.string().min(1),
    url: z.string().regex(/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u),
    sha: z.string().regex(/^[0-9a-f]{40}$/u),
    license: z.enum(ALLOWED_LICENSES),
    subdir: z
      .string()
      .min(1)
      .refine(
        (value) => value === "." || (!value.startsWith("/") && !value.split("/").includes("..")),
        "subdir must stay inside the clone",
      ),
    platforms: z.array(z.enum(["android", "ios"])).min(1),
    categories: z.array(z.string().min(1)).min(1),
    install: z.enum(["node", "yarn-workspace-root"]).optional(),
    pinNote: z.string().min(10).optional(),
    /** The outcome the release check expects per platform; absent until it has been observed. */
    expected: z
      .object({ android: ExpectedSchema.optional(), ios: ExpectedSchema.optional() })
      .strict()
      .optional(),
    /** Part of the permanent release check (a small, stable, pinned set). */
    releaseCheck: z.boolean().optional(),
    why: z.string().min(10),
  })
  .strict();

const ManifestSchema = z
  .object({
    $comment: z.string().optional(),
    schemaVersion: z.literal(1),
    verifiedAt: z.string(),
    projects: z.array(ProjectSchema).min(1),
    skipped: z.array(z.object({ url: z.string(), reason: z.string().min(10) }).strict()),
  })
  .strict()
  .superRefine((manifest, context) => {
    const ids = new Set<string>();
    for (const project of manifest.projects) {
      if (ids.has(project.id)) {
        context.addIssue({ code: "custom", message: `duplicate project id ${project.id}` });
      }
      ids.add(project.id);
    }
  });

export type ValidationProject = z.infer<typeof ProjectSchema>;
export type ValidationManifest = z.infer<typeof ManifestSchema>;

export function parseManifest(text: string): ValidationManifest {
  return ManifestSchema.parse(JSON.parse(text));
}

export async function loadManifest(file: string): Promise<ValidationManifest> {
  return parseManifest(await readFile(file, "utf8"));
}

export function selectProjects(
  manifest: ValidationManifest,
  filter: { ids?: string[]; platform?: "android" | "ios" },
): ValidationProject[] {
  const unknown = (filter.ids ?? []).filter(
    (id) => !manifest.projects.some((project) => project.id === id),
  );
  if (unknown.length > 0) throw new Error(`Unknown project id: ${unknown.join(", ")}`);
  return manifest.projects.filter(
    (project) =>
      (!filter.ids || filter.ids.includes(project.id)) &&
      (!filter.platform || project.platforms.includes(filter.platform)),
  );
}
