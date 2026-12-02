// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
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
  | "secretValueRequired";

export type McpValidationField = "name" | "command" | "url" | "env" | "headers";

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
    advancedOpen: summary.alwaysLoad,
  };
}

export function parseArgumentLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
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

export function validateMcpServerDraft(
  draft: McpServerDraft,
  options: { existingNames?: readonly string[] } = {},
): McpValidationResult {
  const issues: McpValidationIssue[] = [];
  const existing = new Set(options.existingNames ?? []);

  const name = draft.name.trim();
  if (name.length === 0) {
    issues.push({ field: "name", code: "nameRequired" });
  } else if (name.length > MAX_NAME_LENGTH || !NAME_PATTERN.test(name)) {
    issues.push({ field: "name", code: "nameInvalid" });
  } else if (isAmbleMcpServerName(name)) {
    issues.push({ field: "name", code: "nameReserved" });
  } else if (existing.has(name)) {
    issues.push({ field: "name", code: "nameDuplicate" });
  }

  let config: McpServerConfig | null = null;
  if (draft.type === "local") {
    const command = draft.command.trim();
    if (command.length === 0) {
      issues.push({ field: "command", code: "commandRequired" });
    }
    const env = collectSecrets(draft.env);
    issues.push(...env.issues.map((issue) => ({ ...issue, field: "env" as const })));
    if (command.length > 0 && env.issues.length === 0) {
      const args = parseArgumentLines(draft.argsText);
      config = {
        type: "stdio",
        command,
        ...(args.length > 0 ? { args } : {}),
        ...(Object.keys(env.values).length > 0 ? { env: env.values } : {}),
        ...(draft.alwaysLoad ? { alwaysLoad: true } : {}),
      };
    }
  } else {
    const urlIssue = validateRemoteUrl(draft.url);
    if (urlIssue) issues.push(urlIssue);
    const headers = collectSecrets(draft.headers);
    issues.push(...headers.issues.map((issue) => ({ ...issue, field: "headers" as const })));
    if (!urlIssue && headers.issues.length === 0) {
      config = {
        type: draft.transport,
        url: draft.url.trim(),
        ...(Object.keys(headers.values).length > 0 ? { headers: headers.values } : {}),
        ...(draft.alwaysLoad ? { alwaysLoad: true } : {}),
      };
    }
  }

  const order: McpValidationField[] = ["name", "command", "url", "env", "headers"];
  const firstUnmet =
    order.map((field) => issues.find((issue) => issue.field === field)).find(Boolean) ?? null;

  return { issues, firstUnmet, config: issues.length === 0 ? config : null };
}

export function issueFor(
  result: McpValidationResult,
  field: McpValidationField,
): McpValidationIssue | null {
  return result.issues.find((issue) => issue.field === field) ?? null;
}
