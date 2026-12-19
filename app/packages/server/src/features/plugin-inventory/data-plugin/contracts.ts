// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.

import { z } from "zod";

export const DATA_PLUGIN_MANIFEST_PATH = "plugin.json";

export const DATA_PLUGIN_ERROR_CODES = [
  "DATA_PLUGIN_INVALID",
  "DATA_PLUGIN_UNPINNED",
  "DATA_PLUGIN_TOO_LARGE",
  "DATA_PLUGIN_PATH",
  "DATA_PLUGIN_CANCELLED",
] as const;
export type DataPluginErrorCode = (typeof DATA_PLUGIN_ERROR_CODES)[number];

export class DataPluginError extends Error {
  readonly code: DataPluginErrorCode;

  constructor(code: DataPluginErrorCode, message: string) {
    super(message);
    this.name = "DataPluginError";
    this.code = code;
    Object.setPrototypeOf(this, DataPluginError.prototype);
  }
}

export interface DataPluginLimits {
  readonly maxFiles: number;
  readonly maxManifestBytes: number;
  readonly maxSkillBytes: number;
  readonly maxMcpServers: number;
  readonly maxSkills: number;
}

export const DATA_PLUGIN_LIMITS = {
  maxFiles: 500,
  maxManifestBytes: 64 * 1024,
  maxSkillBytes: 64 * 1024,
  maxMcpServers: 32,
  maxSkills: 64,
} as const satisfies DataPluginLimits;

export const PINNED_COMMIT_PATTERN = /^[0-9a-f]{40}$/;

export const PinnedCommitSchema = z
  .string()
  .regex(PINNED_COMMIT_PATTERN, "commit must be a full 40-character lowercase hexadecimal git SHA");

export function isPinnedCommit(value: unknown): value is string {
  return typeof value === "string" && PINNED_COMMIT_PATTERN.test(value);
}

export function assertPinnedCommit(commit: unknown): asserts commit is string {
  if (!isPinnedCommit(commit)) {
    throw new DataPluginError(
      "DATA_PLUGIN_UNPINNED",
      "A pinned source commit is required: pass the full 40-character lowercase hexadecimal git SHA, not a branch, tag, or short SHA.",
    );
  }
}

export function parsePinnedCommit(value: unknown): string {
  assertPinnedCommit(value);
  return value;
}

export const DATA_PLUGIN_MANIFEST_KEYS = [
  "name",
  "description",
  "version",
  "skills",
  "mcp",
] as const;
export type DataPluginManifestKey = (typeof DATA_PLUGIN_MANIFEST_KEYS)[number];

export const DATA_PLUGIN_DANGEROUS_KEYS = [
  "hooks",
  "scripts",
  "commands",
  "lifecycle",
  "lsp",
] as const;
export const DANGEROUS_MANIFEST_KEYS = [
  "hooks",
  "scripts",
  "commands",
  "lifecycle",
  "lsp",
] as const;
export const DANGEROUS_MCP_FIELDS = ["command", "args", "env", "stdio", "lsp"] as const;

