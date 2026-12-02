import path from "node:path";
import type { AndroidSelectionFilesystem, AndroidSelection } from "./android-selection.js";

export const WEAR_PROFILES = [
  { id: "wearos_small_round", label: "Small round" },
  { id: "wearos_large_round", label: "Large round" },
  { id: "wearos_square", label: "Square" },
] as const;
export interface InstalledWearImage {
  platformId: string;
  abi: "x86_64" | "arm64-v8a";
}
export interface WearAvdImage extends InstalledWearImage {
  deviceProfile: (typeof WEAR_PROFILES)[number]["id"];
}
const MAX_MANIFEST = 256 * 1024;
const MAX_PROPERTIES = 64 * 1024;
const invalid = () => new Error("ANDROID_INVALID_INPUT");

function invalidXmlControls(source: string): boolean {
  for (const character of source) {
    const code = character.codePointAt(0)!;
    if (code < 32 && ![9, 10, 13].includes(code)) return true;
  }
  return false;
}

function manifestTokens(source: string): string[] {
  if (
    Buffer.byteLength(source) > MAX_MANIFEST ||
    /<!DOCTYPE|<!ENTITY/u.test(source) ||
    invalidXmlControls(source)
  )
    throw invalid();
  const xml = source.replace(/<!--[\s\S]*?-->/gu, "");
  if (/<!--/u.test(xml)) throw invalid();
  const tokens = xml.match(/<[^>]*>/gu) ?? [];
  if (xml.replace(/<[^>]*>/gu, "").trim() || tokens.length > 8192) throw invalid();
  return tokens;
}
function xmlValue(value: string): string {
  const entity = /&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos);/gu;
  if (value.replace(entity, "").includes("&")) throw invalid();
  return value.replace(entity, (_entity, name: string) => {
    const predefined: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
    if (Object.hasOwn(predefined, name)) return predefined[name]!;
    const code = name.startsWith("#x")
      ? Number.parseInt(name.slice(2), 16)
      : Number.parseInt(name.slice(1), 10);
    if (
      !Number.isSafeInteger(code) ||
      code < 32 ||
      code > 0x10ffff ||
      (code >= 0xd800 && code <= 0xdfff)
    )
      throw invalid();
    return String.fromCodePoint(code);
  });
}

