// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { McpServerConfig, McpToolFilter } from "@getpaseo/protocol/agent-types";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import {
  AMBLE_MCP_SERVER_NAME,
  isAmbleMcpServerName,
} from "@getpaseo/protocol/tool-name-normalization";

/**
 * Draft state for the add/edit sheet. Pure: the sheet owns the React state and this
 * module owns what a draft means, so validation is testable without a renderer and a
 * half-typed field can never be submitted by accident.
 */

export type McpServerType = "local" | "remote";
export type McpRemoteTransport = "http" | "sse";

/** Echoed back to the host to mean "keep what is stored". Matches the host constant. */
export const SAVED_SECRET_PLACEHOLDER = "•••• (saved)";

/** Amble injects its own agent tools under this name; see server `features/mcp/mcp-servers`. */
export const RESERVED_SERVER_NAME = AMBLE_MCP_SERVER_NAME;

const NAME_PATTERN = /^[A-Za-z0-9_-]+$/;
const SECRET_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
/** A name agents read in a tool call, so it stays short and unambiguous. */
const MAX_NAME_LENGTH = 100;

export interface SecretDraft {
  id: string;
  key: string;
  value: string;
  revealed: boolean;
}

export interface McpServerDraft {
  type: McpServerType;
  name: string;
  /** Validation runs on blur, not on every keystroke, so a half-typed name is not scolded. */
  nameTouched: boolean;
  command: string;
  /** One argument per line. A line with spaces is one argument, not a shell parse. */
  argsText: string;
  env: SecretDraft[];
  url: string;
  transport: McpRemoteTransport;
  headers: SecretDraft[];
  alwaysLoad: boolean;
  /** One tool-name glob per line. Include keeps matching tools; exclude removes matching tools. */
  toolFilterInclude: string;
  toolFilterExclude: string;
  advancedOpen: boolean;
}

export type McpValidationCode =
  | "nameRequired"
  | "nameInvalid"
  | "nameReserved"
  | "nameDuplicate"
  | "commandRequired"
  | "urlRequired"
  | "urlInsecure"
  | "urlInvalid"
  | "secretKeyInvalid"
  | "secretValueRequired"
  | "toolFilterInvalid";

export type McpValidationField = "name" | "command" | "url" | "env" | "headers" | "toolFilter";

export interface McpValidationIssue {
  field: McpValidationField;
  code: McpValidationCode;
}

export interface McpValidationResult {
  issues: McpValidationIssue[];
  /** The order a person reads the form, so "first unmet requirement" is the topmost one. */
  firstUnmet: McpValidationIssue | null;
  /** The wire config, or null when the draft cannot be submitted. */
  config: McpServerConfig | null;
}

let secretDraftId = 0;
function nextSecretId(): string {
  secretDraftId += 1;
  return `secret-${secretDraftId}`;
}

export function createSecretDraft(key = "", value = ""): SecretDraft {
  return { id: nextSecretId(), key, value, revealed: false };
}

export function emptyMcpServerDraft(): McpServerDraft {
  return {
    type: "local",
    name: "",
    nameTouched: false,
    command: "",
    argsText: "",
    env: [],
    url: "",
    transport: "http",
    headers: [],
    alwaysLoad: false,
    toolFilterInclude: "",
    toolFilterExclude: "",
    advancedOpen: false,
  };
}

/**
 * Start an edit from what the host returned. Secrets are masked, so an env or header
 * value arrives as the placeholder and is only replaced when the person types a new
 * one. The name cannot be renamed through edit; changing it is a remove and an add.
 */
