import { randomUUID } from "node:crypto";
import { lstat, readdir, rm } from "node:fs/promises";
import path from "node:path";
import {
  NativeArtifactExportInspectionSchema,
  type NativeArtifactExportRequirement,
} from "@getpaseo/protocol/native-artifact-export";
import { extractVerifiedArchive } from "../../agent-tools/tool-runtime/index.js";
import {
  assertExportAuthority,
  fail,
  hash,
  inspectExportArtifact,
  type IosArtifactExportPort,
  type IosArtifactExportStoragePort,
  type ResolvedIosArtifactExportContext,
  type ResolvedIosArtifactExportStorage,
} from "../../native-builds/native-artifact-export/index.js";
import type { StoreReleaseEnvironment } from "./inspect.js";
import { resolveFastlane } from "./fastlane-toolchain.js";
import { assertNoProjectLane } from "./fastlane-safety.js";
import { buildIosBuildCommand } from "./commands.js";

export interface IosArtifactExportRunInput {
  executable: string;
  args: string[];
  cwd: string;
  env: Record<string, string | undefined>;
  signal: AbortSignal;
  timeoutMs: number;
}
export type IosArtifactExportRunner = (
  input: IosArtifactExportRunInput,
) => Promise<{ exitCode: number; stdout: string; stderr: string }>;
const safeVersion = (raw: string, pattern: RegExp) => pattern.exec(raw)?.[1]?.slice(0, 100) ?? null;
const quoteXcode = (value: string) => {
  const unsafe = Array.from(value).some((character) => {
    const code = character.codePointAt(0)!;
    return code < 32 || code === 127 || "\"'`$".includes(character);
  });
  if (unsafe) fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
  return `"${value.replaceAll("\\", "\\\\")}"`;
};
interface ExportToolchain {
  xcodeVersion: string | null;
  buildVersion: string | null;
  fastlaneVersion: string | null;
}
async function validateExportProject(context: ResolvedIosArtifactExportContext): Promise<void> {
  if (
    context.verifiedSourceDigest !== context.sourceReceipt.digest ||
    JSON.stringify(context.scope.source) !== JSON.stringify(context.sourceReceipt.source) ||
    JSON.stringify(context.scope.target) !== JSON.stringify(context.sourceReceipt.target)
  )
    fail("NATIVE_EXPORT_SOURCE_CHANGED");
  const project = context.projectPath;
  if (
    !project ||
    path.isAbsolute(project) ||
    project.includes("\\") ||
    project.split("/").some((p) => !p || p === "." || p === "..") ||
    !/\.(?:xcodeproj|xcworkspace)$/u.test(project) ||
    context.selection.nativeTargetId !== context.scope.nativeTargetId
  )
    fail("NATIVE_EXPORT_TARGET_CHANGED");
  let current = context.workspace.root;
  for (const part of project.split("/")) {
    current = path.join(current, part);
    const info = await lstat(current);
    if (!info.isDirectory() || info.isSymbolicLink()) fail("NATIVE_EXPORT_TARGET_CHANGED");
  }
}
function applicationSettings(stdout: string, exitCode: number): Record<string, unknown> | null {
  const parsed: unknown = exitCode === 0 ? JSON.parse(stdout) : null;
  if (!Array.isArray(parsed)) return null;
  const applications = parsed.filter((entry: unknown) => {
    if (
      !entry ||
      typeof entry !== "object" ||
      !("buildSettings" in entry) ||
      !entry.buildSettings ||
      typeof entry.buildSettings !== "object"
    )
      return false;
    return (
      (entry.buildSettings as Record<string, unknown>).PRODUCT_TYPE ===
      "com.apple.product-type.application"
    );
  }) as { buildSettings: Record<string, unknown> }[];
  return applications.length === 1 ? applications[0]!.buildSettings : null;
}
function automaticSigningEvidence(
  values: Record<string, unknown> | null,
  identities: { exitCode: number; stdout: string },
  revision: string,
): string | null {
  const team = values?.DEVELOPMENT_TEAM;
  if (
    values?.CODE_SIGN_STYLE !== "Automatic" ||
    values.CODE_SIGNING_ALLOWED === "NO" ||
    typeof team !== "string" ||
    !/^[A-Z0-9]{1,20}$/u.test(team) ||
    identities.exitCode !== 0 ||
    !/\b[1-9][0-9]* valid identities found\b/u.test(identities.stdout) ||
    !identities.stdout.includes(`(${team})`)
  )
    return null;
  return hash(
    JSON.stringify({
      mode: "automatic",
      team,
      selection: revision,
      identities: hash(identities.stdout),
    }),
  );
}
function toolRequirement(
  id: "xcode" | "fastlane",
  ready: boolean,
  missing: () => boolean,
  recoveryId: NativeArtifactExportRequirement["recoveryId"],
): NativeArtifactExportRequirement {
  if (ready) return { id, status: "ready", code: null, recoveryId: null };
  return {
    id,
    status: missing() ? "missing" : "unknown",
    code: "NATIVE_EXPORT_UNAVAILABLE",
    recoveryId,
  };
}