function xmlAttributes(text: string): Record<string, string> {
  const result: Record<string, string> = Object.create(null);
  const pattern = /\s+([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)')/gy;
  let offset = 0;
  while (text.slice(offset).trim()) {
    pattern.lastIndex = offset;
    const match = pattern.exec(text);
    if (!match || Object.hasOwn(result, match[1]!)) throw invalid();
    result[match[1]!] = xmlValue(match[2] ?? match[3]!);
    offset = pattern.lastIndex;
  }
  return result;
}

function watchFeature(name: string, attributes: Record<string, string>, stack: string[]): boolean {
  if (
    stack.length !== 1 ||
    name !== "uses-feature" ||
    attributes["android:name"] !== "android.hardware.type.watch"
  )
    return false;
  if (
    attributes["xmlns:android"] !== undefined &&
    attributes["xmlns:android"] !== "http://schemas.android.com/apk/res/android"
  )
    throw invalid();
  if (attributes["android:required"] !== undefined && attributes["android:required"] !== "true")
    throw invalid();
  return true;
}

/** Static manifest metadata only; custom entities and malformed XML fail closed. */
export function isWearManifest(source: string): boolean {
  const tokens = manifestTokens(source);
  const stack: string[] = [];
  let roots = 0;
  let androidNamespace = false;
  let watchFeatures = 0;
  for (const token of tokens) {
    if (/^<\?xml\s[^?]*\?>$/u.test(token) && roots === 0) continue;
    const end = /^<\/([A-Za-z_][\w:.-]*)\s*>$/u.exec(token);
    if (end) {
      if (stack.pop() !== end[1]) throw invalid();
      continue;
    }
    const start = /^<([A-Za-z_][\w:.-]*)\b([\s\S]*?)\/?\s*>$/u.exec(token);
    if (!start || stack.length > 64) throw invalid();
    const name = start[1]!;
    const attributes = xmlAttributes(start[2]!);
    if (stack.length === 0) {
      if (++roots !== 1 || name !== "manifest") throw invalid();
      androidNamespace =
        attributes["xmlns:android"] === "http://schemas.android.com/apk/res/android";
    }
    if (watchFeature(name, attributes, stack)) {
      if (!androidNamespace) throw invalid();
      if (++watchFeatures > 1) throw invalid();
    }
    if (!/\/\s*>$/u.test(token)) stack.push(name);
  }
  if (roots !== 1 || stack.length) throw invalid();
  return watchFeatures === 1;
}

export async function isWearSelection(
  fs: AndroidSelectionFilesystem,
  root: string,
  selection: AndroidSelection,
): Promise<boolean> {
  const file = path.resolve(root, selection.modulePath, "src/main/AndroidManifest.xml");
  const relative = path.relative(path.resolve(root), file);
  if (relative.startsWith(`..${path.sep}`) || relative === ".." || path.isAbsolute(relative))
    throw invalid();
  const canonical = await fs.realpath(file);
  if (!canonical) return false;
  if (canonical !== file) throw new Error("NATIVE_TARGET_DENIED");
  return isWearManifest(await fs.readFile(file, MAX_MANIFEST));
}

function properties(source: string): Record<string, string> | undefined {
  if (Buffer.byteLength(source) > MAX_PROPERTIES) return undefined;
  const result: Record<string, string> = Object.create(null);
  for (const line of source.split(/\r?\n/u).map((value) => value.trim())) {
    if (!line || /^[#!]/u.test(line)) continue;
    const match = /^([A-Za-z0-9_.-]+)=(.*)$/u.exec(line);
    if (!match || Object.hasOwn(result, match[1]!)) return undefined;
    result[match[1]!] = match[2]!.trim();
  }
  return result;
}

export function validWearImage(image: WearAvdImage): boolean {
  return (
    /^android-(?:[3-9][0-9])(?:-ext[1-9][0-9]{0,2})?$/u.test(image.platformId) &&
    ["x86_64", "arm64-v8a"].includes(image.abi) &&
    WEAR_PROFILES.some((profile) => profile.id === image.deviceProfile)
  );
}

export function wearImagePropertiesMatch(source: string, image: InstalledWearImage): boolean {
  const values = properties(source);
  const match = /^android-([0-9]+)(?:-ext([0-9]+))?$/u.exec(image.platformId);
  if (!values || !match) return false;
  return (
    /^[1-9][0-9]*(?:\.[0-9]+){0,2}$/u.test(values["Pkg.Revision"] ?? "") &&
    values["AndroidVersion.ApiLevel"] === match[1] &&
    values["SystemImage.TagId"] === "android-wear" &&
    values["SystemImage.Abi"] === image.abi &&
    (!match[2] || values["AndroidVersion.ExtensionLevel"] === match[2])
  );
}

/** Reads existing SDK metadata; never installs an image or accepts vendor terms. */
export async function installedWearImages(input: {
  sdkRoot: string;
  architecture: string;
  filesystem: AndroidSelectionFilesystem;
  directories(root: string): Promise<string[]>;
  signal: AbortSignal;
  authorize(): boolean;
}): Promise<InstalledWearImage[]> {
  const allowed = () => {
    if (input.signal.aborted || !input.authorize()) throw new Error("NATIVE_TARGET_DENIED");
  };
  allowed();
  const architectures = { x64: "x86_64", arm64: "arm64-v8a" } as const;
  if (!Object.hasOwn(architectures, input.architecture)) return [];
  const abi = architectures[input.architecture as keyof typeof architectures];
  if (!abi) return [];
  const fs = input.filesystem;
  const entries = await input.directories(path.join(input.sdkRoot, "system-images"));
  if (entries.length > 512) throw invalid();
  const candidates = entries
    .filter((platformId) =>
      validWearImage({ platformId, abi, deviceProfile: "wearos_large_round" }),
    )
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
    .slice(0, 16);
  const found: InstalledWearImage[] = [];
  for (const platformId of candidates) {
    allowed();
    const image = { platformId, abi };
    const file = path.join(
      input.sdkRoot,
      "system-images",
      platformId,
      "android-wear",
      abi,
      "source.properties",
    );
    const canonical = await fs.realpath(file);
    if (!canonical) continue;
    if (canonical !== path.resolve(file)) throw new Error("NATIVE_TARGET_DENIED");
    const source = await fs.readFile(file, MAX_PROPERTIES);
    allowed();
    if (wearImagePropertiesMatch(source, image)) found.push(image);
  }
  return found;
}
