// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.

import { Buffer } from "node:buffer";
import {
  DATA_PLUGIN_DANGEROUS_KEYS,
  DATA_PLUGIN_LIMITS,
  DATA_PLUGIN_MANIFEST_KEYS,
  DATA_PLUGIN_MANIFEST_PATH,
  DataPluginError,
  DataPluginManifestCoreSchema,
  normalizeDataPluginPath,
  parsePinnedCommit,
  validateRemoteHttpsUrl,
  type AcceptedDataPluginMcpServer,
  type AcceptedDataPluginSkill,
  type DataPluginLimits,
  type DataPluginManifestSummary,
  type DataPluginPreview,
  type PreviewDataPluginInput,
  type SkippedDataPluginPart,
} from "./contracts.js";

const MANIFEST_KEY_SET = new Set<string>(DATA_PLUGIN_MANIFEST_KEYS);
const DANGEROUS_KEY_SET = new Set<string>(DATA_PLUGIN_DANGEROUS_KEYS);
const DISCOVERED_SKILL_PATTERN = /^skills\/[^/]+\/SKILL\.md$/;
const SKILL_FILENAME = "SKILL.md";
const LOCAL_OR_STDIO_MCP_FIELDS = new Set(["command", "args", "env", "cwd", "stdio"]);
const CREDENTIAL_MCP_FIELDS = new Set([
  "headers",
  "authorization",
  "token",
  "oauth",
  "clientId",
  "clientSecret",
  "apiKey",
  "api_key",
]);

type MutableLimits = { -readonly [K in keyof DataPluginLimits]: DataPluginLimits[K] };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function utf8ByteLength(value: string): number {
  return Buffer.byteLength(value, "utf8");
}

function formatIssues(error: {
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>;
}): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.map((segment) => String(segment)).join(".");
      return path.length > 0 ? `${path}: ${issue.message}` : issue.message;
    })
    .join("; ");
}

function resolveLimits(overrides: Partial<DataPluginLimits> | undefined): DataPluginLimits {
  if (overrides === undefined) return DATA_PLUGIN_LIMITS;
  if (!isPlainObject(overrides)) {
    throw new DataPluginError("DATA_PLUGIN_INVALID", "Preview limits must be an object");
  }
  const resolved: MutableLimits = { ...DATA_PLUGIN_LIMITS };
  for (const key of Object.keys(resolved) as Array<keyof DataPluginLimits>) {
    const value = (overrides as Record<string, unknown>)[key];
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
      throw new DataPluginError(
        "DATA_PLUGIN_INVALID",
        `Preview limit '${key}' must be a non-negative integer`,
      );
    }
    (resolved as Record<string, number>)[key] = value;
  }
  return resolved;
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw new DataPluginError("DATA_PLUGIN_CANCELLED", "Data plugin preview was cancelled");
  }
}

function mcpLabel(entry: Record<string, unknown>, index: number): string {
  if (typeof entry.name === "string") {
    const name = entry.name.trim();
    if (/^[A-Za-z0-9._-]{1,64}$/.test(name)) return `mcp[${name}]`;
  }
  return `mcp[${index}]`;
}