export function draftFromSummary(summary: McpServerSummary): McpServerDraft {
  const base = emptyMcpServerDraft();
  return {
    ...base,
    type: summary.transport === "stdio" ? "local" : "remote",
    name: summary.name,
    nameTouched: true,
    // Only the first command token is editable here; the rest stays in the argument
    // list so a saved server round-trips instead of being reshaped on open.
    command: summary.command?.split(" ")[0] ?? "",
    argsText: (summary.command?.split(" ").slice(1) ?? []).join("\n"),
    env: summary.envNames.map((key) => createSecretDraft(key, SAVED_SECRET_PLACEHOLDER)),
    // A remote server reopens on the URL the host stored, not on its bare host, so
    // saving without an edit does not drop the path.
    url: summary.url ?? "",
    transport: summary.transport === "sse" ? "sse" : "http",
    headers: summary.headerNames.map((key) => createSecretDraft(key, SAVED_SECRET_PLACEHOLDER)),
    alwaysLoad: summary.alwaysLoad,
    toolFilterInclude: (summary.toolFilter?.include ?? []).join("\n"),
    toolFilterExclude: (summary.toolFilter?.exclude ?? []).join("\n"),
    advancedOpen: summary.alwaysLoad || !!summary.toolFilter,
  };
}

export function parseArgumentLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/** One tool-name glob per line, trimmed, with duplicates removed. */
export function parseToolPatterns(text: string): string[] {
  return [...new Set(parseToolPatternsUnsafe(text))];
}

function parseToolPatternsUnsafe(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function validToolPatterns(text: string): string[] {
  const patterns = parseToolPatternsUnsafe(text);
  const invalid =
    patterns.length > 64 || patterns.some((pattern) => pattern.length > 100 || /\s/.test(pattern));
  return invalid ? [] : [...new Set(patterns)];
}

export function toolFilterFromDraft(draft: {
  toolFilterInclude: string;
  toolFilterExclude: string;
}): McpToolFilter | null {
  const include = validToolPatterns(draft.toolFilterInclude);
  const exclude = validToolPatterns(draft.toolFilterExclude);
  if (include.length === 0 && exclude.length === 0) return null;
  return {
    ...(include.length > 0 ? { include } : {}),
    ...(exclude.length > 0 ? { exclude } : {}),
  };
}

function invalidToolFilter(draft: {
  toolFilterInclude: string;
  toolFilterExclude: string;
}): boolean {
  for (const text of [draft.toolFilterInclude, draft.toolFilterExclude]) {
    const patterns = parseToolPatternsUnsafe(text);
    if (
      patterns.length > 64 ||
      patterns.some((pattern) => pattern.length > 100 || /\s/.test(pattern))
    )
      return true;
  }
  return false;
}

function collectSecrets(rows: readonly SecretDraft[]): {
  values: Record<string, string>;
  issues: McpValidationIssue[];
} {
  const values: Record<string, string> = {};
  const issues: McpValidationIssue[] = [];
  for (const row of rows) {
    const key = row.key.trim();
    // A blank row is a row being added, not an error; it is simply not submitted.
    if (key.length === 0 && row.value.trim().length === 0) continue;
    if (!SECRET_KEY_PATTERN.test(key)) {
      issues.push({ field: "env", code: "secretKeyInvalid" });
      continue;
    }
    if (row.value.trim().length === 0) {
      issues.push({ field: "env", code: "secretValueRequired" });
      continue;
    }
    values[key] = row.value;
  }
  return { values, issues };
}

/** http is allowed only for loopback, where the connection never leaves the machine. */
export function validateRemoteUrl(raw: string): McpValidationIssue | null {
  const url = raw.trim();
  if (url.length === 0) return { field: "url", code: "urlRequired" };
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { field: "url", code: "urlInvalid" };
  }
  const loopback = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(loopback && parsed.protocol === "http:")) {
    return { field: "url", code: "urlInsecure" };
  }
  return null;
}

function nameIssues(rawName: string, existingNames: ReadonlySet<string>): McpValidationIssue[] {
  const name = rawName.trim();
  if (name.length === 0) return [{ field: "name", code: "nameRequired" }];
  if (name.length > MAX_NAME_LENGTH || !NAME_PATTERN.test(name)) {
    return [{ field: "name", code: "nameInvalid" }];
  }
  if (isAmbleMcpServerName(name)) return [{ field: "name", code: "nameReserved" }];
  return existingNames.has(name) ? [{ field: "name", code: "nameDuplicate" }] : [];
}

