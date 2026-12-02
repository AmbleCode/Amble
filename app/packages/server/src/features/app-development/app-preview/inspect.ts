import { open, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { resolvePaseoConfigPath } from "../../../utils/paseo-config-file.js";
import {
  hasProjectConfigFile,
  PROJECT_CONFIG_FILE_NAMES,
} from "../../knowledge-and-memory/project-config-files/index.js";
import {
  inspectNativeProjectStructure,
  type NativeProjectStructure,
} from "../native-app-preview/index.js";
import { planPreviewService, isServicePort, type PreviewLaunchPlan } from "./launch.js";
import {
  classifyPreview,
  PackageMetadataSchema,
  type PreviewClassification,
} from "./classification.js";
import {
  READINESS_MARKERS,
  detectProjectReadiness,
  decideReadinessApply,
  type ProjectReadinessReport,
} from "./readiness.js";

const MAX_METADATA_BYTES = 128 * 1024;
const MAX_READINESS_FILE_BYTES = 64 * 1024;
const MARKERS = [
  ...new Set([
    ...READINESS_MARKERS,
    ...PROJECT_CONFIG_FILE_NAMES,
    "pnpm-lock.yaml",
    "yarn.lock",
    "bun.lock",
    "bun.lockb",
    "pubspec.yaml",
    "web/index.html",
    "lib/main.dart",
    "build/web/index.html",
    "Podfile",
    "ios/Podfile",
    "settings.gradle",
    "settings.gradle.kts",
    "android/settings.gradle",
    "android/settings.gradle.kts",
    "index.html",
    "dist/index.html",
    "build/index.html",
    "out/index.html",
    "www/index.html",
    "public/index.html",
    ".output/public/index.html",
    "dist/landing/index.html",
    "build/landing/index.html",
    "src/landing/index.html",
  ]),
];

export class PreviewInspectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PreviewInspectionError";
  }
}

export interface PreviewInspection extends PreviewClassification {
  rootPath: string;
  /** Native targets discovered without evaluating project build files. */
  nativeProject: NativeProjectStructure;
  /** Detailed, no-AI heuristic readiness assessment of the same directory. */
  readiness: ProjectReadinessReport;
}

