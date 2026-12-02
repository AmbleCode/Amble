import { PROJECT_BRIEF_OWNERS } from "@getpaseo/protocol/lyre-wire-names";
import { z } from "zod";
import {
  type ReviewPolicySource,
  type ReviewPreview,
  type ReviewPreset,
} from "@getpaseo/protocol/project-review";
import { projectDataPaths } from "@getpaseo/protocol/project-data-folder";
import { ProjectReviewError, type ProjectReviewAccess } from "./contracts.js";
import { authorize, hash, loadPolicy, readText } from "./source.js";
const decisionsSchema = z.object({
  owner: z.enum(PROJECT_BRIEF_OWNERS),
  version: z.literal(1),
  recall: z.boolean(),
  decisions: z
    .array(
      z.object({
        id: z.string().max(100),
        title: z.string().max(120),
        text: z.string().max(4000),
        recall: z.boolean(),
        origin: z.object({ method: z.literal("explicit-save") }),
      }),
    )
    .max(40),
});
/** Memory brief: `.amble/` first, then a pre-rename `.lyre/` copy. */
async function readBrief(
  access: ProjectReviewAccess,
  policy: ReviewPolicySource,
  signal?: AbortSignal,
) {
  const [current, legacy] = projectDataPaths("project-brief.json");
  try {
    return await readText(access, current, policy, signal, 128 * 1024);
  } catch (error) {
    if (
      !(error instanceof ProjectReviewError) ||
      error.code !== "PROJECT_REVIEW_SOURCE_UNAVAILABLE"
    )
      throw error;
    return readText(access, legacy, policy, signal, 128 * 1024);
  }
}
async function referencedText(
  access: ProjectReviewAccess,
  preset: ReviewPreset,
  policy: ReviewPolicySource,
  signal?: AbortSignal,
) {
  const files: ReviewPreview["files"] = [];
  const sections = [preset.instructions];
  for (const file of new Set([...preset.instructionFiles, ...preset.documents])) {
    const raw = await readText(access, file, policy, signal, 12000);
    files.push({ path: file, revision: raw.revision });
    sections.push(`Reference: ${file} (${raw.revision.slice(0, 12)})\n${raw.text}`);
  }
  if (preset.decisions.length) {
    const raw = await readBrief(access, policy, signal);
    let brief: z.infer<typeof decisionsSchema>;
    try {
      brief = decisionsSchema.parse(JSON.parse(raw.text));
    } catch {
      throw new ProjectReviewError("PROJECT_REVIEW_DECISIONS_UNAVAILABLE");
    }
    if (!brief.recall) throw new ProjectReviewError("PROJECT_REVIEW_DECISIONS_UNAVAILABLE");
    for (const id of preset.decisions) {
      const decision = brief.decisions.find((entry) => entry.id === id && entry.recall);
      if (!decision) throw new ProjectReviewError("PROJECT_REVIEW_DECISIONS_UNAVAILABLE");
      sections.push(`Saved decision: ${decision.title} [${id}]\n${decision.text}`);
    }
    // Internal memory source is bound into the digest; it is never a file attachment.
    sections.push(`Decision source revision: ${raw.revision}`);
  }
  return { files, sections };
}
function scriptAvailability(
  script: { type: string } | undefined,
): ReviewPreview["checks"][number]["availability"] {
  if (!script) return "missing";
  return script.type === "script" ? "ready" : "unsupported";
}
export async function buildPreview(
  access: ProjectReviewAccess,
  source: "worktree" | "base",
  presetId: string,
  expectedRevision: string,
  signal?: AbortSignal,
): Promise<ReviewPreview> {
  const loaded = await loadPolicy(access, source, signal);
  if (loaded.policy.revision !== expectedRevision)
    throw new ProjectReviewError("PROJECT_REVIEW_SOURCE_CHANGED");
  const preset = loaded.document.presets.find((entry) => entry.id === presetId);
  if (!preset) throw new ProjectReviewError("PROJECT_REVIEW_PRESET_MISSING");
  const { files, sections } = await referencedText(access, preset, loaded.policy, signal);
  const scripts = await access.scripts();
  await authorize(access, signal);
  const checks: ReviewPreview["checks"] = preset.checks.map((check) => {
    const script = scripts.find((entry) => entry.name === check.scriptName);
    return {
      ...check,
      availability: scriptAvailability(script),
      definitionRevision: script?.revision ?? null,
    };
  });
  const label =
    source === "base"
      ? `Default remote base: ${loaded.policy.ref} @ ${loaded.policy.commit}`
      : "Current worktree policy (editable; not trusted base policy)";
  const text = [
    `Review preset: ${preset.title} v${preset.version}`,
    label,
    ...sections,
    "Verification checklist:",
    ...checks.map(
      (check) =>
        `${check.kind}: ${check.scriptName} (${check.availability}; execution and evidence required)`,
    ),
  ].join("\n\n");
  if (text.length > 32000) throw new ProjectReviewError("PROJECT_REVIEW_LIMIT");
  return {
    presetId,
    presetVersion: preset.version,
    policy: loaded.policy,
    text,
    files,
    checks,
    digest: hash(JSON.stringify({ policy: loaded.policy, text, files, checks })),
  };
}