function commonConfigFields(draft: McpServerDraft, toolFilter: McpToolFilter | null) {
  return {
    ...(draft.alwaysLoad ? { alwaysLoad: true } : {}),
    ...(toolFilter ? { toolFilter } : {}),
  };
}

function localServerConfig(
  draft: McpServerDraft,
  toolFilter: McpToolFilter | null,
): { config: McpServerConfig | null; issues: McpValidationIssue[] } {
  const issues: McpValidationIssue[] = [];
  const command = draft.command.trim();
  if (command.length === 0) issues.push({ field: "command", code: "commandRequired" });
  const env = collectSecrets(draft.env);
  issues.push(...env.issues.map((issue) => ({ ...issue, field: "env" as const })));
  if (command.length === 0 || env.issues.length > 0) return { config: null, issues };
  const args = parseArgumentLines(draft.argsText);
  return {
    config: {
      type: "stdio",
      command,
      ...(args.length > 0 ? { args } : {}),
      ...(Object.keys(env.values).length > 0 ? { env: env.values } : {}),
      ...commonConfigFields(draft, toolFilter),
    },
    issues,
  };
}

function remoteServerConfig(
  draft: McpServerDraft,
  toolFilter: McpToolFilter | null,
): { config: McpServerConfig | null; issues: McpValidationIssue[] } {
  const issues: McpValidationIssue[] = [];
  const urlIssue = validateRemoteUrl(draft.url);
  if (urlIssue) issues.push(urlIssue);
  const headers = collectSecrets(draft.headers);
  issues.push(...headers.issues.map((issue) => ({ ...issue, field: "headers" as const })));
  if (urlIssue || headers.issues.length > 0) return { config: null, issues };
  return {
    config: {
      type: draft.transport,
      url: draft.url.trim(),
      ...(Object.keys(headers.values).length > 0 ? { headers: headers.values } : {}),
      ...commonConfigFields(draft, toolFilter),
    },
    issues,
  };
}

export function validateMcpServerDraft(
  draft: McpServerDraft,
  options: { existingNames?: readonly string[] } = {},
): McpValidationResult {
  const existing = new Set(options.existingNames ?? []);
  const issues: McpValidationIssue[] = nameIssues(draft.name, existing);
  const toolFilterInvalid = invalidToolFilter(draft);
  if (toolFilterInvalid) issues.push({ field: "toolFilter", code: "toolFilterInvalid" });
  const toolFilter = toolFilterInvalid ? null : toolFilterFromDraft(draft);
  const built =
    draft.type === "local"
      ? localServerConfig(draft, toolFilter)
      : remoteServerConfig(draft, toolFilter);
  issues.push(...built.issues);

  const order: McpValidationField[] = ["name", "command", "url", "env", "headers", "toolFilter"];
  const firstUnmet =
    order.map((field) => issues.find((issue) => issue.field === field)).find(Boolean) ?? null;
  return { issues, firstUnmet, config: issues.length === 0 ? built.config : null };
}

export function issueFor(
  result: McpValidationResult,
  field: McpValidationField,
): McpValidationIssue | null {
  return result.issues.find((issue) => issue.field === field) ?? null;
}

export type McpLaunchDiffChange =
  | { kind: "transport"; before: string; after: string }
  | { kind: "command"; before: string; after: string }
  | { kind: "url"; before: string; after: string }
  | { kind: "alwaysLoad"; before: boolean; after: boolean }
  | { kind: "toolFilter"; before: string; after: string }
  | {
      kind: "secret";
      field: "env" | "headers";
      action: "add" | "remove" | "replace";
      name: string;
    };

export interface McpLaunchDiff {
  changed: boolean;
  changes: McpLaunchDiffChange[];
}

function safeUrl(value: string | null): string {
  if (!value) return "";
  try {
    const parsed = new URL(value);
    parsed.username = "";
    parsed.password = "";
    return parsed.toString();
  } catch {
    return "[invalid URL]";
  }
}

