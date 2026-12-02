import path from "node:path";
import {
  staticAndroidApplication,
  staticGradleModules,
  isBundledExpoApplication,
} from "./gradle-static.js";
const MAX_BYTES = 256 * 1024;
export interface AndroidSelectionFilesystem {
  realpath(filePath: string): Promise<string | null>;
  readFile(filePath: string, maxBytes: number): Promise<string>;
}
export interface AndroidSelectionInput {
  projectDirectory: string;
  filesystem: AndroidSelectionFilesystem;
  expo?: boolean;
}
export type AndroidSelectionDiagnosticCode =
  | "ANDROID_SELECTION_PROJECT_UNREADABLE"
  | "ANDROID_SELECTION_NO_SETTINGS"
  | "ANDROID_SELECTION_UNSUPPORTED_SETTINGS"
  | "ANDROID_SELECTION_PATH_ESCAPE"
  | "ANDROID_SELECTION_MODULE_UNREADABLE"
  | "ANDROID_SELECTION_NOT_APPLICATION"
  | "ANDROID_SELECTION_DYNAMIC_CONFIGURATION";
export interface AndroidSelectionDiagnostic {
  code: AndroidSelectionDiagnosticCode;
}
export interface AndroidSelection {
  projectPath: string;
  modulePath: string;
  variantName: string;
  applicationId: string | null;
  bundleJavaScript?: boolean;
}
export interface AndroidSelectionInventory {
  selections: AndroidSelection[];
  diagnostics: AndroidSelectionDiagnostic[];
}

async function read(fs: AndroidSelectionFilesystem, target: string): Promise<string | undefined> {
  try {
    if ((await fs.realpath(target)) !== path.resolve(target)) return undefined;
    const value = await fs.readFile(target, MAX_BYTES);
    return Buffer.byteLength(value, "utf8") <= MAX_BYTES ? value : undefined;
  } catch {
    return undefined;
  }
}
function outside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
}

async function inspectModule(
  fs: AndroidSelectionFilesystem,
  root: string,
  canonical: string,
  module: string,
  expo: boolean,
): Promise<AndroidSelection[] | AndroidSelectionDiagnosticCode> {
  const modulePath = path.join(canonical, module.slice(1).split(":").join(path.sep));
  const moduleCanonical = await fs.realpath(modulePath).catch(() => null);
  if (
    !moduleCanonical ||
    moduleCanonical !== path.resolve(modulePath) ||
    outside(canonical, moduleCanonical)
  )
    return "ANDROID_SELECTION_PATH_ESCAPE";
  const build =
    (await read(fs, path.join(moduleCanonical, "build.gradle"))) ??
    (await read(fs, path.join(moduleCanonical, "build.gradle.kts")));
  if (!build) return "ANDROID_SELECTION_MODULE_UNREADABLE";
  const parsed = staticAndroidApplication(build);
  if (!parsed.application) return "ANDROID_SELECTION_NOT_APPLICATION";
  const base = {
    projectPath: path.relative(root, canonical) || ".",
    modulePath: path.relative(root, moduleCanonical),
  };
  if (expo && module === ":app" && isBundledExpoApplication(build))
    return [
      {
        ...base,
        variantName: "release",
        applicationId: parsed.applicationId,
        bundleJavaScript: true,
      },
    ];
  if (parsed.dynamic) return "ANDROID_SELECTION_DYNAMIC_CONFIGURATION";
  const variants = parsed.variants.length
    ? parsed.variants.map(({ name, applicationId }) => ({
        ...base,
        variantName: `${name}Debug`,
        applicationId: applicationId ?? parsed.applicationId,
      }))
    : [{ ...base, variantName: "debug", applicationId: parsed.applicationId }];
  return variants;
}

export async function inspectAndroidSelections(
  input: AndroidSelectionInput,
): Promise<AndroidSelectionInventory> {
  const fs = Object.freeze({
    realpath: input.filesystem.realpath.bind(input.filesystem),
    readFile: input.filesystem.readFile.bind(input.filesystem),
  });
  const diagnostics: AndroidSelectionDiagnostic[] = [];
  const root = await fs.realpath(input.projectDirectory).catch(() => null);
  if (!root)
    return { selections: [], diagnostics: [{ code: "ANDROID_SELECTION_PROJECT_UNREADABLE" }] };
  const selections: AndroidSelection[] = [];
  let settingsFound = false;
  for (const candidate of [root, path.join(root, "android")]) {
    const canonical = await fs.realpath(candidate).catch(() => null);
    if (!canonical) continue;
    if (candidate !== root && (canonical !== path.resolve(candidate) || outside(root, canonical))) {
      diagnostics.push({ code: "ANDROID_SELECTION_PATH_ESCAPE" });
      continue;
    }
    const settings =
      (await read(fs, path.join(canonical, "settings.gradle"))) ??
      (await read(fs, path.join(canonical, "settings.gradle.kts")));
    if (!settings) continue;
    settingsFound = true;
    const modules = staticGradleModules(settings, input.expo ? { expo: true } : undefined);
    if (!modules) {
      if (/\binclude\b[\s\S]*(?:\.\.|["'](?:[A-Za-z]:|\/))/.test(settings)) {
        diagnostics.push({ code: "ANDROID_SELECTION_PATH_ESCAPE" });
        continue;
      }
      diagnostics.push({ code: "ANDROID_SELECTION_UNSUPPORTED_SETTINGS" });
      continue;
    }
    for (const module of modules) {
      const result = await inspectModule(fs, root, canonical, module, input.expo === true);
      if (typeof result === "string") diagnostics.push({ code: result });
      else selections.push(...result);
    }
  }
  if (!settingsFound) diagnostics.push({ code: "ANDROID_SELECTION_NO_SETTINGS" });
  return { selections, diagnostics };
}
