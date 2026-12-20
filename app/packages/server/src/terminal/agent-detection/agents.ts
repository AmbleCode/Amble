// Adapted from Herdr v0.9.5 src/detect/mod.rs (Apache-2.0, see ./herdr/NOTICE.md).
// Modified by Amble Contributors: TypeScript process-name/argv matching for Amble.

export type DetectedAgentId =
  | "amp"
  | "agy"
  | "claude"
  | "cline"
  | "codex"
  | "cursor"
  | "devin"
  | "droid"
  | "gemini"
  | "copilot"
  | "grok"
  | "hermes"
  | "kilo"
  | "kimi"
  | "kiro"
  | "letta"
  | "maki"
  | "mastracode"
  | "muse"
  | "omp"
  | "opencode"
  | "pi"
  | "qodercli"
  | "qwen";

export interface AgentDefinition {
  id: DetectedAgentId;
  aliases: readonly string[];
  hasScreenManifest: boolean;
}

export const AGENT_DEFINITIONS: readonly AgentDefinition[] = [
  { id: "amp", aliases: ["amp", "amp-local"], hasScreenManifest: true },
  {
    id: "agy",
    aliases: ["agy", "antigravity", "antigravity-cli"],
    hasScreenManifest: true,
  },
  { id: "claude", aliases: ["claude", "claude-code"], hasScreenManifest: true },
  { id: "cline", aliases: ["cline", ".cline"], hasScreenManifest: true },
  { id: "codex", aliases: ["codex"], hasScreenManifest: true },
  { id: "cursor", aliases: ["cursor", "cursor-agent"], hasScreenManifest: true },
  { id: "devin", aliases: ["devin", "devin-cli", "devin cli"], hasScreenManifest: true },
  { id: "droid", aliases: ["droid"], hasScreenManifest: true },
  { id: "gemini", aliases: ["gemini"], hasScreenManifest: true },
  {
    id: "copilot",
    aliases: ["copilot", "github-copilot", "ghcs"],
    hasScreenManifest: true,
  },
  { id: "grok", aliases: ["grok", "grok-build"], hasScreenManifest: true },
  { id: "hermes", aliases: ["hermes", "hermes-agent"], hasScreenManifest: true },
  { id: "kilo", aliases: ["kilo", "kilo-code", "kilo code"], hasScreenManifest: true },
  { id: "kimi", aliases: ["kimi", "kimi-code", "kimi code"], hasScreenManifest: true },
  { id: "kiro", aliases: ["kiro", "kiro-cli"], hasScreenManifest: true },
  { id: "letta", aliases: ["letta", "letta-code", "letta code"], hasScreenManifest: true },
  { id: "maki", aliases: ["maki"], hasScreenManifest: true },
  {
    id: "mastracode",
    aliases: ["mastracode", "mastra-code", "mastra code"],
    hasScreenManifest: false,
  },
  { id: "muse", aliases: ["muse", "muse-code", "muse-cli"], hasScreenManifest: true },
  { id: "omp", aliases: ["omp"], hasScreenManifest: false },
  {
    id: "opencode",
    aliases: ["opencode", "opencode2", "open-code"],
    hasScreenManifest: true,
  },
  { id: "pi", aliases: ["pi"], hasScreenManifest: true },
  {
    id: "qodercli",
    aliases: ["qodercli", "qoderclicn", "qoder", "qodercn"],
    hasScreenManifest: true,
  },
  { id: "qwen", aliases: ["qwen", "qwen-code", "qwen code"], hasScreenManifest: true },
];

const AGENT_BY_ALIAS = new Map<string, DetectedAgentId>();
for (const definition of AGENT_DEFINITIONS) {
  for (const alias of [definition.id, ...definition.aliases]) {
    AGENT_BY_ALIAS.set(normalizeLookupName(alias), definition.id);
  }
}

const GENERIC_RUNTIMES = new Set([
  "sh",
  "bash",
  "zsh",
  "fish",
  "tmux",
  "node",
  "bun",
  "cmd",
  "powershell",
  "pwsh",
  "python",
]);