function commandLine(config: McpServerConfig | null): string {
  if (!config || config.type !== "stdio") return "";
  return [config.command, ...(config.args ?? [])].join(" ");
}

function filterText(filter: McpToolFilter | undefined | null): string {
  if (!filter) return "";
  const include = filter.include?.length ? `include ${filter.include.join(", ")}` : "";
  const exclude = filter.exclude?.length ? `exclude ${filter.exclude.join(", ")}` : "";
  return [include, exclude].filter(Boolean).join("; ");
}

function sameFilter(left: McpToolFilter | undefined, right: McpToolFilter | undefined): boolean {
  return filterText(left) === filterText(right);
}

function secretNames(
  config: McpServerConfig | null,
  field: "env" | "headers",
): Record<string, string> {
  if (!config) return {};
  if (field === "env" && config.type === "stdio") return config.env ?? {};
  if (field === "headers" && config.type !== "stdio") return config.headers ?? {};
  return {};
}

/**
 * Describe what the next launch would change relative to the stored server. Secret values
 * are never shown: only an added, removed or replaced name is listed.
 */
function connectionLaunchChanges(
  previous: McpServerSummary,
  next: McpServerConfig,
): McpLaunchDiffChange[] {
  const changes: McpLaunchDiffChange[] = [];
  if (previous.transport !== next.type) {
    changes.push({ kind: "transport", before: previous.transport, after: next.type });
  }
  const previousCommand = previous.command ?? "";
  const nextCommand = commandLine(next);
  const commandChanged =
    (previous.transport === "stdio" || next.type === "stdio") && previousCommand !== nextCommand;
  if (commandChanged) {
    changes.push({ kind: "command", before: previousCommand, after: nextCommand });
  }
  const previousUrl = safeUrl(previous.url);
  const nextUrl = next.type === "stdio" ? "" : safeUrl(next.url);
  if ((previous.transport !== "stdio" || next.type !== "stdio") && previousUrl !== nextUrl) {
    changes.push({ kind: "url", before: previousUrl, after: nextUrl });
  }
  const alwaysLoad = next.alwaysLoad === true;
  if (previous.alwaysLoad !== alwaysLoad) {
    changes.push({ kind: "alwaysLoad", before: previous.alwaysLoad, after: alwaysLoad });
  }
  if (!sameFilter(previous.toolFilter, next.toolFilter)) {
    changes.push({
      kind: "toolFilter",
      before: filterText(previous.toolFilter),
      after: filterText(next.toolFilter),
    });
  }
  return changes;
}

function secretLaunchChanges(
  previous: McpServerSummary,
  next: McpServerConfig,
): McpLaunchDiffChange[] {
  const changes: McpLaunchDiffChange[] = [];
  for (const field of ["env", "headers"] as const) {
    const names = field === "env" ? previous.envNames : previous.headerNames;
    const before = new Set(names ?? []);
    const after = secretNames(next, field);
    for (const name of Object.keys(after).sort()) {
      if (!before.has(name)) {
        changes.push({ kind: "secret", field, action: "add", name });
      } else if (after[name] !== SAVED_SECRET_PLACEHOLDER) {
        changes.push({ kind: "secret", field, action: "replace", name });
      }
    }
    for (const name of [...before].sort()) {
      if (!(name in after)) changes.push({ kind: "secret", field, action: "remove", name });
    }
  }
  return changes;
}

/**
 * Describe what the next launch would change relative to the stored server. Secret values
 * are never shown: only an added, removed or replaced name is listed.
 */
export function diffMcpServerLaunch(
  previous: McpServerSummary | null,
  next: McpServerConfig | null,
): McpLaunchDiff {
  if (!previous || !next) return { changed: false, changes: [] };
  const changes = [
    ...connectionLaunchChanges(previous, next),
    ...secretLaunchChanges(previous, next),
  ];
  return { changed: changes.length > 0, changes };
}
