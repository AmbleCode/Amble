import { createHash } from "node:crypto";
import type { SetupImportRequest } from "@getpaseo/protocol/setup-import";
import { validateSkillConformance } from "../../features/agent-learning/skill-authoring/index.js";
export const MAX_FILE = 128 * 1024;
/**
 * Review, preview and result ceilings cover one package written to every native
 * root: 32 input files plus its generated provenance per root.
 */
export const MAX_INSTALLED_FILES = 132;
export const IMPORT_TARGETS = ["agents", "claude", "codex", "github"] as const;
export type ImportTarget = (typeof IMPORT_TARGETS)[number];
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const NAME = /^[a-z][a-z0-9-]{0,63}$/;
// Text packages only. A rejected companion rejects the whole package, never silently drops it.
const TEXT_FILE = /(?:\.(?:md|txt|json|yaml|yml|csv)|(?:^|\/)(?:LICENSE|NOTICE)(?:\.[a-z]+)?)$/i;
export const SECRET =
  /-----BEGIN [\w ]*PRIVATE KEY-----|\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{16,}|AKIA[A-Z0-9]{16})|(?:api[_-]?key|access[_-]?token|secret|password|authorization)\s*["']?\s*[:=]\s*["']?(?!\$\{|<|\[REDACTED\])[^\s"',}]{6,}|https?:\/\/[^\s/]+:[^\s/]+@/i;

/** Requested native roots. `target` stays the legacy single-destination field. */
export function importTargets(input: SetupImportRequest): ImportTarget[] {
  if (input.targets !== undefined && !Array.isArray(input.targets))
    throw new Error("SETUP_IMPORT_INVALID");
  const targets = input.targets === undefined ? [input.target] : input.targets;
  if (!targets.length) throw new Error("SETUP_IMPORT_INVALID");
  const unique = new Set<ImportTarget>();
  for (const target of targets) {
    if (!(IMPORT_TARGETS as readonly string[]).includes(target))
      throw new Error("SETUP_IMPORT_INVALID");
    unique.add(target);
  }
  if (unique.size !== targets.length) throw new Error("SETUP_IMPORT_INVALID");
  return [...unique];
}

function assertMetadata(input: SetupImportRequest): void {
  if (
    !input ||
    !NAME.test(input.namespace) ||
    !input.projectId ||
    input.projectId.length > 150 ||
    !(IMPORT_TARGETS as readonly string[]).includes(input.target) ||
    !["skill", "instructions", "mcp-reference"].includes(input.kind) ||
    !input.source?.trim() ||
    input.source.length > 240 ||
    Array.from(input.source).some((char) => [0, 10, 13].includes(char.charCodeAt(0))) ||
    /^(?:[a-z]:[\\/]|\/)/i.test(input.source) ||
    SECRET.test(input.source) ||
    !Array.isArray(input.files) ||
    !input.files.length ||
    input.files.length > 32
  )
    throw new Error("SETUP_IMPORT_INVALID");
  // Parse before any filesystem work so an unknown or repeated root is refused.
  importTargets(input);
}
function assertFiles(input: Pick<SetupImportRequest, "files">): void {
  const seen = new Set<string>();
  let bytes = 0;
  for (const file of input.files) {
    if (
      typeof file.path !== "string" ||
      typeof file.content !== "string" ||
      file.path.length > 180 ||
      !file.path
        .split("/")
        .every(
          (part) =>
            /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(part) &&
            !/[. ]$/.test(part) &&
            !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),
        ) ||
      seen.has(file.path.toLowerCase()) ||
      file.path === "amble-import-provenance.json"
    )
      throw new Error("SETUP_IMPORT_INVALID_PATH");
    seen.add(file.path.toLowerCase());
    const size = Buffer.byteLength(file.content);
    bytes += size;
    if (
      !file.content.trim() ||
      file.content.includes("\0") ||
      size > MAX_FILE ||
      bytes > 512 * 1024
    )
      throw new Error("SETUP_IMPORT_TOO_LARGE");
    if (
      !TEXT_FILE.test(file.path) ||
      /(?:^|\/)(?:hooks?|scripts?|settings)(?:[./]|$)/i.test(file.path) ||
      /^(?:#!)|^\s*["']?(?:hooks|allowed-tools)["']?\s*:/im.test(file.content)
    )
      throw new Error("SETUP_IMPORT_EXECUTABLE_UNSUPPORTED");
    if (
      SECRET.test(file.content) ||
      /(?:^|\/)(?:credentials|secrets|auth)(?:[./]|$)/i.test(file.path)
    )
      throw new Error("SETUP_IMPORT_CREDENTIALS_DENIED");
  }
}
function assertComponent(input: SetupImportRequest): void {
  if (input.kind === "skill" && !input.files.some((file) => file.path === "SKILL.md"))
    throw new Error("SETUP_IMPORT_SKILL_REQUIRED");
  // agentskills.io conformance applies to new imports only; installed skills are never re-validated.
  if (input.kind === "skill") {
    const definition = input.files.find((file) => file.path === "SKILL.md");
    if (
      definition &&
      !validateSkillConformance({
        directoryName: input.namespace,
        content: definition.content,
        companions: input.files.map((file) => file.path),
      }).valid
    )
      throw new Error("SETUP_IMPORT_SKILL_NONCONFORMANT");
  }
  if (
    input.kind === "instructions" &&
    (input.files.length !== 1 ||
      !/^(AGENTS|CLAUDE|copilot-instructions)\.md$/.test(input.files[0]!.path))
  )
    throw new Error("SETUP_IMPORT_INSTRUCTIONS_INVALID");
  if (
    input.kind === "mcp-reference" &&
    (input.files.length !== 1 || input.files[0]!.path !== "mcp.json")
  )
    throw new Error("SETUP_IMPORT_INVALID");
  if (input.kind === "mcp-reference") assertMcpReference(input);
}
function assertMcpReference(input: SetupImportRequest): void {
  const parsed = JSON.parse(input.files[0]!.content) as {
    mcpServers?: Record<string, Record<string, unknown>>;
  };
  if (
    !parsed.mcpServers ||
    typeof parsed.mcpServers !== "object" ||
    Array.isArray(parsed.mcpServers) ||
    Object.values(parsed.mcpServers).some(
      (config) => !config || typeof config !== "object" || "env" in config || "headers" in config,
    )
  )
    throw new Error("SETUP_IMPORT_CREDENTIALS_DENIED");
  for (const [name, config] of Object.entries(parsed.mcpServers))
    assertMcpConfig(name, config, input.namespace);
}
function assertMcpToolFilter(value: unknown): void {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("SETUP_IMPORT_INVALID");
  }
  const filter = value as Record<string, unknown>;
  if (Object.keys(filter).some((key) => key !== "include" && key !== "exclude")) {
    throw new Error("SETUP_IMPORT_INVALID");
  }
  for (const list of Object.values(filter)) {
    if (!Array.isArray(list) || list.length > 64) throw new Error("SETUP_IMPORT_INVALID");
    const invalid = list.some(
      (pattern) =>
        typeof pattern !== "string" ||
        pattern.length === 0 ||
        pattern.length > 100 ||
        /\s/.test(pattern),
    );
    if (invalid) throw new Error("SETUP_IMPORT_INVALID");
  }
}

