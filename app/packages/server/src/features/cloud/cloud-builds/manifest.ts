import { createHash } from "node:crypto";
import { z } from "zod";
import { CloudBuildError, CLOUD_BUILD_CODES } from "./errors.js";
import type { CloudBuildManifest } from "./types.js";
import { assertCloudBuildEgress, assertCloudRuntimeArguments } from "./egress.js";

export const CLOUD_BUILD_LIMITS = {
  files: 2048,
  fileBytes: 16 * 1024 * 1024,
  totalBytes: 128 * 1024 * 1024,
  reviews: 64,
  attempts: 256,
  reviewMs: 10 * 60 * 1000,
  uploads: 4,
} as const;
export const cloudBuildDigest = (bytes: string | Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
export const cloudBuildUuid = z.string().uuid();
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const PRIVATE_SEGMENT =
  /^(?:\.git|\.amble|\.amble|\.env.*|\.ssh|\.aws|\.npmrc|\.yarnrc(?:\.yml)?|\.netrc|id_rsa|id_ed25519|credentials(?:\.json)?|secrets?(?:\.json)?|service[-_]?account(?:\.json)?)$|\.(?:pem|key|p12|pfx|keystore|jks|mobileprovision|sqlite(?:3)?|db)$/i;
function hasControl(value: string): boolean {
  return Array.from(value).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
}
export function safeCloudBuildPath(name: string): boolean {
  return (
    name.length > 0 &&
    name.length <= 512 &&
    !/[\\:]/.test(name) &&
    !hasControl(name) &&
    name
      .split("/")
      .every((part) => part && part !== "." && part !== ".." && !PRIVATE_SEGMENT.test(part))
  );
}
const file = z
  .object({
    name: z.string().refine(safeCloudBuildPath),
    size: z.number().int().min(0).max(CLOUD_BUILD_LIMITS.fileBytes),
    sha256: sha,
  })
  .strict();
const manifestSchema = z
  .object({
    version: z.literal(1),
    projectKey: sha,
    releaseId: cloudBuildUuid,
    mode: z.enum(["server", "static"]),
    files: z.array(file).min(1).max(CLOUD_BUILD_LIMITS.files),
    spaFallback: z.boolean(),
    runtime: z
      .object({
        kind: z.literal("node"),
        entrypoint: z
          .string()
          .max(256)
          .regex(/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:js|mjs|cjs)$/)
          .refine(
            (name) =>
              safeCloudBuildPath(name) && !name.startsWith("-") && /\.(?:[cm]?js)$/.test(name),
          ),
        args: z
          .array(
            z
              .string()
              .max(256)
              .refine((arg) => !hasControl(arg)),
          )
          .max(16),
      })
      .strict()
      .optional(),
    database: z
      .object({
        kind: z.literal("postgres"),
        isolation: z.literal("app"),
        transport: z.literal("tls"),
      })
      .strict()
      .optional(),
  })
  .strict();
export function validateCloudBuildManifest(value: unknown): CloudBuildManifest {
  const parsed = manifestSchema.safeParse(value);
  if (!parsed.success) throw new CloudBuildError(CLOUD_BUILD_CODES.INVALID_INPUT);
  const manifest = parsed.data;
  const names = new Set(manifest.files.map((entry) => entry.name));
  const total = manifest.files.reduce((sum, entry) => sum + entry.size, 0);
  if (manifest.mode === "server" && total < 1)
    throw new CloudBuildError(CLOUD_BUILD_CODES.INVALID_INPUT);
  if (
    names.size !== manifest.files.length ||
    [...names].some((name) =>
      name
        .split("/")
        .slice(0, -1)
        .some((_, i, parts) => names.has(parts.slice(0, i + 1).join("/"))),
    ) ||
    (manifest.mode === "server"
      ? !manifest.runtime || !names.has(manifest.runtime.entrypoint) || manifest.spaFallback
      : !!manifest.runtime || !!manifest.database || !names.has("index.html"))
  )
    throw new CloudBuildError(CLOUD_BUILD_CODES.INVALID_INPUT);
  if (total > CLOUD_BUILD_LIMITS.totalBytes) throw new CloudBuildError(CLOUD_BUILD_CODES.CAPACITY);
  assertCloudBuildEgress(Buffer.from(JSON.stringify(manifest)));
  if (manifest.runtime) assertCloudRuntimeArguments(manifest.runtime.args);
  manifest.files.sort((a, b) => {
    if (a.name < b.name) return -1;
    if (a.name > b.name) return 1;
    return 0;
  });
  return manifest;
}
export function cloudBuildManifestHash(value: CloudBuildManifest): string {
  return cloudBuildDigest(JSON.stringify(validateCloudBuildManifest(value)));
}