// eslint-disable-next-line complexity -- one bounded preview pipeline keeps accepted and skipped parts together.
export function previewDataPlugin(input: PreviewDataPluginInput): DataPluginPreview {
  if (!isPlainObject(input)) {
    throw new DataPluginError(
      "DATA_PLUGIN_INVALID",
      "Preview input must be an object with files and commit",
    );
  }
  const commit = parsePinnedCommit(input.commit);
  const limits = resolveLimits(input.limits);
  const signal = input.signal;
  throwIfAborted(signal);
  if (!isPlainObject(input.files)) {
    throw new DataPluginError(
      "DATA_PLUGIN_INVALID",
      "Preview input files must be a record of relative path to text content",
    );
  }
  const entries = Object.entries(input.files);
  if (entries.length > limits.maxFiles) {
    throw new DataPluginError(
      "DATA_PLUGIN_TOO_LARGE",
      `Plugin snapshot has ${entries.length} files, exceeding the ${limits.maxFiles}-file limit`,
    );
  }
  const files = new Map<string, string>();
  for (const [rawPath, content] of entries) {
    throwIfAborted(signal);
    const path = normalizeDataPluginPath(rawPath);
    if (typeof content !== "string") {
      throw new DataPluginError("DATA_PLUGIN_INVALID", `File '${path}' must contain text content`);
    }
    files.set(path, content);
  }
  const manifestText = files.get(DATA_PLUGIN_MANIFEST_PATH);
  if (manifestText === undefined) {
    throw new DataPluginError(
      "DATA_PLUGIN_INVALID",
      "plugin.json is missing from the plugin snapshot root",
    );
  }
  const manifestBytes = utf8ByteLength(manifestText);
  if (manifestBytes > limits.maxManifestBytes) {
    throw new DataPluginError(
      "DATA_PLUGIN_TOO_LARGE",
      `plugin.json is ${manifestBytes} bytes, exceeding the ${limits.maxManifestBytes}-byte limit`,
    );
  }
  let rawManifest: unknown;
  try {
    rawManifest = JSON.parse(manifestText);
  } catch {
    throw new DataPluginError("DATA_PLUGIN_INVALID", "plugin.json is not valid JSON");
  }
  if (!isPlainObject(rawManifest)) {
    throw new DataPluginError("DATA_PLUGIN_INVALID", "plugin.json must contain a JSON object");
  }
  const skipped: SkippedDataPluginPart[] = [];
  for (const key of DATA_PLUGIN_DANGEROUS_KEYS) {
    if (!hasOwn(rawManifest, key)) continue;
    skipped.push({
      part: key,
      reason: `Executable plugin part '${key}' is not supported; data plugins never execute code`,
    });
  }
  for (const key of Object.keys(rawManifest).sort()) {
    if (MANIFEST_KEY_SET.has(key) || DANGEROUS_KEY_SET.has(key)) continue;
    skipped.push({
      part: key,
      reason: `Unsupported top-level plugin.json key '${key}'; it is not part of the data plugin preview`,
    });
  }
  const coreInput: Record<string, unknown> = {};
  for (const key of DATA_PLUGIN_MANIFEST_KEYS) {
    if (hasOwn(rawManifest, key)) coreInput[key] = rawManifest[key];
  }
  const parsedCore = DataPluginManifestCoreSchema.safeParse(coreInput);
  if (!parsedCore.success) {
    throw new DataPluginError(
      "DATA_PLUGIN_INVALID",
      `plugin.json is invalid: ${formatIssues(parsedCore.error)}`,
    );
  }
  const core = parsedCore.data;
  const manifest: DataPluginManifestSummary = {
    name: core.name,
    ...(core.description !== undefined ? { description: core.description } : {}),
    version: core.version,
  };
  const rawMcp = core.mcp ?? [];
  if (rawMcp.length > limits.maxMcpServers) {
    throw new DataPluginError(
      "DATA_PLUGIN_TOO_LARGE",
      `plugin.json declares ${rawMcp.length} MCP servers, exceeding the ${limits.maxMcpServers}-server limit`,
    );
  }
  const mcpServers: AcceptedDataPluginMcpServer[] = [];
  const seenMcpNames = new Set<string>();
  rawMcp.forEach((rawEntry, index) => {
    throwIfAborted(signal);
    if (!isPlainObject(rawEntry)) {
      throw new DataPluginError(
        "DATA_PLUGIN_INVALID",
        `plugin.json mcp[${index}] must be an object`,
      );
    }
    const label = mcpLabel(rawEntry, index);
    const unsupportedFields = Object.keys(rawEntry)
      .filter((key) => key !== "name" && key !== "url")
      .sort();
    if (unsupportedFields.length > 0) {
      const hasLocalOrStdio =
        unsupportedFields.some((field) => LOCAL_OR_STDIO_MCP_FIELDS.has(field)) ||
        rawEntry.type === "stdio" ||
        rawEntry.transport === "stdio";
      const hasCredentialField = unsupportedFields.some((field) =>
        CREDENTIAL_MCP_FIELDS.has(field),
      );
      let reason: string;
      if (hasLocalOrStdio) {
        reason = `Local/stdio MCP servers are not supported; only remote HTTPS MCP servers are accepted (unsupported fields: ${unsupportedFields.join(", ")})`;
      } else if (hasCredentialField) {
        reason = `Credentials and headers are not accepted in plugin.json (unsupported fields: ${unsupportedFields.join(", ")})`;
      } else {
        reason = `Unsupported MCP server fields: ${unsupportedFields.join(", ")}`;
      }

      skipped.push({ part: label, reason });
      return;
    }
    if (
      typeof rawEntry.name !== "string" ||
      rawEntry.name.trim().length === 0 ||
      rawEntry.name.trim().length > 120
    ) {
      throw new DataPluginError(
        "DATA_PLUGIN_INVALID",
        `plugin.json ${label}.name must be a non-empty string of at most 120 characters`,
      );
    }
    if (typeof rawEntry.url !== "string") {
      throw new DataPluginError("DATA_PLUGIN_INVALID", `plugin.json ${label}.url must be a string`);
    }
    const name = rawEntry.name.trim();
    const urlResult = validateRemoteHttpsUrl(rawEntry.url);
    if (!urlResult.ok) {
      skipped.push({ part: label, reason: urlResult.reason });
      return;
    }
    if (seenMcpNames.has(name)) {
      skipped.push({ part: label, reason: `Duplicate MCP server name '${name}'` });
      return;
    }
    seenMcpNames.add(name);
    mcpServers.push({ name, url: urlResult.url });
  });
  const rawSkillPaths: string[] =
    core.skills !== undefined
      ? core.skills
      : [...files.keys()].filter((path) => DISCOVERED_SKILL_PATTERN.test(path)).sort();
  if (rawSkillPaths.length > limits.maxSkills) {
    throw new DataPluginError(
      "DATA_PLUGIN_TOO_LARGE",
      `Plugin declares ${rawSkillPaths.length} skills, exceeding the ${limits.maxSkills}-skill limit`,
    );
  }
  const skills: AcceptedDataPluginSkill[] = [];
  const seenSkillPaths = new Set<string>();
  rawSkillPaths.forEach((rawSkillPath, index) => {
    throwIfAborted(signal);
    let path: string;
    try {
      path = normalizeDataPluginPath(rawSkillPath);
    } catch (error) {
      const detail = error instanceof DataPluginError ? error.message : "Invalid relative path";
      const compactPath = rawSkillPath.replace(/\p{Cc}/gu, "?").slice(0, 80);
      skipped.push({
        part: `skills[${index}]`,
        reason: `Unsafe skill path '${compactPath.length > 0 ? compactPath : "(empty)"}': ${detail}`,
      });
      return;
    }
    if (path.split("/").pop() !== SKILL_FILENAME) {
      skipped.push({ part: path, reason: `Skill path must point to a ${SKILL_FILENAME} file` });
      return;
    }
    if (seenSkillPaths.has(path)) return;
    seenSkillPaths.add(path);
    const content = files.get(path);
    if (content === undefined) {
      skipped.push({ part: path, reason: "Skill file is missing from the plugin snapshot" });
      return;
    }
    if (content.includes("\u0000")) {
      skipped.push({
        part: path,
        reason: "Skill file contains NUL characters and is not valid markdown text",
      });
      return;
    }
    const bytes = utf8ByteLength(content);
    if (bytes > limits.maxSkillBytes) {
      skipped.push({
        part: path,
        reason: `Skill file is ${bytes} bytes, exceeding the ${limits.maxSkillBytes}-byte limit`,
      });
      return;
    }
    skills.push({ path, content, bytes });
  });
  return {
    commit,
    manifest,
    accepted: { mcpServers, skills },
    skipped,
  };
}
