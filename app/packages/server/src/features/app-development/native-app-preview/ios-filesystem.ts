import { lstat, opendir, realpath } from "node:fs/promises";
import path from "node:path";
import {
  readBoundedExplorerFile,
  resolveExplorerFilePath,
} from "../../../server/file-explorer/service.js";
import { resolveNativeArtifactLocation } from "./artifact-path.js";
import type { IosSelectionFileGateway } from "./ios-selection.js";
import type { IosPreviewPathGateway } from "./ios-adapter.js";

const MAX_ENTRIES = 256;

function relative(root: string, candidate: string): string {
  if (!path.isAbsolute(candidate)) throw new Error("NATIVE_TARGET_DENIED");
  const value = path.relative(root, candidate);
  if (
    path.isAbsolute(value) ||
    value === ".." ||
    value.startsWith(`..${path.sep}`) ||
    value.includes("\0")
  )
    throw new Error("NATIVE_TARGET_DENIED");
  return value || ".";
}

async function entries(root: string, directory: string): Promise<string[]> {
  const resolved = await resolveExplorerFilePath({ root, relativePath: relative(root, directory) });
  let handle: Awaited<ReturnType<typeof opendir>>;
  try {
    handle = await opendir(resolved);
  } catch (error) {
    // A container without xcshareddata/xcschemes has no shared schemes. Every other
    // failure (escape, access denied, not a directory, truncation) is still a failure.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const output: string[] = [];
  let seen = 0;
  for await (const entry of handle) {
    if (++seen > MAX_ENTRIES) throw new Error("NATIVE_IOS_SELECTION_INVALID");
    if (!entry.isSymbolicLink()) output.push(entry.name);
  }
  return output.sort();
}

function hasControlCharacter(value: string): boolean {
  for (const character of value) if (character.codePointAt(0)! <= 0x1f) return true;
  return false;
}

async function listWorkspaceReferences(
  projectRoot: string,
  containerPath: string,
  container: string,
  readWorkspace: () => Promise<string>,
): Promise<string[]> {
  const xml = await readWorkspace();
  if (/<!DOCTYPE|<!ENTITY|&/u.test(xml)) throw new Error("NATIVE_IOS_SELECTION_INVALID");
  const result = [containerPath];
  const groups = [path.dirname(container)];
  const clean = xml.replace(/<!--[\s\S]*?-->/gu, "");
  for (const match of clean.matchAll(/<\/?(?:Group|FileRef)\b[^>]*>/gu)) {
    const tag = match[0];
    if (tag.startsWith("</Group")) {
      if (groups.length < 2) throw new Error("NATIVE_IOS_SELECTION_INVALID");
      groups.pop();
      continue;
    }
    if (tag.startsWith("</")) continue;
    const location = /\blocation\s*=\s*(["'])(.*?)\1/u.exec(tag)?.[2];
    if (!location?.startsWith("group:") || groups.length > 16)
      throw new Error("NATIVE_IOS_SELECTION_INVALID");
    const value = location.slice(6);
    if (path.isAbsolute(value) || hasControlCharacter(value))
      throw new Error("NATIVE_TARGET_DENIED");
    const destination = path.resolve(groups.at(-1)!, value);
    const scoped = relative(projectRoot, destination);
    await resolveExplorerFilePath({ root: projectRoot, relativePath: scoped });
    if (tag.startsWith("<Group") && !tag.endsWith("/>")) groups.push(destination);
    if (
      tag.startsWith("<FileRef") &&
      destination.endsWith(".xcodeproj") &&
      !result.includes(scoped)
    )
      result.push(scoped);
    if (result.length > 64) throw new Error("NATIVE_IOS_SELECTION_INVALID");
  }
  if (groups.length !== 1) throw new Error("NATIVE_IOS_SELECTION_INVALID");
  return result;
}

export function createSystemIosSelectionGateway(authorize: () => boolean): IosSelectionFileGateway {
  return {
    async listContainers(projectRoot, containerPath) {
      if (!authorize()) throw new Error("NATIVE_TARGET_DENIED");
      const container = path.resolve(projectRoot, containerPath);
      await resolveExplorerFilePath({
        root: projectRoot,
        relativePath: relative(projectRoot, container),
      });
      if (!containerPath.endsWith(".xcworkspace")) return [containerPath];
      const result = await listWorkspaceReferences(
        projectRoot,
        containerPath,
        container,
        async () =>
          new TextDecoder("utf-8", { fatal: true }).decode(
            await readBoundedExplorerFile(
              {
                root: projectRoot,
                relativePath: path.join(containerPath, "contents.xcworkspacedata"),
              },
              256 * 1024,
            ),
          ),
      );
      if (!authorize()) throw new Error("NATIVE_TARGET_DENIED");
      return result;
    },
    async list(projectRoot, relativeDirectory) {
      if (!authorize()) throw new Error("NATIVE_TARGET_DENIED");
      return entries(projectRoot, path.resolve(projectRoot, relativeDirectory));
    },
    async read(projectRoot, relativePath, maxBytes) {
      if (!authorize()) throw new Error("NATIVE_TARGET_DENIED");
      return new TextDecoder("utf-8", { fatal: true }).decode(
        await readBoundedExplorerFile({ root: projectRoot, relativePath }, maxBytes),
      );
    },
  };
}

export function createSystemIosPathGateway(
  authorize: () => boolean,
  managedRoot?: string,
): IosPreviewPathGateway {
  return {
    async validateSourceTarget(projectRoot, targetPath) {
      if (!authorize()) throw new Error("NATIVE_TARGET_DENIED");
      const root = await realpath(projectRoot);
      const resolved = await realpath(targetPath);
      if (relative(root, resolved) === ".") return;
      if (relative(root, resolved).startsWith("..")) throw new Error("NATIVE_TARGET_DENIED");
    },
    async validateArtifactRoot(projectRoot, artifactRoot) {
      if (!authorize()) throw new Error("NATIVE_TARGET_DENIED");
      const source = await realpath(projectRoot);
      const artifact = await realpath(artifactRoot);
      if (managedRoot) await resolveNativeArtifactLocation(managedRoot, artifact);
      const relativeArtifact = path.relative(source, artifact);
      if (
        source === artifact ||
        (!path.isAbsolute(relativeArtifact) &&
          relativeArtifact !== ".." &&
          !relativeArtifact.startsWith(`..${path.sep}`))
      )
        throw new Error("NATIVE_TARGET_DENIED");
    },
    async resolveArtifactLocation(artifactRoot, appPath) {
      if (!authorize()) throw new Error("NATIVE_TARGET_DENIED");
      const result = await resolveNativeArtifactLocation(artifactRoot, appPath);
      if (!authorize()) throw new Error("NATIVE_TARGET_DENIED");
      return result;
    },
    async validateArtifact(artifactRoot, appPath) {
      if (!authorize()) throw new Error("NATIVE_TARGET_DENIED");
      const resolved = await resolveNativeArtifactLocation(artifactRoot, appPath);
      const metadata = await lstat(resolved);
      if (!metadata.isDirectory() || metadata.isSymbolicLink())
        throw new Error("NATIVE_TARGET_DENIED");
    },
  };
}