const MAX_PATH_LENGTH = 512;
const FORBIDDEN_SEGMENT_CHARS = /[<>"|?*]/;

function validatePathSegment(segment: string): void {
  if (segment === "..") {
    throw new DataPluginError("DATA_PLUGIN_PATH", "Path must not contain '..' segments");
  }
  if (segment.length > 255) {
    throw new DataPluginError("DATA_PLUGIN_PATH", "Path segment is too long");
  }
  if (FORBIDDEN_SEGMENT_CHARS.test(segment)) {
    throw new DataPluginError("DATA_PLUGIN_PATH", "Path contains forbidden characters");
  }
  if (/[ .]$/.test(segment)) {
    throw new DataPluginError("DATA_PLUGIN_PATH", "Path segments must not end with a space or dot");
  }
  if (segment !== segment.trim()) {
    throw new DataPluginError(
      "DATA_PLUGIN_PATH",
      "Path segments must not have leading or trailing whitespace",
    );
  }
}

function validatePathInput(input: unknown): string {
  if (typeof input !== "string") {
    throw new DataPluginError("DATA_PLUGIN_PATH", "Path must be a string");
  }
  if (input.length === 0 || input.length > MAX_PATH_LENGTH) {
    throw new DataPluginError(
      "DATA_PLUGIN_PATH",
      `Path must be between 1 and ${MAX_PATH_LENGTH} characters`,
    );
  }
  if (/\p{Cc}/u.test(input)) {
    throw new DataPluginError("DATA_PLUGIN_PATH", "Path contains control characters");
  }
  if (input.includes("\\")) {
    throw new DataPluginError("DATA_PLUGIN_PATH", "Path must use forward slashes, not backslashes");
  }
  if (input.startsWith("/")) {
    throw new DataPluginError("DATA_PLUGIN_PATH", "Path must be relative, not absolute");
  }
  if (input.startsWith("~")) {
    throw new DataPluginError("DATA_PLUGIN_PATH", "Path must not start with '~'");
  }
  if (input.includes(":")) {
    throw new DataPluginError(
      "DATA_PLUGIN_PATH",
      "Path must not contain ':' (drive letters and streams are rejected)",
    );
  }
  if (input !== input.trim()) {
    throw new DataPluginError(
      "DATA_PLUGIN_PATH",
      "Path must not have leading or trailing whitespace",
    );
  }
  return input;
}

/**
 * Strict path normalization used for snapshot file-map keys: empty segments and
 * "." segments are rejected.
 */
export function normalizeDataPluginPath(input: unknown): string {
  const raw = validatePathInput(input);
  const segments = raw.split("/");
  for (const segment of segments) {
    if (segment.length === 0) {
      throw new DataPluginError("DATA_PLUGIN_PATH", "Path must not contain empty segments");
    }
    if (segment === ".") {
      throw new DataPluginError("DATA_PLUGIN_PATH", "Path must not contain '.' or '..' segments");
    }
    validatePathSegment(segment);
  }
  return segments.join("/");
}

/**
 * Normalizes a safe relative path, skipping empty and "." segments.
 * Rejects traversal, absolute/colon/tilde paths, whitespace, control characters,
 * backslashes, and segments ending in a dot or space.
 */
export function normalizeSafeRelativePath(input: string): string {
  const raw = validatePathInput(input);
  const segments: string[] = [];
  for (const segment of raw.split("/")) {
    if (segment.length === 0 || segment === ".") continue;
    validatePathSegment(segment);
    segments.push(segment);
  }
  if (segments.length === 0) {
    throw new DataPluginError("DATA_PLUGIN_PATH", "Path must contain at least one segment");
  }
  return segments.join("/");
}

export function isSafeDataPluginPath(value: unknown): value is string {
  try {
    normalizeSafeRelativePath(value as string);
    return true;
  } catch (error) {
    if (error instanceof DataPluginError) return false;
    throw error;
  }
}

export const SafeRelativePathSchema = z.string().transform((value, ctx) => {
  try {
    return normalizeSafeRelativePath(value);
  } catch (error) {
    ctx.addIssue({
      code: "custom",
      message: error instanceof DataPluginError ? error.message : "Invalid relative path",
    });
    return value;
  }
});

export type RemoteHttpsUrlValidation = { ok: true; url: string } | { ok: false; reason: string };

const CREDENTIAL_QUERY_KEY_PATTERN =
  /(token|secret|passw|api[-_]?key|^key$|auth|credential|signature|^sig$)/i;

function ipv4Octets(host: string): number[] | null {
  const parts = host.split(".");
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const value = Number(part);
    if (value > 255) return null;
    octets.push(value);
  }
  return octets;
}

function classifyIpv6(ip: string): string | null {
  const lower = ip.toLowerCase();
  if (lower.includes("%")) return "IPv6 zone identifiers are not allowed";
  if (lower === "::1" || lower === "::") return "loopback";
  if (lower.startsWith("::ffff:")) return "IPv4-mapped IPv6 addresses are not allowed";
  const first = lower.split(":")[0];
  if (/^[0-9a-f]{1,4}$/.test(first)) {
    const value = parseInt(first, 16);
    if (value >= 0xfc00 && value <= 0xfdff) return "private";
    if (value >= 0xfe80 && value <= 0xfebf) return "link-local";
    if (value >= 0xff00) return "multicast";
  }
  if (lower.startsWith("ff")) return "multicast";
  return null;
}

// eslint-disable-next-line complexity -- one bounded hostname classification table.
function inspectHostname(hostname: string): string | null {
  let host = hostname.toLowerCase();
  if (host.startsWith("[") && host.endsWith("]")) {
    host = host.slice(1, -1);
  }
  host = host.replace(/\.$/, "");
  if (host.length === 0) return "MCP URL host is empty";

  if (host === "localhost" || host.endsWith(".localhost")) {
    return "MCP URL must point to a remote public host, not localhost";
  }
  if (host.endsWith(".local")) {
    return "MCP URL must point to a remote public host, not a .local address";
  }
  if (host.endsWith(".internal")) {
    return "MCP URL must point to a remote public host, not an .internal address";
  }
  if (
    host.endsWith(".home.arpa") ||
    host.endsWith(".lan") ||
    host.endsWith(".home") ||
    host.endsWith(".localdomain")
  ) {
    return "MCP URL must point to a remote public host, not a local address";
  }

  if (host.includes(":")) {
    const ipv6Issue = classifyIpv6(host);
    if (ipv6Issue !== null) {
      return `MCP URL must point to a remote public host, not a ${ipv6Issue} address`;
    }
    return null;
  }

  const octets = ipv4Octets(host);
  if (octets !== null) {
    const [a, b] = octets;
    if (a === 127 || a === 0) {
      return "MCP URL must point to a remote public host, not a loopback address";
    }
    if (
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return "MCP URL must point to a remote public host, not a private address";
    }
    if (a === 169 && b === 254) {
      return "MCP URL must point to a remote public host, not a link-local address";
    }
    if (a >= 224) {
      return "MCP URL must point to a remote public host, not a multicast or reserved address";
    }
    return null;
  }

  if (!host.includes(".")) {
    return "MCP URL must point to a remote public host, not a single-label host";
  }
  return null;
}