const OPTION_TAKES_VALUE = new Set([
  "-r",
  "--require",
  "--loader",
  "--import",
  "--experimental-loader",
  "--inspect-port",
  "-W",
  "-X",
  "-S",
  "-L",
  "-o",
  "-m",
  "-c",
  "-e",
  "--eval",
  "-p",
  "--print",
  "-File",
  "-Command",
  "/c",
  "/k",
]);

export function normalizeLookupName(value: string): string {
  let name = value.trim().toLowerCase();
  for (const suffix of [".exe", ".cmd", ".bat", ".ps1", ".js"]) {
    if (name.endsWith(suffix)) {
      name = name.slice(0, -suffix.length);
      break;
    }
  }
  return name;
}

export function basenameAnyPlatform(value: string): string {
  const parts = value.split(/[\\/]+/).filter((part) => part.length > 0);
  return parts.at(-1) ?? value;
}

export function isMuseVersionedBinary(name: string): boolean {
  const base = basenameAnyPlatform(name).toLowerCase();
  const rest = base.startsWith("muse-bin-") ? base.slice("muse-bin-".length) : "";
  return rest.length > 0 && /^[0-9]/.test(rest);
}

export function agentIdFromName(name: string): DetectedAgentId | null {
  const base = basenameAnyPlatform(name);
  if (isMuseVersionedBinary(base)) return "muse";
  const normalized = normalizeLookupName(base);
  if (normalized === "muse-bin" || normalized === "muse-binary") return null;
  return AGENT_BY_ALIAS.get(normalized) ?? null;
}

export function parseAgentLabel(value: string): DetectedAgentId | null {
  const normalized = normalizeLookupName(basenameAnyPlatform(value));
  return AGENT_BY_ALIAS.get(normalized) ?? null;
}

export function isGenericRuntimeOrShell(name: string): boolean {
  const normalized = normalizeLookupName(basenameAnyPlatform(name));
  return (
    GENERIC_RUNTIMES.has(normalized) ||
    normalized === "python" ||
    /^python\d+(?:\.\d+)*$/.test(normalized)
  );
}

export function agentIdFromCommandLine(
  processName: string,
  commandLine: string | null,
): DetectedAgentId | null {
  const directName = agentIdFromName(processName);
  if (directName) return directName;

  const tokens = splitCommandLine(commandLine);
  if (tokens.length === 0) return null;

  const executable = tokens[0]!;
  const executableBase = normalizeLookupName(basenameAnyPlatform(executable));
  const executableAgent = agentIdFromName(executable);
  if (executableAgent) return executableAgent;

  const scriptToken = findScriptToken(executableBase, tokens.slice(1));
  if (scriptToken) {
    const fromScript = identifyTokenAsAgent(scriptToken);
    if (fromScript) return fromScript;
  }

  for (const token of tokens.slice(1)) {
    const fromPackagePath = identifyKnownPackagePath(token);
    if (fromPackagePath) return fromPackagePath;
  }

  if (!isGenericRuntimeOrShell(processName) && !isGenericRuntimeOrShell(executable)) {
    for (const token of tokens) {
      const fromToken = identifyTokenAsAgent(token);
      if (fromToken) return fromToken;
    }
  }
  return null;
}

function splitCommandLine(commandLine: string | null): string[] {
  if (!commandLine) return [];
  const tokens: string[] = [];
  const pattern = /"([^"]*)"|'([^']*)'|([^\s]+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(commandLine)) !== null) {
    const token = match[1] ?? match[2] ?? match[3] ?? "";
    if (token) tokens.push(token);
  }
  return tokens;
}