export function createIosArtifactExportPort(options: {
  environment: StoreReleaseEnvironment;
  storage: IosArtifactExportStoragePort;
  runOwned: IosArtifactExportRunner;
}): IosArtifactExportPort {
  const environment = options.environment;
  const run = async (
    context: ResolvedIosArtifactExportContext,
    executable: string,
    args: string[],
    env: Record<string, string | undefined> = {},
    timeoutMs = 15_000,
  ) => {
    await assertExportAuthority(context);
    const result = await options.runOwned({
      executable,
      args,
      cwd: context.workspace.root,
      env: { ...environment.env, ...env },
      signal: context.signal,
      timeoutMs,
    });
    await assertExportAuthority(context);
    return result;
  };
  const signingEvidence = async (
    context: ResolvedIosArtifactExportContext,
  ): Promise<string | null> => {
    try {
      const probeOptions = (await options.storage.inspectionOptions?.(context)) ?? {
        args: [],
        env: {},
      };
      const settings = await run(
        context,
        "/usr/bin/xcodebuild",
        [
          context.projectPath.endsWith(".xcworkspace") ? "-workspace" : "-project",
          context.projectPath,
          "-scheme",
          context.selection.scheme,
          "-configuration",
          "Release",
          "-disableAutomaticPackageResolution",
          "-skipPackageUpdates",
          ...probeOptions.args,
          "-showBuildSettings",
          "-json",
        ],
        probeOptions.env,
      );
      const identities = await run(context, "/usr/bin/security", [
        "find-identity",
        "-v",
        "-p",
        "codesigning",
      ]);
      return automaticSigningEvidence(
        applicationSettings(settings.stdout, settings.exitCode),
        identities,
        context.selection.revision,
      );
    } catch {
      await assertExportAuthority(context);
      return null;
    }
  };
  const toolchainFacts = async (
    context: ResolvedIosArtifactExportContext,
    fastlane: ReturnType<typeof resolveFastlane>,
    mac: boolean,
  ) => {
    const toolchain: ExportToolchain = {
      xcodeVersion: null,
      buildVersion: null,
      fastlaneVersion: null,
    };
    if (!mac) return { toolchain, signing: null };
    try {
      const probe = await run(context, "/usr/bin/xcodebuild", ["-version"]);
      if (probe.exitCode === 0) {
        toolchain.xcodeVersion = safeVersion(probe.stdout, /^Xcode ([0-9.]+)$/mu);
        toolchain.buildVersion = safeVersion(probe.stdout, /^Build version ([A-Za-z0-9.]+)$/mu);
      }
    } catch {
      await assertExportAuthority(context);
    }
    try {
      const probe = await run(context, fastlane.command, ["--version"], fastlane.env);
      if (probe.exitCode === 0)
        toolchain.fastlaneVersion = safeVersion(probe.stdout, /\bfastlane ([0-9.]+)\b/u);
    } catch {
      await assertExportAuthority(context);
    }
    return { toolchain, signing: await signingEvidence(context) };
  };
  const facts = async (context: ResolvedIosArtifactExportContext) => {
    await assertExportAuthority(context);
    await validateExportProject(context);
    assertNoProjectLane(environment, context.workspace.root);
    const fastlane = resolveFastlane({
      ...environment,
      hostPlatform: environment.platform ?? process.platform,
    });
    const mac = (environment.platform ?? process.platform) === "darwin";
    const gathered = await toolchainFacts(context, fastlane, mac);
    const { xcodeVersion, buildVersion, fastlaneVersion } = gathered.toolchain;
    const requirements: NativeArtifactExportRequirement[] = [
      { id: "source", status: "ready", code: null, recoveryId: null },
      {
        id: "macos",
        status: mac ? "ready" : "unsupported",
        code: mac ? null : "NATIVE_EXPORT_UNAVAILABLE",
        recoveryId: mac ? null : "show-mac-toolchain-setup",
      },
      toolRequirement(
        "xcode",
        Boolean(xcodeVersion && buildVersion),
        () => !environment.exists("/usr/bin/xcodebuild"),
        "show-mac-toolchain-setup",
      ),
      toolRequirement(
        "fastlane",
        Boolean(fastlaneVersion),
        () => path.isAbsolute(fastlane.command) && !environment.exists(fastlane.command),
        "open-release-tools",
      ),
      { id: "native-target", status: "ready", code: null, recoveryId: null },
      // Automatic signing is attempted only in the explicit reviewed export. A profile is not
      // fabricated and its absence does not make Xcode automatic provisioning impossible.
      {
        id: "signing",
        status: gathered.signing ? "ready" : "unknown",
        code: gathered.signing ? null : "NATIVE_EXPORT_SIGNING_REQUIRED",
        recoveryId: gathered.signing ? null : "show-signing-setup",
      },
      await options.storage.inspect(context),
    ];
    const plan = {
      scope: context.scope,
      sourceDigest: context.verifiedSourceDigest,
      selection: context.selection,
      method: context.method,
      workspaceRevision: context.workspace.revision,
      projectPath: context.projectPath,
      toolchain: { xcodeVersion, buildVersion, fastlaneVersion },
      signingMode: "automatic",
      signingEvidence: gathered.signing,
    };
    return {
      fastlane,
      requirements,
      planDigest: hash(JSON.stringify(plan)),
      toolchain: { xcodeVersion, buildVersion, fastlaneVersion },
    };
  };
  const verifyArtifact = async (
    context: ResolvedIosArtifactExportContext,
    layout: ResolvedIosArtifactExportStorage,
    toolchain: ExportToolchain,
  ): ReturnType<IosArtifactExportPort["export"]> => {
    const before = await inspectExportArtifact(layout.outputRoot, "app.ipa", context.signal);
    const unpacked = path.join(layout.tmpRoot, `verify-${randomUUID()}`);
    try {
      await extractVerifiedArchive({
        archivePath: before.absolutePath,
        destination: unpacked,
        format: "zip",
        maxEntries: 100_000,
        maxExpandedBytes: 8 * 1024 ** 3,
        signal: context.signal,
      });
      const payload = path.join(unpacked, "Payload");
      const apps = (await readdir(payload, { withFileTypes: true })).filter(
        (entry) => entry.name.endsWith(".app") && entry.isDirectory() && !entry.isSymbolicLink(),
      );
      if (apps.length !== 1) fail("NATIVE_EXPORT_ARTIFACT_CHANGED");
      const app = path.join(payload, apps[0]!.name);
      const verified = await run(context, "/usr/bin/codesign", [
        "--verify",
        "--deep",
        "--strict",
        app,
      ]);
      if (verified.exitCode !== 0) fail("NATIVE_EXPORT_SIGNING_REQUIRED");
      const identity = await run(context, "/usr/bin/codesign", ["--display", "--verbose=2", app]);
      // A signed export needs an actual team identity; ad-hoc code signatures do not suffice.
      const teamId = /^TeamIdentifier=([A-Z0-9]{1,20})$/mu.exec(identity.stderr)?.[1];
      if (identity.exitCode !== 0 || !teamId) fail("NATIVE_EXPORT_SIGNING_REQUIRED");
      const after = await inspectExportArtifact(layout.outputRoot, "app.ipa", context.signal);
      await assertExportAuthority(context);
      if (before.revision !== after.revision || before.sha256 !== after.sha256)
        fail("NATIVE_EXPORT_ARTIFACT_CHANGED");
      if (!toolchain.xcodeVersion || !toolchain.buildVersion || !toolchain.fastlaneVersion)
        fail("NATIVE_EXPORT_UNAVAILABLE");
      context.observe?.({ step: "export", phase: "succeeded" });
      return {
        outputRoot: layout.outputRoot,
        relativePath: "app.ipa",
        fileName: "app.ipa",
        size: after.size,
        sha256: after.sha256,
        signing: { verified: true, teamId },
        toolchain: {
          xcodeVersion: toolchain.xcodeVersion,
          buildVersion: toolchain.buildVersion,
          fastlaneVersion: toolchain.fastlaneVersion,
        },
      };
    } finally {
      if (path.dirname(unpacked) !== layout.tmpRoot) fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
      await rm(unpacked, { recursive: true, force: true });
    }
  };
  return {
    async inspect(context) {
      const gathered = await facts(context);
      return NativeArtifactExportInspectionSchema.parse({
        scope: context.scope,
        intent: "ios-signed-export",
        sourceDigest: context.verifiedSourceDigest,
        selection: context.selection,
        method: context.method,
        requirements: gathered.requirements,
        reviewId: randomUUID(),
        planDigest: gathered.planDigest,
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        canExport: gathered.requirements.every(
          (r) =>
            r.status === "ready" ||
            r.status === "not-required" ||
            (r.id === "signing" && r.status === "unknown"),
        ),
      });
    },
    async export(context, input) {
      const gathered = await facts(context);
      if (
        gathered.planDigest !== input.review.planDigest ||
        !input.review.canExport ||
        Date.parse(input.review.expiresAt) <= Date.now()
      )
        fail("NATIVE_EXPORT_REVIEW_EXPIRED");
      const layout = await options.storage.prepare(context, input.operationId);
      if (layout.workspaceRoot !== context.workspace.root)
        fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
      if (layout.launcher?.workspaceRoot)
        assertNoProjectLane(environment, layout.launcher.workspaceRoot);
      const xcargs = [
        "-allowProvisioningUpdates",
        `SYMROOT=${quoteXcode(layout.symroot)}`,
        `OBJROOT=${quoteXcode(layout.objroot)}`,
        `-clonedSourcePackagesDirPath ${quoteXcode(layout.sourcePackagesPath)}`,
        `-resultBundlePath ${quoteXcode(layout.resultBundlePath)}`,
      ].join(" ");
      const command = buildIosBuildCommand({
        fastlaneCommand: gathered.fastlane.command,
        fastlaneEnv: gathered.fastlane.env,
        exportMethod: context.method,
        outputDirectory: layout.outputRoot,
        outputName: "app.ipa",
        archivePath: layout.archivePath,
        derivedDataPath: layout.derivedDataPath,
        projectPath: path.join(context.workspace.root, context.projectPath),
        scheme: context.selection.scheme,
        xcargs,
      });
      const env = {
        ...command.env,
        GYM_EXPORT_XCARGS: "-allowProvisioningUpdates",
        GYM_BUILDLOG_PATH: path.join(layout.cacheRoot, "gym-logs"),
        FASTLANE_OUTPUT_PATH: layout.outputRoot,
        TMPDIR: `${layout.tmpRoot}/`,
        TMP: layout.tmpRoot,
        TEMP: layout.tmpRoot,
        XDG_CACHE_HOME: layout.cacheRoot,
        CLANG_MODULE_CACHE_PATH: path.join(layout.cacheRoot, "clang"),
        SWIFT_MODULECACHE_PATH: path.join(layout.cacheRoot, "swift"),
        FASTLANE_SKIP_UPDATE_CHECK: "1",
        FASTLANE_OPT_OUT_USAGE: "1",
      };
      const launch = (args: string[]) =>
        run(
          context,
          layout.launcher?.executable ?? command.command,
          [
            ...(layout.launcher?.args ?? []),
            ...(layout.launcher ? [command.command] : []),
            ...args,
          ],
          env,
          30 * 60_000,
        );
      context.observe?.({ step: "archive", phase: "started" });
      const archived = await launch([...command.args, "skip_package_ipa:true"]);
      if (archived.exitCode !== 0) fail("NATIVE_EXPORT_FAILED");
      const archive = await lstat(layout.archivePath);
      if (!archive.isDirectory() || archive.isSymbolicLink())
        fail("NATIVE_EXPORT_ARTIFACT_CHANGED");
      context.observe?.({ step: "archive", phase: "succeeded" });
      context.observe?.({ step: "export", phase: "started" });
      const result = await launch([...command.args, "skip_build_archive:true"]);
      if (result.exitCode !== 0) fail("NATIVE_EXPORT_FAILED");
      return verifyArtifact(context, layout, gathered.toolchain);
    },
  };
}