export function inspectRemoteMcpHttpsUrl(value: unknown): RemoteHttpsUrlValidation {
  if (typeof value !== "string" || value.length === 0) {
    return { ok: false, reason: "MCP URL must be a non-empty HTTPS URL" };
  }
  if (value.length > 2048) {
    return { ok: false, reason: "MCP URL must be a HTTPS URL of at most 2048 characters" };
  }
  if (/\p{Cc}/u.test(value)) {
    return { ok: false, reason: "MCP URL must not contain control characters" };
  }
  if (/\s/.test(value)) {
    return { ok: false, reason: "MCP URL must not contain whitespace" };
  }
  if (value.includes("\\")) {
    return { ok: false, reason: "MCP URL must not contain backslashes" };
  }
  const authorityMatch = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/([^/?#]*)/.exec(value);
  const rawAuthority = authorityMatch?.[1] ?? "";
  if (rawAuthority.includes("@")) {
    return { ok: false, reason: "MCP URL must not contain credentials" };
  }
  if (value.includes("#")) {
    return { ok: false, reason: "MCP URL must not contain a fragment" };
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, reason: "MCP URL is not a valid URL" };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "MCP URL must use HTTPS; other schemes are not accepted" };
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return { ok: false, reason: "MCP URL must not contain credentials" };
  }
  if (parsed.hash !== "") {
    return { ok: false, reason: "MCP URL must not contain a fragment" };
  }
  for (const key of parsed.searchParams.keys()) {
    if (CREDENTIAL_QUERY_KEY_PATTERN.test(key)) {
      return { ok: false, reason: `MCP URL query must not include credential-like key '${key}'` };
    }
  }
  if (parsed.hostname.length === 0) {
    return { ok: false, reason: "MCP URL must include a hostname" };
  }
  const hostIssue = inspectHostname(parsed.hostname);
  if (hostIssue !== null) {
    return { ok: false, reason: hostIssue };
  }
  return { ok: true, url: value };
}

export function validateRemoteHttpsUrl(value: unknown): RemoteHttpsUrlValidation {
  return inspectRemoteMcpHttpsUrl(value);
}

export const RemoteMcpUrlSchema = z.string().superRefine((value, ctx) => {
  const result = inspectRemoteMcpHttpsUrl(value);
  if (!result.ok) {
    ctx.addIssue({ code: "custom", message: result.reason });
  }
});

export const RemoteHttpsUrlSchema = RemoteMcpUrlSchema;

export const PluginMcpServerSchema = z
  .object({
    name: z
      .string()
      .min(1)
      .max(100)
      .refine((value) => value.trim().length > 0, "MCP server name must not be blank"),
    url: RemoteMcpUrlSchema,
  })
  .strict();
export type PluginMcpServer = z.infer<typeof PluginMcpServerSchema>;
export const McpServerSchema = PluginMcpServerSchema;

const PluginNameSchema = z
  .string()
  .min(1)
  .max(120)
  .refine((value) => value.trim().length > 0, "Plugin name must not be blank");
const PluginDescriptionSchema = z.string().max(4000);
const PluginVersionSchema = z
  .string()
  .min(1)
  .max(100)
  .refine((value) => value.trim().length > 0, "Plugin version must not be blank");

export const DataPluginMcpServerSchema = z.strictObject({
  name: PluginNameSchema,
  url: RemoteHttpsUrlSchema,
});
export type DataPluginMcpServerManifest = z.infer<typeof DataPluginMcpServerSchema>;

export const DataPluginManifestCoreSchema = z.strictObject({
  name: PluginNameSchema,
  description: PluginDescriptionSchema.optional(),
  version: PluginVersionSchema,
  skills: z.array(z.string()).optional(),
  mcp: z.array(z.unknown()).optional(),
});
export type DataPluginManifestCore = z.infer<typeof DataPluginManifestCoreSchema>;