function findScriptToken(executable: string, args: string[]): string | null {
  const dedicated = findRuntimeScriptToken(executable, args);
  if (dedicated !== undefined) return dedicated;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (arg === "--") return args[index + 1] ?? null;
    if (arg === "-e" || arg === "--eval" || arg === "-p" || arg === "--print") return null;
    if (arg.startsWith("-")) {
      if (OPTION_TAKES_VALUE.has(arg)) index += 1;
      continue;
    }
    return arg;
  }
  return null;
}

/** Returns undefined when the executable is not a runtime with its own syntax. */
function findRuntimeScriptToken(executable: string, args: string[]): string | null | undefined {
  if (executable === "cmd") {
    const index = args.findIndex((arg) => /^[/-](?:c|k)$/i.test(arg));
    return index >= 0 ? (args[index + 1] ?? null) : null;
  }
  if (executable === "powershell" || executable === "pwsh") {
    return findPowerShellScriptToken(args);
  }
  if (executable === "python" || /^python\d+(?:\.\d+)*$/.test(executable)) {
    return findPythonScriptToken(args);
  }
  if (
    executable === "sh" ||
    executable === "bash" ||
    executable === "zsh" ||
    executable === "fish"
  ) {
    const index = args.findIndex((arg) => arg === "-c");
    if (index >= 0) return args[index + 1] ? firstCommandToken(args[index + 1]!) : null;
  }
  return undefined;
}

function findPowerShellScriptToken(args: string[]): string | null {
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index]!.toLowerCase();
    if (["-command", "-c", "/command", "/c"].includes(flag)) return args[index + 1] ?? null;
    if (["-file", "-f", "/file"].includes(flag)) return args[index + 1] ?? null;
  }
  return null;
}

function findPythonScriptToken(args: string[]): string | null {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (arg === "-c") return null;
    if (arg === "-m") return args[index + 1] ?? null;
    if (!arg.startsWith("-")) return arg;
  }
  return null;
}

function firstCommandToken(command: string): string | null {
  return splitCommandLine(command)[0] ?? null;
}

function identifyTokenAsAgent(token: string): DetectedAgentId | null {
  const base = basenameAnyPlatform(token);
  const fromName = agentIdFromName(base);
  if (fromName) return fromName;
  return identifyKnownPackagePath(token);
}

function identifyKnownPackagePath(value: string): DetectedAgentId | null {
  const normalized = value.replaceAll("\\", "/").toLowerCase();
  const checks: Array<[string, DetectedAgentId]> = [
    ["node_modules/@earendil-works/pi-coding-agent/dist/cli.js", "pi"],
    ["node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js", "pi"],
    ["node_modules/@oh-my-pi/pi-coding-agent/dist/cli.js", "omp"],
    ["node_modules/@moonshot-ai/kimi-code/dist/main.mjs", "kimi"],
    ["node_modules/@qwen-code/qwen-code/dist/index.js", "qwen"],
    ["node_modules/mastracode/dist/cli.js", "mastracode"],
    ["node_modules/@letta-ai/letta-code/letta.js", "letta"],
    ["node_modules/cursor-agent/versions/", "cursor"],
  ];
  for (const [needle, agent] of checks) {
    if (normalized.includes(needle)) return agent;
  }
  if (
    /(?:^|\/)cursor-agent\/versions\/[^/]+\/index\.js$/.test(normalized) &&
    normalized.includes("/node/")
  ) {
    return "cursor";
  }
  const segments = normalized.split("/").filter(Boolean);
  for (let index = 0; index + 2 < segments.length; index += 1) {
    if (
      segments[index] === "node_modules" &&
      segments[index + 1] === "mastracode" &&
      segments[index + 2] === "dist"
    ) {
      return "mastracode";
    }
  }
  return null;
}

export function agentPathLabel(id: DetectedAgentId): string {
  return id;
}

export function isAgentDefinitionId(value: string): value is DetectedAgentId {
  return AGENT_DEFINITIONS.some((definition) => definition.id === value);
}

export function manifestKeyForAgent(id: DetectedAgentId): string {
  if (id === "agy") return "antigravity";
  if (id === "copilot") return "github-copilot";
  return id;
}
