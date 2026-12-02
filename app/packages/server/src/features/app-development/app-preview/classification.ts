import { z } from "zod";
import { hasProjectConfigFile } from "../../knowledge-and-memory/project-config-files/index.js";

export const PackageMetadataSchema = z
  .object({
    name: z.string().optional(),
    scripts: z.record(z.string(), z.string()).optional(),
    dependencies: z.record(z.string(), z.string()).optional(),
    devDependencies: z.record(z.string(), z.string()).optional(),
    build: z.object({}).passthrough().optional(),
  })
  .passthrough();

interface PreviewFacts {
  metadata: z.infer<typeof PackageMetadataSchema>;
  files: ReadonlySet<string>;
}

export interface PreviewClassification {
  framework:
    | "expo"
    | "react-native"
    | "flutter"
    | "android"
    | "ios"
    | "capacitor"
    | "electron"
    | "web"
    | "unknown";
  packageManager: "npm" | "pnpm" | "yarn" | "bun" | "flutter";
  kind: "web-service" | "static" | "native-required" | "unsupported";
  script: string | null;
  staticRoot: string | null;
  hasPaseoConfig: boolean;
}

const ANDROID_PROJECT_MARKERS = [
  "native/android-project",
  "settings.gradle",
  "settings.gradle.kts",
  "android/settings.gradle",
  "android/settings.gradle.kts",
] as const;

function hasAnyMarker(files: ReadonlySet<string>, markers: readonly string[]): boolean {
  return markers.some((marker) => files.has(marker));
}

// Adapted from Amble's existing project-runtime detection; execution remains with the core.
function detectFramework({ metadata, files }: PreviewFacts): PreviewClassification["framework"] {
  const dependencies = { ...metadata.dependencies, ...metadata.devDependencies };
  let framework: PreviewClassification["framework"] = "unknown";
  if ("expo" in dependencies || (files.has("app.json") && files.has("expo-env.d.ts"))) {
    framework = "expo";
  } else if ("react-native" in dependencies) {
    framework = "react-native";
  } else if (files.has("pubspec.yaml")) {
    framework = "flutter";
  } else if (hasAnyMarker(files, ANDROID_PROJECT_MARKERS)) {
    framework = "android";
  } else if (files.has("native/ios-project") || files.has("Podfile") || files.has("ios/Podfile")) {
    framework = "ios";
  } else if (
    "@capacitor/core" in dependencies ||
    files.has("capacitor.config.ts") ||
    files.has("capacitor.config.json")
  ) {
    framework = "capacitor";
  } else if ("electron" in dependencies || metadata.build) {
    framework = "electron";
  } else if (
    ["next", "vite", "react", "vue", "svelte", "@angular/core", "astro"].some(
      (name) => name in dependencies,
    ) ||
    files.has("index.html")
  ) {
    framework = "web";
  }
  return framework;
}

function detectPackageManager(files: ReadonlySet<string>): PreviewClassification["packageManager"] {
  let packageManager: PreviewClassification["packageManager"] = "npm";
  if (files.has("pnpm-lock.yaml")) packageManager = "pnpm";
  else if (files.has("yarn.lock")) packageManager = "yarn";
  else if (files.has("bun.lock") || files.has("bun.lockb")) packageManager = "bun";
  return packageManager;
}

function detectStaticRoot(
  framework: PreviewClassification["framework"],
  files: ReadonlySet<string>,
) {
  let roots = ["dist", "build", "out", "www", "public", ".output/public"];
  if (framework === "flutter") roots = ["build/web"];
  else if (framework === "electron") roots = ["dist/landing", "build/landing", "src/landing"];
  const builtRoot = roots.find((root) => files.has(`${root}/index.html`));
  return builtRoot ?? (files.has("index.html") ? "." : null);
}

function hasFlutterWebTarget(
  framework: PreviewClassification["framework"],
  files: ReadonlySet<string>,
) {
  return framework === "flutter" && files.has("web/index.html") && files.has("lib/main.dart");
}

export function classifyPreview({ metadata, files }: PreviewFacts): PreviewClassification {
  const dependencies = { ...metadata.dependencies, ...metadata.devDependencies };
  const framework = detectFramework({ metadata, files });
  const packageManager = framework === "flutter" ? "flutter" : detectPackageManager(files);
  const scripts = metadata.scripts ?? {};
  let choices = ["dev", "start", "dev:web", "dev:frontend", "web", "frontend", "serve"];
  if (framework === "expo") choices = ["web", "dev", "start", "serve"];
  else if (framework === "react-native") choices = ["android", "ios", "start"];
  const script = choices.find((name) => Boolean(scripts[name]?.trim())) ?? null;
  const staticRoot = detectStaticRoot(framework, files);
  let kind: PreviewClassification["kind"] = "unsupported";
  const flutterWeb = hasFlutterWebTarget(framework, files);
  const usesDevelopmentServer = script !== null && ["web", "capacitor", "expo"].includes(framework);
  if (flutterWeb) kind = "web-service";
  else if (staticRoot && !usesDevelopmentServer) kind = "static";
  else if (framework === "expo") {
    const supportsWeb =
      script === "web" || Boolean(dependencies["react-native-web"] && dependencies["react-dom"]);
    if (!supportsWeb) kind = "native-required";
    else if (script) kind = "web-service";
  } else if ((framework === "web" || framework === "capacitor") && script) kind = "web-service";
  else if (["react-native", "flutter", "android", "ios", "electron"].includes(framework))
    kind = "native-required";
  return {
    framework,
    packageManager,
    kind,
    script,
    staticRoot,
    hasPaseoConfig: hasProjectConfigFile(files),
  };
}
