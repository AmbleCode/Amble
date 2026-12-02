import { execFile } from "node:child_process";
import { realpath, stat } from "node:fs/promises";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { ProjectAppLaunchProfileSchema } from "@getpaseo/protocol/host-settings";
import type { StreamResolvedAppLaunchDocument } from "@getpaseo/protocol/remote-desktop";
import type { ConfiguredStreamApp } from "./source-registry.js";

interface NativeLaunchTarget {
  executable: string;
  documentBundle?: string;
}

export interface ConfiguredDocumentLaunch {
  executable: string;
  args: string[];
  cwd: string;
  waitForExit?: true;
}

export function canLaunchConfiguredDocument(app: ConfiguredStreamApp): boolean {
  const target = app.targetRef.trim();
  return (
    ProjectAppLaunchProfileSchema.safeParse(app.projectLaunch).success &&
    app.kind !== "unity-project" &&
    isAbsolute(target) &&
    !hasControlCharacters(target) &&
    (process.platform !== "win32" || extname(target).toLowerCase() === ".exe") &&
    (process.platform === "darwin" || extname(target).toLowerCase() !== ".app") &&
    !/\.(?:bat|cmd|lnk|url|desktop)$/i.test(target)
  );
}

/**
 * Only the host owner's saved profile defines arguments; project data supplies
 * values for whole-argument placeholders. No tool name opts into an adapter.
 * No external application implementation is imported, installed or bundled.
 */
export async function resolveConfiguredDocumentLaunch(
  app: ConfiguredStreamApp,
  document: StreamResolvedAppLaunchDocument,
  isCurrent: () => boolean,
): Promise<ConfiguredDocumentLaunch> {
  try {
    return await resolveDocumentLaunch(app, document, isCurrent);
  } catch (error) {
    throw redactedLaunchError(error);
  }
}

async function resolveDocumentLaunch(
  app: ConfiguredStreamApp,
  document: StreamResolvedAppLaunchDocument,
  isCurrent: () => boolean,
): Promise<ConfiguredDocumentLaunch> {
  if (
    !canLaunchConfiguredDocument(app) ||
    !isAbsolute(document.projectRoot) ||
    !isAbsolute(document.absolutePath) ||
    hasControlCharacters(document.projectRoot + document.absolutePath) ||
    document.kind !== app.projectLaunch?.target
  )
    throw new Error("STREAM_UNAVAILABLE");
  if (!isCurrent()) throw new Error("STREAM_REVOKED");
  const target = app.targetRef.trim();
  const profile = ProjectAppLaunchProfileSchema.parse(app.projectLaunch);
  if (!acceptsDocumentExtension(document, profile.extensions))
    throw new Error("STREAM_UNAVAILABLE");
  const launchTarget = await resolveLaunchTarget(target, profile.arguments, isCurrent);
  const executableInfo = await stat(launchTarget.executable);
  const documentInfo = await stat(document.absolutePath);
  if (
    !executableInfo.isFile() ||
    (document.kind === "file" ? !documentInfo.isFile() : !documentInfo.isDirectory())
  )
    throw new Error("STREAM_UNAVAILABLE");
  // Recheck canonical identity after filesystem awaits. The daemon resolved
  // this exact regular file through its approved-project gateway before send.
  const root = await realpath(document.projectRoot);
  const file = await realpath(document.absolutePath);
  if (
    !samePath(root, document.projectRoot) ||
    !samePath(file, document.absolutePath) ||
    !documentWithinRoot(root, file, document.kind)
  )
    throw new Error("STREAM_UNAVAILABLE");
  if (!isCurrent()) throw new Error("STREAM_REVOKED");
  if (launchTarget.documentBundle)
    return {
      executable: launchTarget.executable,
      args: ["-a", launchTarget.documentBundle, file],
      cwd: root,
      waitForExit: true,
    };
  return {
    executable: launchTarget.executable,
    args: profile.arguments.map((argument) => substituteArgument(argument, root, file)),
    cwd: root,
  };
}

async function resolveLaunchTarget(
  target: string,
  arguments_: readonly string[],
  isCurrent: () => boolean,
): Promise<NativeLaunchTarget> {
  if (process.platform !== "darwin" || extname(target).toLowerCase() !== ".app")
    return { executable: target };
  // A generic file profile requests LaunchServices document delivery. Explicit
  // arguments retain the selected bundle's declared executable path.
  if (arguments_.length === 1 && arguments_[0] === "{file}") {
    const bundle = await realpath(target);
    if (!isAbsolute(bundle) || !(await stat(bundle)).isDirectory())
      throw new Error("STREAM_UNAVAILABLE");
    return { executable: "/usr/bin/open", documentBundle: bundle };
  }
  return { executable: await resolveBundleExecutable(target, isCurrent) };
}

async function resolveBundleExecutable(
  bundlePath: string,
  isCurrent: () => boolean,
): Promise<string> {
  const infoPath = join(bundlePath, "Contents", "Info.plist");
  if ((await stat(infoPath)).size > 128 * 1024) throw new Error("STREAM_UNAVAILABLE");
  if (!isCurrent()) throw new Error("STREAM_REVOKED");
  const name = await new Promise<string>((resolveName, reject) => {
    execFile(
      "/usr/bin/plutil",
      ["-extract", "CFBundleExecutable", "raw", "-o", "-", infoPath],
      { encoding: "utf8", timeout: 2000, maxBuffer: 1024, windowsHide: true, shell: false },
      (error, stdout) => {
        if (error) {
          reject(new Error("STREAM_UNAVAILABLE"));
          return;
        }
        resolveName(stdout.replace(/\r?\n$/, ""));
      },
    );
  });
  if (
    !name ||
    name.length > 255 ||
    /[\\/:]/.test(name) ||
    hasControlCharacters(name) ||
    name === "." ||
    name === ".."
  )
    throw new Error("STREAM_UNAVAILABLE");
  const bundle = await realpath(bundlePath);
  const executable = await realpath(join(bundlePath, "Contents", "MacOS", name));
  const insideBundle = relative(bundle, executable);
  if (
    !insideBundle ||
    insideBundle === ".." ||
    insideBundle.startsWith(`..${sep}`) ||
    isAbsolute(insideBundle)
  )
    throw new Error("STREAM_UNAVAILABLE");
  return executable;
}

function samePath(left: string, right: string): boolean {
  const a = resolve(left);
  const b = resolve(right);
  return process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function documentWithinRoot(root: string, file: string, kind: "project" | "file"): boolean {
  if (kind === "project") return samePath(root, file);
  const withinRoot = relative(root, file);
  return (
    !!withinRoot &&
    withinRoot !== ".." &&
    !withinRoot.startsWith(`..${sep}`) &&
    !isAbsolute(withinRoot)
  );
}

function substituteArgument(argument: string, root: string, file: string): string {
  if (argument === "{project}") return root;
  if (argument === "{file}") return file;
  return argument;
}

function acceptsDocumentExtension(
  document: StreamResolvedAppLaunchDocument,
  extensions: readonly string[] | undefined,
): boolean {
  if (document.kind !== "file" || !extensions?.length) return true;
  return extensions.some(
    (extension) => extension.toLowerCase() === extname(document.absolutePath).toLowerCase(),
  );
}

function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => character.charCodeAt(0) < 32);
}

/** Do not retain OS error causes: they can expose private host paths. */
function redactedLaunchError(error: unknown): Error {
  return new Error(
    error instanceof Error && error.message === "STREAM_REVOKED"
      ? "STREAM_REVOKED"
      : "STREAM_UNAVAILABLE",
  );
}
