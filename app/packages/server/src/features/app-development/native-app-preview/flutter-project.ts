import path from "node:path";
import { lstat, realpath } from "node:fs/promises";
import { parseDocument } from "yaml";
import {
  readBoundedExplorerFile,
  resolveExplorerFilePath,
} from "../../../server/file-explorer/service.js";

export interface FlutterContext {
  root: string;
  signal: AbortSignal;
  authorize(): boolean;
}
export interface FlutterProject {
  name: string;
  platforms: Array<"android" | "ios">;
  assets: string[];
  pubspec: string;
}
export function assertFlutterAuthority(input: Pick<FlutterContext, "signal" | "authorize">): void {
  if (input.signal.aborted || !input.authorize()) throw new Error("NATIVE_TARGET_DENIED");
}
export function flutterContained(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`);
}

/** Read through the existing project gateway; links and changed canonical paths are not metadata. */
export async function readFlutterFile(
  input: FlutterContext,
  relativePath: string,
  maxBytes = 256 * 1024,
): Promise<string | null> {
  assertFlutterAuthority(input);
  const canonicalRoot = await realpath(input.root);
  assertFlutterAuthority(input);
  const named = path.resolve(canonicalRoot, relativePath);
  if (!flutterContained(canonicalRoot, named)) throw new Error("NATIVE_TARGET_DENIED");
  try {
    const admitted = await resolveExplorerFilePath({ root: canonicalRoot, relativePath });
    assertFlutterAuthority(input);
    const [metadata, canonical] = await Promise.all([lstat(admitted), realpath(admitted)]);
    assertFlutterAuthority(input);
    if (!metadata.isFile() || metadata.isSymbolicLink() || canonical !== named)
      throw new Error("NATIVE_TARGET_DENIED");
    const bytes = await readBoundedExplorerFile({ root: canonicalRoot, relativePath }, maxBytes);
    assertFlutterAuthority(input);
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    assertFlutterAuthority(input);
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
function assetPath(value: unknown): string | undefined {
  if (
    typeof value !== "string" ||
    value.length > 512 ||
    value.includes("\\") ||
    value.includes(":") ||
    Array.from(value).some((character) => character.charCodeAt(0) < 32)
  )
    return undefined;
  if (value.startsWith("/") || value.split("/").some((part) => part === ".." || part === "."))
    return undefined;
  return value;
}
/** No SDK executable or project hook runs during framework discovery. */
export async function inspectFlutterProject(input: FlutterContext): Promise<FlutterProject | null> {
  const pubspec = await readFlutterFile(input, "pubspec.yaml");
  if (pubspec === null) return null;
  const document = parseDocument(pubspec, { uniqueKeys: true });
  if (document.errors.length) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  const metadata = record(document.toJS({ maxAliasCount: 0 }));
  const dependencies = record(metadata?.dependencies);
  if (record(dependencies?.flutter)?.sdk !== "flutter") return null;
  const flutter = record(metadata?.flutter);
  if (
    flutter?.plugin ||
    typeof metadata?.name !== "string" ||
    !/^[a-z][a-z0-9_]{0,99}$/u.test(metadata.name)
  )
    return null;
  if ((await readFlutterFile(input, "lib/main.dart")) === null) return null;
  const assets = declaredAssets(flutter);
  const platforms: FlutterProject["platforms"] = [];
  if ((await readFlutterFile(input, "android/app/src/main/AndroidManifest.xml")) !== null)
    platforms.push("android");
  if ((await readFlutterFile(input, "ios/Runner/Info.plist")) !== null) platforms.push("ios");
  assertFlutterAuthority(input);
  return { name: metadata.name, platforms, assets, pubspec };
}
function declaredAssets(flutter: Record<string, unknown> | undefined): string[] {
  const assets = new Set<string>();
  const entries = Array.isArray(flutter?.assets) ? flutter.assets : [];
  if (entries.length > 128) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  for (const entry of entries) {
    const value = assetPath(typeof entry === "string" ? entry : record(entry)?.path);
    if (!value) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
    assets.add(value);
  }
  for (const value of declaredFonts(flutter)) assets.add(value);
  return [...assets];
}
function declaredFonts(flutter: Record<string, unknown> | undefined): string[] {
  const assets: string[] = [];
  const fonts = Array.isArray(flutter?.fonts) ? flutter.fonts : [];
  if (fonts.length > 64) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
  for (const family of fonts) {
    const definitions = record(family)?.fonts;
    if (!Array.isArray(definitions) || definitions.length > 32)
      throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
    for (const font of definitions) {
      const value = assetPath(record(font)?.asset);
      if (!value) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
      assets.push(value);
    }
  }
  return assets;
}