export const PluginManifestSchema = z
  .object({
    name: z
      .string()
      .min(1)
      .max(100)
      .refine((value) => value.trim().length > 0, "Plugin name must not be blank"),
    description: z.string().max(4000).optional(),
    version: z.string().min(1).max(100).optional(),
    skills: z.array(z.unknown()).default([]),
    mcp: z.array(z.unknown()).default([]),
  })
  .passthrough();
export type PluginManifest = z.infer<typeof PluginManifestSchema>;

export const DataPluginManifestSchema = z.strictObject({
  name: PluginNameSchema,
  description: PluginDescriptionSchema.optional(),
  version: PluginVersionSchema,
  skills: z.array(SafeRelativePathSchema).max(DATA_PLUGIN_LIMITS.maxSkills).optional(),
  mcp: z.array(DataPluginMcpServerSchema).max(DATA_PLUGIN_LIMITS.maxMcpServers).optional(),
});
export type DataPluginManifest = z.infer<typeof DataPluginManifestSchema>;

export interface PluginManifestSummary {
  name: string;
  description?: string;
  version?: string;
}

export interface DataPluginMcpServer {
  name: string;
  url: string;
}

export interface DataPluginSkill {
  path: string;
  content: string;
}

export interface DataPluginSkippedPart {
  part: string;
  reason: string;
}

export interface DataPluginPreview {
  commit: string;
  manifest: PluginManifestSummary;
  accepted: {
    mcpServers: DataPluginMcpServer[];
    skills: DataPluginSkill[];
  };
  skipped: DataPluginSkippedPart[];
}

export interface PreviewDataPluginInput {
  files: Record<string, string>;
  commit: string;
  limits?: Partial<DataPluginLimits>;
  signal?: AbortSignal;
}

export interface GithubPluginRepo {
  readonly owner: string;
  readonly repo: string;
  readonly commit?: string;
}

const GITHUB_OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const GITHUB_REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

function githubUrlError(message: string): never {
  throw new DataPluginError("DATA_PLUGIN_INVALID", message);
}

// eslint-disable-next-line complexity -- one canonical GitHub URL grammar keeps the rejection reasons local.
export function parseGithubPluginUrl(rawUrl: string): GithubPluginRepo {
  if (typeof rawUrl !== "string" || rawUrl.length === 0 || rawUrl.length > 512) {
    return githubUrlError(
      "GitHub plugin URL must be a non-empty https://github.com/owner/repo URL",
    );
  }
  if (rawUrl !== rawUrl.trim() || /\s/.test(rawUrl)) {
    return githubUrlError("GitHub plugin URL must not contain whitespace");
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return githubUrlError("GitHub plugin URL is not a valid URL");
  }
  if (parsed.protocol !== "https:") {
    return githubUrlError("GitHub plugin URL must use https://");
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return githubUrlError("GitHub plugin URL must not contain credentials");
  }
  if (parsed.port !== "") {
    return githubUrlError("GitHub plugin URL must not include a port");
  }
  if (parsed.hostname !== "github.com") {
    return githubUrlError("GitHub plugin URL must point to github.com");
  }
  if (parsed.search !== "" || parsed.hash !== "") {
    return githubUrlError("GitHub plugin URL must not include a query or fragment");
  }
  let pathname = parsed.pathname;
  if (pathname.endsWith("/")) pathname = pathname.slice(0, -1);
  const segments = pathname.split("/");
  if (segments[0] !== "") {
    return githubUrlError("GitHub plugin URL has an invalid path");
  }
  if (segments.length !== 3) {
    return githubUrlError(
      "GitHub plugin URL must be https://github.com/owner/repo with no extra path; pass the pinned commit separately",
    );
  }
  const owner = segments[1];
  let repo = segments[2];
  if (!GITHUB_OWNER_PATTERN.test(owner)) {
    return githubUrlError("GitHub plugin URL has an invalid owner name");
  }
  if (repo.endsWith(".git")) repo = repo.slice(0, -4);
  if (!GITHUB_REPO_PATTERN.test(repo) || repo === "." || repo === "..") {
    return githubUrlError("GitHub plugin URL has an invalid repository name");
  }
  return { owner, repo };
}

export interface DataPluginManifestSummary {
  name: string;
  description?: string;
  version: string;
}

export interface AcceptedDataPluginMcpServer {
  name: string;
  url: string;
}

export interface AcceptedDataPluginSkill {
  path: string;
  content: string;
  bytes: number;
}

export interface SkippedDataPluginPart {
  part: string;
  reason: string;
}

export interface AcceptedDataPlugin {
  mcpServers: AcceptedDataPluginMcpServer[];
  skills: AcceptedDataPluginSkill[];
}

export interface AcceptedDataPluginPreview {
  commit: string;
  manifest: DataPluginManifestSummary;
  accepted: AcceptedDataPlugin;
  skipped: SkippedDataPluginPart[];
}