export async function resolveProjectFile(root: string, name: string): Promise<string | null> {
  try {
    const target = await realpath(path.join(root, name));
    const relative = path.relative(root, target);
    if (path.isAbsolute(relative) || relative === ".." || relative.startsWith(`..${path.sep}`)) {
      throw new PreviewInspectionError(`Preview metadata escapes the project: ${name}`);
    }
    return (await stat(target)).isFile() ? target : null;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

/** Bounded UTF-8 read; truncation keeps detection working on oversized configs. */
async function readBoundedText(filePath: string, maxBytes: number): Promise<string> {
  const handle = await open(filePath, "r");
  try {
    const buffer = Buffer.alloc(maxBytes + 1);
    let length = 0;
    while (length < buffer.length) {
      const result = await handle.read(buffer, length, buffer.length - length, length);
      if (result.bytesRead === 0) break;
      length += result.bytesRead;
    }
    return buffer.subarray(0, Math.min(length, maxBytes)).toString("utf8");
  } finally {
    await handle.close();
  }
}

/** Local metadata inspection only: no configuration writes, provider calls or process launches. */
async function readPreviewFacts(directory: string) {
  const rootPath = await realpath(directory);
  if (!(await stat(rootPath)).isDirectory())
    throw new PreviewInspectionError("Expected a project directory");
  const packagePath = await resolveProjectFile(rootPath, "package.json");
  let metadata = PackageMetadataSchema.parse({});
  if (packagePath) {
    const handle = await open(packagePath, "r");
    try {
      const buffer = Buffer.alloc(MAX_METADATA_BYTES + 1);
      let length = 0;
      while (length < buffer.length) {
        const result = await handle.read(buffer, length, buffer.length - length, length);
        if (result.bytesRead === 0) break;
        length += result.bytesRead;
      }
      if (length > MAX_METADATA_BYTES)
        throw new PreviewInspectionError("package.json exceeds 128 KiB");
      metadata = PackageMetadataSchema.parse(
        JSON.parse(buffer.subarray(0, length).toString("utf8")),
      );
    } finally {
      await handle.close();
    }
  }
  const files = new Set<string>();
  for (const marker of MARKERS) {
    if (await resolveProjectFile(rootPath, marker)) files.add(marker);
  }
  // Resolve even during inspection so a conflicting legacy config warns once.
  resolvePaseoConfigPath(rootPath);
  const nativeProject = await inspectNativeProjectStructure(rootPath, {
    detectApplePlatforms: true,
  });
  if (nativeProject.targets.some((target) => target.platform === "android")) {
    files.add("native/android-project");
  }
  if (
    nativeProject.targets.some(
      (target) => target.platform === "ios" || target.platform === "watchos",
    )
  ) {
    files.add("native/ios-project");
  }
  const fileContents: Record<string, string> = {};
  for (const marker of READINESS_MARKERS) {
    const filePath = await resolveProjectFile(rootPath, marker);
    if (!filePath) continue;
    try {
      fileContents[marker] = await readBoundedText(filePath, MAX_READINESS_FILE_BYTES);
    } catch (error) {
      if (error instanceof PreviewInspectionError) throw error;
      // Unreadable but present configs must not fail inspection; detection degrades to markers.
    }
  }
  return { rootPath, metadata, files, fileContents, nativeProject };
}

export async function inspectPreview(directory: string): Promise<PreviewInspection> {
  const { rootPath, metadata, files, fileContents, nativeProject } =
    await readPreviewFacts(directory);
  const readiness = detectProjectReadiness({
    packageJson: metadata,
    files,
    fileContents,
  });
  return {
    rootPath,
    ...classifyPreview({ metadata, files }),
    readiness,
    nativeProject,
  };
}

export async function inspectProjectReadiness(directory: string): Promise<ProjectReadinessReport> {
  const { metadata, files, fileContents } = await readPreviewFacts(directory);
  return detectProjectReadiness({ packageJson: metadata, files, fileContents });
}

export async function inspectPreviewLaunch(
  directory: string,
  port: number,
): Promise<PreviewLaunchPlan> {
  if (!isServicePort(port)) {
    throw new RangeError("Preview port must be an integer between 1 and 65535");
  }
  const { metadata, files, fileContents } = await readPreviewFacts(directory);
  const preview = classifyPreview({ metadata, files });
  if (!preview.hasPaseoConfig) {
    const readiness = detectProjectReadiness(
      { packageJson: metadata, files, fileContents },
      { fallbackPort: port },
    );
    const decision = decideReadinessApply(readiness);
    if (decision.status === "apply") {
      return { status: "ready", scripts: decision.scripts };
    }
    if (decision.status === "propose") {
      // The heuristic found a plausible but unconfirmed launch plan. Surface the
      // reason instead of silently proposing a port the dev server may ignore.
      return { status: "manual", reason: `${decision.reason}. ${readiness.manualSteps.join(" ")}` };
    }
  }
  const command = preview.script ? (metadata.scripts?.[preview.script] ?? null) : null;
  return planPreviewService({ preview, command, port, scripts: metadata.scripts });
}

/** Explicit local setup only. Exclusive creation preserves even concurrently created configs. */
export async function configurePreview(
  directory: string,
  port: number,
): Promise<{ configPath: string }> {
  const root = await realpath(directory);
  const plan = await inspectPreviewLaunch(root, port);
  if (plan.status !== "ready") throw new PreviewInspectionError(plan.reason);
  const configPath = resolvePaseoConfigPath(root);
  const handle = await open(configPath, "wx", 0o600);
  try {
    await handle.writeFile(`${JSON.stringify({ scripts: plan.scripts }, null, 2)}\n`, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  return { configPath };
}

export interface PrepareProjectReadinessResult {
  report: ProjectReadinessReport;
  applied: boolean;
  configPath: string | null;
  decision: ReturnType<typeof decideReadinessApply>;
}

/**
 * Heuristic, no-AI preparation for the add-project flow. Runs the readiness
 * detector and writes a `paseo.json` only when every critical finding is
 * high-confidence and the project has no existing config. The user's source is
 * never modified; uncertainty is returned for confirmation instead of applied.
 */
export async function prepareProjectReadiness(
  directory: string,
): Promise<PrepareProjectReadinessResult> {
  const { rootPath, metadata, files, fileContents } = await readPreviewFacts(directory);
  const report = detectProjectReadiness({ packageJson: metadata, files, fileContents });
  if (hasProjectConfigFile(files)) {
    return {
      report,
      applied: false,
      configPath: null,
      decision: {
        status: "manual",
        reasons: [
          "an existing amble.json, lyre.json or paseo.json is preserved and never overwritten",
        ],
      },
    };
  }
  const decision = decideReadinessApply(report);
  if (decision.status !== "apply") {
    return { report, applied: false, configPath: null, decision };
  }
  const configPath = resolvePaseoConfigPath(rootPath);
  try {
    const handle = await open(configPath, "wx", 0o600);
    try {
      await handle.writeFile(`${JSON.stringify({ scripts: decision.scripts }, null, 2)}\n`, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") {
      return { report, applied: false, configPath: null, decision };
    }
    throw error;
  }
  return { report, applied: true, configPath, decision };
}
