// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  PluginCategorySchema,
  PluginIdSchema,
  PluginRequirementsSchema,
} from "@getpaseo/protocol/messages";
import { validatePluginRequirements } from "@getpaseo/protocol/plugin-requirements";
import { PLUGIN_MANIFEST_FILENAMES } from "./manifest-names.js";

const PluginBuildCommandSchema = z
  .array(z.string().refine((argument) => argument.trim().length > 0))
  .min(1);
// Manifest asset paths use forward slashes and stay inside the plugin package.
const PluginAssetPathSchema = z
  .string()
  .min(1)
  .refine(
    (value) =>
      value === value.trim() &&
      !value.startsWith("/") &&
      !/[\\:?#\p{Cc}]/u.test(value) &&
      !value.split("/").includes("..") &&
      !value.endsWith("/") &&
      value.split("/").at(-1) !== ".",
    "Expected a relative file path inside the plugin package",
  );
const PluginManifestSchema = z.object({
  id: PluginIdSchema,
  category: PluginCategorySchema.default("plugin"),
  name: z.string().trim().min(1).optional(),
  description: z.string().trim().min(1).optional(),
  icon: PluginAssetPathSchema.refine(
    (value) => /\.png$/i.test(value),
    "Expected a relative path to a PNG",
  ).optional(),
  media: z.array(z.union([PluginAssetPathSchema, z.url({ protocol: /^https$/ })])).optional(),
  // COMPAT(extensionDemo): additive local metadata; older hosts strip unknown fields.
  // Catalog clients validate their own bounded copy; this is never an execution grant.
  demo: z
    .strictObject({
      title: z.string().trim().min(1).max(120),
      summary: z.string().trim().min(1).max(600),
      recordedVersion: z.string().trim().min(1).max(64).optional(),
      steps: z.array(z.string().trim().min(1).max(500)).max(8),
      images: z
        .array(
          z.strictObject({
            src: PluginAssetPathSchema.max(200).refine(
              (value) =>
                /^[a-z0-9][a-z0-9._/-]*\.(png|jpg|webp)$/u.test(value) && !value.includes(".."),
              "Expected a local still image",
            ),
            alt: z.string().trim().min(1).max(240),
            caption: z.string().trim().min(1).max(240),
          }),
        )
        .min(1)
        .max(8),
      agentUses: z.array(z.string().trim().min(1).max(500)).max(12),
    })
    .optional(),
  // Unknown requirement keys are dropped with a warning in readPluginManifest.
  requirements: PluginRequirementsSchema.strip().optional(),
  build: z.array(PluginBuildCommandSchema).min(1).optional(),
  // Whole web interface the plugin serves from `editor-web/`. Declared, never granted: the desktop
  // asks the person to approve exactly these capabilities before the page loads.
  webApp: z
    .strictObject({
      isolated: z.boolean().optional(),
      scriptEval: z.boolean().optional(),
      midi: z.boolean().optional(),
    })
    .optional(),
});

const KNOWN_REQUIREMENT_KEYS = new Set(Object.keys(PluginRequirementsSchema.shape));

export type PluginManifest = z.infer<typeof PluginManifestSchema>;

export async function readPluginManifest(directory: string): Promise<PluginManifest> {
  let manifestPath = path.join(directory, PLUGIN_MANIFEST_FILENAMES[0]);
  let found = false;
  for (const name of PLUGIN_MANIFEST_FILENAMES) {
    const candidate = path.join(directory, name);
    if ((await stat(candidate).catch(() => null))?.isFile()) {
      manifestPath = candidate;
      found = true;
      break;
    }
  }
  if (!found) throw new Error(`Plugin manifest is missing: ${manifestPath}`);
  const raw: unknown = JSON.parse(await readFile(manifestPath, "utf8"));
  const rawRequirements =
    typeof raw === "object" && raw !== null ? Reflect.get(raw, "requirements") : undefined;
  if (
    typeof rawRequirements === "object" &&
    rawRequirements !== null &&
    !Array.isArray(rawRequirements)
  ) {
    const unknown = Object.keys(rawRequirements).filter((key) => !KNOWN_REQUIREMENT_KEYS.has(key));
    if (unknown.length > 0) {
      console.warn(
        `[Plugins] Manifest ${manifestPath} ignored unknown requirements keys: ${unknown.join(", ")}`,
      );
    }
  }
  const manifest = PluginManifestSchema.parse(raw);
  validatePluginRequirements(manifest.requirements);
  return manifest;
}