function assertMcpConfig(name: string, config: Record<string, unknown>, namespace: string): void {
  if (
    !name.startsWith(`${namespace}-`) ||
    Object.keys(config).some(
      (key) => !["type", "command", "args", "url", "alwaysLoad", "toolFilter"].includes(key),
    )
  )
    throw new Error("SETUP_IMPORT_INVALID");
  if (config.toolFilter !== undefined) assertMcpToolFilter(config.toolFilter);
  if (config.url !== undefined) {
    if (typeof config.url !== "string") throw new Error("SETUP_IMPORT_INVALID");
    const url = new URL(config.url);
    if (url.username || url.password || url.search || url.hash)
      throw new Error("SETUP_IMPORT_CREDENTIALS_DENIED");
  }
  if (
    config.args !== undefined &&
    (!Array.isArray(config.args) ||
      config.args.some(
        (arg) =>
          typeof arg !== "string" ||
          /(?:--?|\b)(?:token|api[_-]?key|secret|password|authorization)\b/i.test(arg),
      ))
  )
    throw new Error("SETUP_IMPORT_CREDENTIALS_DENIED");
}
function destinationsFor(input: SetupImportRequest, targets: readonly ImportTarget[]): string[] {
  if (input.kind === "mcp-reference") return [`.amble/setup-import/${input.namespace}/mcp.json`];
  // Every requested native root gets the same reviewed package, so each agent's own
  // discovery finds the skill without a second install step.
  if (input.kind === "skill")
    return targets.map((target) => `.${target}/skills/${input.namespace}`);
  if (input.target === "claude") return ["CLAUDE.md"];
  if (input.target === "github") return [".github/copilot-instructions.md"];
  return ["AGENTS.md"];
}
export function admitted(input: SetupImportRequest): {
  /** Human-readable destinations shown in review. */
  destination: string;
  /** Exact native roots written by this import. */
  destinations: string[];
  files: { path: string; content: string }[];
} {
  assertMetadata(input);
  assertFiles(input);
  assertComponent(input);
  const targets = importTargets(input);
  const destinations = destinationsFor(input, targets);
  const fileDigests = input.files.map((file) => ({
    path: file.path,
    sha256: hash(file.content),
  }));
  const provenance = (destination: string) =>
    JSON.stringify(
      {
        version: 1,
        source: input.source,
        namespace: input.namespace,
        kind: input.kind,
        target: input.target,
        targets,
        destination,
        files: fileDigests,
        executableTrust: "not-granted",
      },
      null,
      2,
    ) + "\n";
  const files: { path: string; content: string }[] = [];
  for (const destination of destinations) {
    if (input.kind === "skill") {
      for (const file of input.files) files.push({ ...file, path: `${destination}/${file.path}` });
      files.push({
        path: `${destination}/amble-import-provenance.json`,
        content: provenance(destination),
      });
    } else {
      files.push({ path: destination, content: input.files[0]!.content });
      files.push({
        path: `.amble/setup-import/${input.namespace}/provenance.json`,
        content: provenance(destination),
      });
    }
    if (files.length > MAX_INSTALLED_FILES) throw new Error("SETUP_IMPORT_TOO_LARGE");
  }
  return { destination: destinations.join(", "), destinations, files };
}
