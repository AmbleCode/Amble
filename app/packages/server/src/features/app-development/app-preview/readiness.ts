/**
 * Heuristic project-readiness detection. Pure functions over already-collected
 * facts: no filesystem access, no process launches and no model/provider calls.
 *
 * The detector answers "what would make this project startable and previewable on
 * Amble" and records a confidence for every finding. Callers must prefer an
 * explicit low-confidence flag over silently guessing, so every finding carries
 * the reason it was reached. Only `high` findings across the critical fields are
 * safe to apply without confirmation.
 */

export type ReadinessConfidence = "high" | "medium" | "low";

export type DetectedProjectType =
  | "vite"
  | "next"
  | "nuxt"
  | "astro"
  | "svelte"
  | "remix"
  | "angular"
  | "cra"
  | "webpack"
  | "expo"
  | "react-native"
  | "static"
  | "python"
  | "go"
  | "rust"
  | "docker"
  | "unknown";

export type ReadinessPackageManager = "npm" | "pnpm" | "yarn" | "bun" | "none";

export interface ReadinessPackageJson {
  name?: string;
  packageManager?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

export interface ReadinessFacts {
  packageJson: ReadinessPackageJson | null;
  files: ReadonlySet<string>;
  /** Bounded text for the config/marker files that matter to detection. */
  fileContents: Readonly<Record<string, string>>;
}

export interface ReadinessFinding<T> {
  value: T;
  confidence: ReadinessConfidence;
  reason: string;
}

export type ReadinessBlockerKind = "bind-address" | "https" | "auth" | "hmr-host" | "other";

export interface ReadinessBlocker {
  kind: ReadinessBlockerKind;
  severity: "blocker" | "warning";
  message: string;
  confidence: ReadinessConfidence;
}

export interface ReadinessServiceScript {
  type: "service";
  command: string;
  port: number;
}

export interface ReadinessBackendScript {
  type: "service";
  command: string;
  port?: number;
}

export interface ProjectReadinessScripts {
  preview: ReadinessServiceScript;
  backend?: ReadinessBackendScript;
}

export interface ProjectReadinessReport {
  projectType: ReadinessFinding<DetectedProjectType>;
  packageManager: ReadinessFinding<ReadinessPackageManager>;
  startCommand: ReadinessFinding<string | null>;
  port: ReadinessFinding<number | null>;
  webServable: ReadinessFinding<boolean>;
  previewUrl: ReadinessFinding<string | null>;
  mobileReady: boolean;
  blockers: ReadinessBlocker[];
  recommendedScripts: ReadinessFinding<ProjectReadinessScripts | null>;
  uncertain: string[];
  manualSteps: string[];
}

export type ReadinessApplyDecision =
  | { status: "apply"; scripts: ProjectReadinessScripts; reason: string }
  | { status: "propose"; scripts: ProjectReadinessScripts; reason: string }
  | { status: "manual"; reasons: string[] };

export interface DetectProjectReadinessOptions {
  /** Preferred proxy port used when the framework has no default (e.g. static). */
  fallbackPort?: number;
}

/**
 * Marker files the collector must include in `ReadinessFacts.files`. Kept here so
 * the detector and its collector cannot drift.
 */
export const READINESS_MARKERS: readonly string[] = [
  "app.json",
  "app.config.js",
  "app.config.ts",
  "expo-env.d.ts",
  "next.config.js",
  "next.config.mjs",
  "next.config.cjs",
  "next.config.ts",
  "vite.config.js",
  "vite.config.mjs",
  "vite.config.cjs",
  "vite.config.ts",
  "nuxt.config.js",
  "nuxt.config.ts",
  "nuxt.config.mjs",
  "astro.config.js",
  "astro.config.mjs",
  "astro.config.ts",
  "svelte.config.js",
  "svelte.config.ts",
  "remix.config.js",
  "remix.config.ts",
  "webpack.config.js",
  "webpack.config.cjs",
  "webpack.config.mjs",
  "webpack.config.ts",
  "angular.json",
  "capacitor.config.json",
  "capacitor.config.ts",
  "capacitor.config.js",
  "pyproject.toml",
  "requirements.txt",
  "setup.py",
  "manage.py",
  "Pipfile",
  "main.py",
  "app.py",
  "go.mod",
  "Cargo.toml",
  "compose.yaml",
  "compose.yml",
  "docker-compose.yaml",
  "docker-compose.yml",
  ".env",
  ".env.local",
  ".env.development",
  "middleware.ts",
  "src/middleware.ts",
];

interface TypeSpec {
  type: DetectedProjectType;
  dependencies: readonly string[];
  /** Config file basenames (without extension) that identify the project type. */
  configs: readonly string[];
  defaultPort: number | null;
  scripts: readonly string[];
  /** Whether the type natively serves a browser/phone viewport. */
  webServable: boolean;
  /** Exact marker files that identify the type when no dependency/config does. */
  markers?: readonly string[];
}

const TYPE_SPECS: readonly TypeSpec[] = [
  {
    type: "expo",
    dependencies: ["expo", "expo-router"],
    configs: ["app", "app.config"],
    defaultPort: 8081,
    scripts: ["web", "dev", "start", "serve"],
    webServable: true,
    markers: ["expo-env.d.ts"],
  },
  {
    type: "next",
    dependencies: ["next"],
    configs: ["next.config"],
    defaultPort: 3000,
    scripts: ["dev", "start"],
    webServable: true,
  },
  {
    type: "remix",
    dependencies: ["@remix-run/dev", "@remix-run/react", "@remix-run/node"],
    configs: ["remix.config"],
    defaultPort: 3000,
    scripts: ["dev", "start"],
    webServable: true,
  },
  {
    type: "astro",
    dependencies: ["astro"],
    configs: ["astro.config"],
    defaultPort: 4321,
    scripts: ["dev", "start"],
    webServable: true,
  },
  {
    type: "nuxt",
    dependencies: ["nuxt", "@nuxt/kit"],
    configs: ["nuxt.config"],
    defaultPort: 3000,
    scripts: ["dev", "start"],
    webServable: true,
  },
  {
    type: "svelte",
    dependencies: ["@sveltejs/kit"],
    configs: ["svelte.config"],
    defaultPort: 5173,
    scripts: ["dev", "start"],
    webServable: true,
  },
  {
    type: "vite",
    dependencies: ["vite"],
    configs: ["vite.config"],
    defaultPort: 5173,
    scripts: ["dev", "start"],
    webServable: true,
  },
  {
    type: "angular",
    dependencies: ["@angular/core", "@angular/cli"],
    configs: [],
    defaultPort: 4200,
    scripts: ["start", "dev", "serve"],
    webServable: true,
    markers: ["angular.json"],
  },
  {
    type: "cra",
    dependencies: ["react-scripts"],
    configs: [],
    defaultPort: 3000,
    scripts: ["start", "dev", "serve"],
    webServable: true,
  },
  {
    type: "webpack",
    dependencies: ["webpack-dev-server"],
    configs: ["webpack.config"],
    defaultPort: 8080,
    scripts: ["dev", "start", "serve"],
    webServable: true,
  },
  {
    type: "react-native",
    dependencies: ["react-native"],
    configs: [],
    defaultPort: null,
    scripts: ["android", "ios", "start"],
    webServable: false,
  },
];

const CONFIG_EXTENSIONS = new Set(["js", "mjs", "cjs", "ts", "mts", "cts", "json"]);
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const DEFAULT_FALLBACK_PORT = 5173;

function finding<T>(
  value: T,
  confidence: ReadinessConfidence,
  reason: string,
): ReadinessFinding<T> {
  return { value, confidence, reason };
}

function mergedDependencies(pkg: ReadinessPackageJson | null): Record<string, string> {
  return { ...pkg?.dependencies, ...pkg?.devDependencies };
}

function hasDependency(dependencies: Record<string, string>, name: string): boolean {
  return Object.prototype.hasOwnProperty.call(dependencies, name);
}

function hasFile(files: ReadonlySet<string>, name: string): boolean {
  return files.has(name);
}

function hasConfig(files: ReadonlySet<string>, base: string): string | null {
  const prefix = `${base}.`;
  for (const file of files) {
    const slash = file.lastIndexOf("/");
    const name = slash >= 0 ? file.slice(slash + 1) : file;
    if (!name.startsWith(prefix)) continue;
    if (CONFIG_EXTENSIONS.has(name.slice(prefix.length))) return file;
  }
  return null;
}

function specFor(type: DetectedProjectType): TypeSpec | null {
  return TYPE_SPECS.find((spec) => spec.type === type) ?? null;
}

function isServicePort(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 65535;
}

function readPort(value: string): number | null {
  const port = Number(value);
  return isServicePort(port) ? port : null;
}

function explicitPortFromText(text: string | undefined): number | null {
  if (!text) return null;
  const pattern =
    /(?:--port[=\s]+|--web-port[=\s]+|\bPORT\s*=\s*|\bport["']?\s*[:=]\s*)(\d{2,5})\b/giu;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const port = readPort(match[1]!);
    if (port !== null) return port;
  }
  return null;
}

function detectPackageManager(
  files: ReadonlySet<string>,
  metadata: ReadinessPackageJson | null,
): ReadinessFinding<ReadinessPackageManager> {
  const declared =
    typeof metadata?.packageManager === "string"
      ? metadata.packageManager.split("@")[0]
      : undefined;
  if (declared === "npm" || declared === "pnpm" || declared === "yarn" || declared === "bun")
    return finding(declared, "high", "packageManager is declared in package.json");
  if (hasFile(files, "pnpm-lock.yaml")) return finding("pnpm", "high", "pnpm-lock.yaml is present");
  if (hasFile(files, "yarn.lock")) return finding("yarn", "high", "yarn.lock is present");
  if (hasFile(files, "bun.lock") || hasFile(files, "bun.lockb"))
    return finding("bun", "high", "a bun lockfile is present");
  if (hasFile(files, "package-lock.json"))
    return finding("npm", "high", "package-lock.json is present");
  if (hasFile(files, "package.json")) return finding("npm", "medium", "no lockfile was found");
  return finding("none", "low", "no Node package manifest was found");
}

interface TypeDetection {
  type: DetectedProjectType;
  confidence: ReadinessConfidence;
  reason: string;
}

function detectProjectType(facts: ReadinessFacts): TypeDetection {
  const dependencies = mergedDependencies(facts.packageJson);
  const { files } = facts;

  for (const spec of TYPE_SPECS) {
    const dependency = spec.dependencies.find((name) => hasDependency(dependencies, name));
    if (dependency) {
      return {
        type: spec.type,
        confidence: "high",
        reason: `dependency "${dependency}" is declared`,
      };
    }
    for (const base of spec.configs) {
      const config = hasConfig(files, base);
      if (config) return { type: spec.type, confidence: "high", reason: `${config} is present` };
    }
    const marker = spec.markers?.find((name) => hasFile(files, name));
    if (marker) return { type: spec.type, confidence: "high", reason: `${marker} is present` };
  }

  if (hasFile(files, "index.html")) {
    return { type: "static", confidence: "high", reason: "a root index.html is present" };
  }
  if (
    hasFile(files, "pyproject.toml") ||
    hasFile(files, "requirements.txt") ||
    hasFile(files, "setup.py") ||
    hasFile(files, "Pipfile") ||
    hasFile(files, "manage.py")
  ) {
    return { type: "python", confidence: "high", reason: "a Python project manifest is present" };
  }
  if (hasFile(files, "go.mod"))
    return { type: "go", confidence: "high", reason: "go.mod is present" };
  if (hasFile(files, "Cargo.toml"))
    return { type: "rust", confidence: "high", reason: "Cargo.toml is present" };
  if (
    hasFile(files, "compose.yaml") ||
    hasFile(files, "compose.yml") ||
    hasFile(files, "docker-compose.yaml") ||
    hasFile(files, "docker-compose.yml")
  ) {
    return { type: "docker", confidence: "medium", reason: "a compose file is present" };
  }
  if (hasFile(files, "Dockerfile"))
    return { type: "docker", confidence: "low", reason: "a Dockerfile is present" };
  return { type: "unknown", confidence: "low", reason: "no recognized project markers were found" };
}

function chooseScript(
  scripts: Record<string, string>,
  candidates: readonly string[],
): { name: string; command: string } | null {
  for (const name of candidates) {
    const command = scripts[name];
    if (typeof command === "string" && command.trim().length > 0) {
      return { name, command: command.trim() };
    }
  }
  return null;
}

interface StartDetection {
  name: string | null;
  command: string | null;
  /** True when the command is a package.json script, false for a synthetic command. */
  packageScript: boolean;
  confidence: ReadinessConfidence;
  reason: string;
}

function detectPython(facts: ReadinessFacts): {
  web: boolean;
  script: { name: string; command: string } | null;
  port: number | null;
  reason: string;
} {
  const contents = Object.values(facts.fileContents).join("\n").toLowerCase();
  const frameworks = ["fastapi", "uvicorn", "flask", "django", "starlette", "gunicorn"].filter(
    (name) => contents.includes(name),
  );
  const web = frameworks.length > 0;
  const chosen = chooseScript(facts.packageJson?.scripts ?? {}, ["dev", "start", "serve"]);
  if (chosen)
    return {
      web,
      script: chosen,
      port: explicitPortFromText(chosen.command),
      reason: `package script "${chosen.name}"`,
    };
  if (hasFile(facts.files, "manage.py")) {
    return {
      web,
      script: { name: "manage.py", command: "python manage.py runserver" },
      port: 8000,
      reason: "manage.py is present",
    };
  }
  if (web) {
    return {
      web,
      script: null,
      port: frameworks.includes("flask") ? 5000 : 8000,
      reason: `${frameworks.join(", ")} is declared`,
    };
  }
  return { web, script: null, port: null, reason: "no web framework was detected" };
}

function detectFallbackStart(facts: ReadinessFacts, type: DetectedProjectType): StartDetection {
  if (type === "python") {
    const detected = detectPython(facts);
    return {
      name: detected.script?.name ?? null,
      command: detected.script?.command ?? null,
      packageScript: detected.script !== null && detected.script.name !== "manage.py",
      confidence: detected.script ? "medium" : "low",
      reason: detected.reason,
    };
  }
  if (type === "go") {
    return {
      name: null,
      command: "go run .",
      packageScript: false,
      confidence: "medium",
      reason: "go.mod is present",
    };
  }
  if (type === "rust") {
    return {
      name: null,
      command: "cargo run",
      packageScript: false,
      confidence: "medium",
      reason: "Cargo.toml is present",
    };
  }
  if (type === "docker") {
    const compose = hasComposeFile(facts.files);
    return {
      name: null,
      command: compose ? "docker compose up" : null,
      packageScript: false,
      confidence: compose ? "medium" : "low",
      reason: compose ? "a compose file is present" : "a Dockerfile needs a manual run command",
    };
  }
  return {
    name: null,
    command: null,
    packageScript: false,
    confidence: "low",
    reason: "no project type was recognized",
  };
}

function detectStart(facts: ReadinessFacts, type: DetectedProjectType): StartDetection {
  if (type === "static") {
    return {
      name: null,
      command: null,
      packageScript: false,
      confidence: "high",
      reason: "static files need no start command",
    };
  }
  const spec = specFor(type);
  if (!spec) return detectFallbackStart(facts, type);
  const chosen = chooseScript(facts.packageJson?.scripts ?? {}, spec.scripts);
  if (!chosen) {
    return {
      name: null,
      command: null,
      packageScript: false,
      confidence: "low",
      reason: "no matching package script",
    };
  }
  return {
    name: chosen.name,
    command: chosen.command,
    packageScript: true,
    confidence: "high",
    reason: `package script "${chosen.name}"`,
  };
}

function hasComposeFile(files: ReadonlySet<string>): boolean {
  return (
    hasFile(files, "compose.yaml") ||
    hasFile(files, "compose.yml") ||
    hasFile(files, "docker-compose.yaml") ||
    hasFile(files, "docker-compose.yml")
  );
}

function detectStaticRoot(files: ReadonlySet<string>): string | null {
  for (const root of ["dist", "build", "out", "www", "public", ".output/public"]) {
    if (files.has(`${root}/index.html`)) return root;
  }
  return files.has("index.html") ? "." : null;
}

function commandPrefix(type: DetectedProjectType): RegExp | null {
  switch (type) {
    case "vite":
    case "svelte":
      return /^(?:vite|svelte-kit)(?:\s|$)/u;
    case "astro":
      return /^astro(?:\s|$)/u;
    case "nuxt":
      return /^nuxt(?:\s|$)/u;
    case "next":
      return /^next(?:\s|$)/u;
    case "remix":
      return /^remix(?:\s|$)/u;
    case "angular":
      return /^ng(?:\s|$)/u;
    case "webpack":
      return /^webpack(?:\s|$)/u;
    case "expo":
      return /^expo(?:\s|$)/u;
    default:
      return null;
  }
}

function portArguments(type: DetectedProjectType, scriptName: string, port: number): string | null {
  switch (type) {
    case "vite":
    case "svelte":
      return `--host 127.0.0.1 --port ${port} --strictPort`;
    case "astro":
    case "nuxt":
    case "remix":
    case "angular":
    case "webpack":
      return `--host 127.0.0.1 --port ${port}`;
    case "next":
      return `--hostname 127.0.0.1 --port ${port}`;
    case "expo":
      return scriptName === "web"
        ? `--localhost --port ${port}`
        : `--web --localhost --port ${port}`;
    default:
      return null;
  }
}

const PORT_FLAG_TYPES = new Set<DetectedProjectType>([
  "vite",
  "svelte",
  "astro",
  "nuxt",
  "remix",
  "angular",
  "webpack",
  "next",
  "expo",
]);

function backendCommand(
  type: DetectedProjectType,
  scripts: Record<string, string>,
  previewScript: string | null,
  packageManager: string,
): ReadinessBackendScript | undefined {
  if (!PORT_FLAG_TYPES.has(type)) return undefined;
  const name = ["dev:server", "dev:backend", "dev:api", "server", "backend", "api"].find(
    (candidate) => candidate !== previewScript && scripts[candidate]?.trim(),
  );
  if (!name) return undefined;
  const declared = explicitPortFromText(scripts[name]);
  return {
    type: "service",
    command: `${packageManager} run ${name}`,
    ...(declared !== null ? { port: declared } : {}),
  };
}

function constructStaticScripts(staticRoot: string | null, port: number) {
  if (!staticRoot) return null;
  return {
    preview: {
      type: "service" as const,
      port,
      command: `paseo preview serve ${staticRoot} --port ${port}`,
    },
  };
}

function constructDirectScripts(
  start: StartDetection,
  packageManager: string,
  port: number,
): ProjectReadinessScripts | null {
  if (!start.command) return null;
  const command =
    start.packageScript && start.name ? `${packageManager} run ${start.name}` : start.command;
  return { preview: { type: "service", port, command } };
}

function constructNodeScripts(
  facts: ReadinessFacts,
  type: DetectedProjectType,
  packageManager: string,
  start: StartDetection,
  port: number,
): ProjectReadinessScripts | null {
  if (!start.name || !start.command) return null;
  const prefix = commandPrefix(type);
  const appendable =
    prefix !== null && !/[;&|]/u.test(start.command) && prefix.test(start.command.trim());
  const args = appendable ? portArguments(type, start.name, port) : null;
  const separator = packageManager === "npm" ? " --" : "";
  const backend = backendCommand(
    type,
    facts.packageJson?.scripts ?? {},
    start.name,
    packageManager,
  );
  return {
    preview: {
      type: "service",
      port,
      command: `${packageManager} run ${start.name}${args ? `${separator} ${args}` : ""}`,
    },
    ...(backend ? { backend } : {}),
  };
}

function constructScripts(
  facts: ReadinessFacts,
  type: DetectedProjectType,
  packageManager: ReadinessPackageManager,
  start: StartDetection,
  port: number,
  staticRoot: string | null,
): ProjectReadinessScripts | null {
  const pm = packageManager === "none" ? "npm" : packageManager;
  if (type === "static") return constructStaticScripts(staticRoot, port);
  if (type === "python" || ["go", "rust", "docker"].includes(type)) {
    return constructDirectScripts(start, pm, port);
  }
  if (!start.packageScript) return null;
  return constructNodeScripts(facts, type, pm, start, port);
}

function detectBindBlockers(facts: ReadinessFacts): ReadinessBlocker[] {
  const blockers: ReadinessBlocker[] = [];
  const allTexts = [
    ...Object.values(facts.packageJson?.scripts ?? {}),
    ...Object.values(facts.fileContents),
  ];
  const hostFlags = new Set<string>();
  let bareHost = false;
  for (const text of allTexts) {
    const flag = /--(?:host|hostname)[=\s]+([^\s"';&|]+)/gu;
    let match: RegExpExecArray | null;
    while ((match = flag.exec(text)) !== null) hostFlags.add(match[1]!);
    // A `host:` key inside an HMR block is a reload target, not the bind address.
    if (!/hmr\s*:\s*\{[^}]*host\s*:/u.test(text)) {
      const key = /\bhost\s*[:=]\s*["']([^"']+)["']/gu;
      while ((match = key.exec(text)) !== null) hostFlags.add(match[1]!);
    }
    if (/(?:^|\s)--host(?:\s|$)/u.test(text)) bareHost = true;
  }
  if (bareHost) {
    blockers.push({
      kind: "bind-address",
      severity: "warning",
      message:
        "the dev server uses a bare --host and binds all interfaces; loopback still works but the LAN is exposed",
      confidence: "medium",
    });
  }
  for (const host of hostFlags) {
    const normalized = host.trim().toLowerCase();
    if (LOOPBACK_HOSTS.has(normalized) || normalized === "0.0.0.0") continue;
    blockers.push({
      kind: "bind-address",
      severity: "blocker",
      message: `the dev server binds to "${host}"; Amble's proxy reaches the service only on loopback`,
      confidence: "high",
    });
  }
  return blockers;
}

function detectAuxBlockers(
  facts: ReadinessFacts,
  type: DetectedProjectType,
  combined: string,
): ReadinessBlocker[] {
  const blockers: ReadinessBlocker[] = [];
  if (/(?:^|\s)--https(?:\s|$)|https\s*:\s*true|"https"\s*:\s*true/u.test(combined)) {
    blockers.push({
      kind: "https",
      severity: "blocker",
      message: "the dev server is configured for HTTPS; Amble's proxy expects a plain HTTP target",
      confidence: "medium",
    });
  }
  const dependencies = mergedDependencies(facts.packageJson);
  const authDependencies = [
    "next-auth",
    "@clerk/nextjs",
    "@auth0/nextjs-auth0",
    "express-session",
    "passport",
  ].filter((name) => hasDependency(dependencies, name));
  const authMiddleware =
    facts.fileContents["middleware.ts"] !== undefined ||
    facts.fileContents["src/middleware.ts"] !== undefined ||
    hasFile(facts.files, "middleware.ts") ||
    hasFile(facts.files, "src/middleware.ts");
  if (authDependencies.length > 0 || authMiddleware) {
    const parts = [...authDependencies, authMiddleware ? "middleware" : null].filter(Boolean);
    blockers.push({
      kind: "auth",
      severity: "warning",
      message: `an authentication layer is present (${parts.join(", ")}); it may gate the preview`,
      confidence: "low",
    });
  }
  if (
    !["expo", "react-native"].includes(type) &&
    (/hmr\s*:\s*\{[^}]*host\s*:/u.test(combined) || /assetPrefix\s*:/u.test(combined))
  ) {
    blockers.push({
      kind: "hmr-host",
      severity: "warning",
      message:
        "a custom HMR host or asset prefix is configured; live reload may point away from the Amble proxy",
      confidence: "medium",
    });
  }
  return blockers;
}

function detectHostSignals(facts: ReadinessFacts, type: DetectedProjectType): ReadinessBlocker[] {
  const combined = [
    ...Object.values(facts.packageJson?.scripts ?? {}),
    ...Object.values(facts.fileContents),
  ].join("\n");
  return [...detectBindBlockers(facts), ...detectAuxBlockers(facts, type, combined)];
}

function detectWebServable(
  facts: ReadinessFacts,
  type: DetectedProjectType,
  start: StartDetection,
  staticRoot: string | null,
  spec: TypeSpec | null,
  dependencies: Record<string, string>,
): ReadinessFinding<boolean> {
  if (type === "static") {
    return finding(
      staticRoot !== null,
      staticRoot !== null ? "high" : "low",
      staticRoot !== null ? `static entrypoint ${staticRoot}` : "no static entrypoint",
    );
  }
  if (type === "expo") {
    const supportsWeb =
      start.name === "web" ||
      (hasDependency(dependencies, "react-native-web") && hasDependency(dependencies, "react-dom"));
    return finding(
      supportsWeb,
      supportsWeb ? "high" : "medium",
      supportsWeb ? "Expo web target detected" : "Expo project appears native-only",
    );
  }
  if (type === "python") {
    const detectedPython = detectPython(facts);
    return finding(
      detectedPython.web,
      detectedPython.web ? "medium" : "low",
      detectedPython.reason,
    );
  }
  if (type === "go" || type === "rust" || type === "docker") {
    return finding(false, "low", `${type} projects need a manual web adapter`);
  }
  if (spec) {
    return finding(
      spec.webServable,
      "high",
      spec.webServable ? `${type} serves a web viewport` : `${type} is a native shell`,
    );
  }
  return finding(false, "low", "no web framework was recognized");
}

function detectDeclaredPort(
  facts: ReadinessFacts,
  spec: TypeSpec | null,
  start: StartDetection,
): number | null {
  const names = [start.name ?? "", ...(spec?.scripts ?? []), "dev", "start", "serve", "web"];
  for (const name of names) {
    const port = explicitPortFromText(facts.packageJson?.scripts?.[name]);
    if (port !== null) return port;
  }
  for (const content of Object.values(facts.fileContents)) {
    const port = explicitPortFromText(content);
    if (port !== null) return port;
  }
  return null;
}

function detectPort(
  facts: ReadinessFacts,
  type: DetectedProjectType,
  start: StartDetection,
  spec: TypeSpec | null,
  fallbackPort: number,
  declaredPort: number | null,
): ReadinessFinding<number | null> {
  if (type === "static") {
    // The static helper takes the caller's proxy port; there is no project port.
    return finding(fallbackPort, "high", "static previews use the requested proxy port");
  }
  if (declaredPort !== null) {
    return finding(declaredPort, "high", `the project already declares port ${declaredPort}`);
  }
  if (type === "python") {
    const detectedPython = detectPython(facts);
    return detectedPython.port !== null
      ? finding(detectedPython.port, "medium", detectedPython.reason)
      : finding(null, "low", "the Python server port is not declared");
  }
  if (spec?.defaultPort != null) {
    const pinned = PORT_FLAG_TYPES.has(type) || !start.packageScript;
    return finding(
      spec.defaultPort,
      pinned ? "high" : "medium",
      pinned
        ? `${type} dev servers default to ${spec.defaultPort} and the command pins it`
        : `${type} is expected on ${spec.defaultPort}, but the start command does not pin it`,
    );
  }
  if (start.command)
    return finding(null, "low", "the server port is not declared; use a free port");
  return finding(null, "low", "no start command was detected");
}

function buildRecommendedScripts(
  facts: ReadinessFacts,
  type: DetectedProjectType,
  packageManager: ReadinessPackageManager,
  start: StartDetection,
  port: number,
  staticRoot: string | null,
): ReadinessFinding<ProjectReadinessScripts | null> {
  const built = constructScripts(facts, type, packageManager, start, port, staticRoot);
  if (!built) {
    return finding<ProjectReadinessScripts | null>(
      null,
      "low",
      "a launch command could not be constructed",
    );
  }
  const confidence: ReadinessConfidence =
    start.confidence === "high" && type !== "python" ? "high" : "medium";
  return finding<ProjectReadinessScripts | null>(
    built,
    confidence,
    "recommended workspace service",
  );
}

function collectUncertainty(
  detected: TypeDetection,
  start: StartDetection,
  port: ReadinessFinding<number | null>,
  webServable: ReadinessFinding<boolean>,
  blockers: readonly ReadinessBlocker[],
): string[] {
  const uncertain: string[] = [];
  if (detected.confidence !== "high") uncertain.push(`project type: ${detected.reason}`);
  if (start.confidence !== "high") uncertain.push(`start command: ${start.reason}`);
  if (port.confidence !== "high") uncertain.push(`port: ${port.reason}`);
  if (webServable.confidence !== "high") uncertain.push(`web preview: ${webServable.reason}`);
  for (const blocker of blockers) {
    if (blocker.severity === "warning") uncertain.push(`check ${blocker.kind}: ${blocker.message}`);
  }
  return uncertain;
}

function collectManualSteps(
  type: DetectedProjectType,
  detected: TypeDetection,
  webServable: ReadinessFinding<boolean>,
  hasScripts: boolean,
  blockers: readonly ReadinessBlocker[],
): string[] {
  const steps = blockers
    .filter((blocker) => blocker.severity === "blocker")
    .map((blocker) => blocker.message);
  if (!webServable.value) {
    steps.push(
      `add a web target to this ${type} project, or use the existing Amble script editor for a custom service`,
    );
  } else if (!hasScripts) {
    steps.push("set the app start command and port in Project settings");
  }
  if (detected.confidence !== "high") steps.push("confirm the detected project type before saving");
  return steps;
}

export function detectProjectReadiness(
  facts: ReadinessFacts,
  options: DetectProjectReadinessOptions = {},
): ProjectReadinessReport {
  const fallbackPort = isServicePort(options.fallbackPort ?? DEFAULT_FALLBACK_PORT)
    ? (options.fallbackPort ?? DEFAULT_FALLBACK_PORT)
    : DEFAULT_FALLBACK_PORT;
  const packageManager = detectPackageManager(facts.files, facts.packageJson);
  const detected = detectProjectType(facts);
  const type = detected.type;
  const spec = specFor(type);
  const start = detectStart(facts, type);
  const staticRoot = detectStaticRoot(facts.files);
  const dependencies = mergedDependencies(facts.packageJson);
  const webServable = detectWebServable(facts, type, start, staticRoot, spec, dependencies);
  const declaredPort = detectDeclaredPort(facts, spec, start);
  const port = detectPort(facts, type, start, spec, fallbackPort, declaredPort);
  const blockers = detectHostSignals(facts, type);
  if (
    hasDependency(dependencies, "@capacitor/core") ||
    hasConfig(facts.files, "capacitor.config") !== null
  ) {
    blockers.push({
      kind: "other",
      severity: "warning",
      message:
        "a Capacitor native shell is present; the web layer is servable, but native plugins and device APIs are not verified",
      confidence: "medium",
    });
  }
  const previewUrl: ReadinessFinding<string | null> =
    webServable.value && port.value !== null
      ? finding(
          `http://127.0.0.1:${port.value}/`,
          port.confidence === "high" ? "high" : "medium",
          "loopback URL for the Amble proxy",
        )
      : finding(null, "low", "no browser-servable port was found");
  const recommendedScripts =
    webServable.value && port.value !== null
      ? buildRecommendedScripts(facts, type, packageManager.value, start, port.value, staticRoot)
      : finding<ProjectReadinessScripts | null>(
          null,
          "low",
          "this project cannot be served as a web preview without manual configuration",
        );
  const uncertain = collectUncertainty(detected, start, port, webServable, blockers);
  const manualSteps = collectManualSteps(
    type,
    detected,
    webServable,
    recommendedScripts.value !== null,
    blockers,
  );
  const blocking = blockers.some((blocker) => blocker.severity === "blocker");
  const mobileReady =
    webServable.value && port.value !== null && !blocking && recommendedScripts.value !== null;

  return {
    projectType: finding(type, detected.confidence, detected.reason),
    packageManager,
    startCommand: finding(start.command, start.confidence, start.reason),
    port,
    webServable,
    previewUrl,
    mobileReady,
    blockers,
    recommendedScripts,
    uncertain,
    manualSteps,
  };
}

/**
 * The single auto-apply gate. Only unambiguous, high-confidence web services are
 * applied without confirmation. Anything blocked, native-only or uncertain is
 * surfaced as a proposal or a manual checklist instead of a silent guess.
 */
export function decideReadinessApply(report: ProjectReadinessReport): ReadinessApplyDecision {
  const blockers = report.blockers.filter((blocker) => blocker.severity === "blocker");
  if (blockers.length > 0) {
    return { status: "manual", reasons: blockers.map((blocker) => blocker.message) };
  }
  const scripts = report.recommendedScripts.value;
  if (!report.webServable.value || !scripts) {
    return {
      status: "manual",
      reasons:
        report.manualSteps.length > 0
          ? report.manualSteps
          : ["this project cannot be served as a web preview without manual configuration"],
    };
  }
  const confident =
    report.projectType.confidence === "high" &&
    report.startCommand.confidence === "high" &&
    report.port.confidence === "high" &&
    report.recommendedScripts.confidence === "high" &&
    report.webServable.confidence === "high";
  if (confident) {
    return {
      status: "apply",
      scripts,
      reason: `${report.projectType.value} web service detected with a known start command and port`,
    };
  }
  return {
    status: "propose",
    scripts,
    reason: "the detected configuration is plausible but not certain; confirm it before saving",
  };
}
