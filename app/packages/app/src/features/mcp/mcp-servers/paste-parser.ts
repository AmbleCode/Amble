// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";

import { isAmbleMcpServerName } from "@getpaseo/protocol/tool-name-normalization";

/**
 * Parse a pasted MCP config. Accepts the two shapes people actually have in their
 * clipboard: a full `{"mcpServers": {...}}` file (Claude Desktop, Cursor) and a bare
 * `{name: {...}}` map lifted out of one. Entries may omit `type`, which is how those
 * files are written; the transport is inferred from which key is present.
 */

export type PasteIssueCode =
  | "invalidJson"
  | "notAnObject"
  | "noServers"
  | "unknownShape"
  | "nameReserved"
  | "missingCommand"
  | "missingUrl"
  | "conflictsExisting";

export interface PastePreviewItem {
  name: string;
  config: McpServerConfig | null;
  issue: PasteIssueCode | null;
  /** True when the name already exists in the registry and the person must confirm replacing it. */
  conflicts: boolean;
}

export type PasteParseResult =
  | { ok: true; items: PastePreviewItem[] }
  | { ok: false; issue: Extract<PasteIssueCode, "invalidJson" | "notAnObject" | "noServers"> };

const NAME_PATTERN = /^[A-Za-z0-9_-]+$/;

function asStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return value.every((entry) => typeof entry === "string") ? (value as string[]) : null;
}

function asStringRecord(value: unknown): Record<string, string> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry !== "string") return null;
    out[key] = entry;
  }
  return out;
}

function asToolFilter(value: unknown): { include?: string[]; exclude?: string[] } | null {
  if (value === undefined) return {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some((key) => key !== "include" && key !== "exclude")) return null;
  const out: { include?: string[]; exclude?: string[] } = {};
  for (const field of ["include", "exclude"] as const) {
    if (raw[field] === undefined) continue;
    const list = asStringArray(raw[field]);
    if (
      !list ||
      list.length > 64 ||
      list.some((pattern) => pattern.length === 0 || pattern.length > 100 || /\s/.test(pattern))
    )
      return null;
    const unique = [...new Set(list)];
    if (unique.length > 0) out[field] = unique;
  }
  return out;
}

function readServerConfig(raw: unknown): {
  config: McpServerConfig | null;
  issue: PasteIssueCode | null;
} {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { config: null, issue: "unknownShape" };
  }
  const entry = raw as Record<string, unknown>;
  const declaredType = typeof entry.type === "string" ? entry.type : null;
  const alwaysLoad = entry.alwaysLoad === true ? { alwaysLoad: true } : {};
  const toolFilter = asToolFilter(entry.toolFilter);
  if (toolFilter === null) return { config: null, issue: "unknownShape" };
  const toolFilterConfig = toolFilter.include || toolFilter.exclude ? { toolFilter } : {};

  if (declaredType === "sse" || (declaredType === null && typeof entry.url === "string")) {
    if (typeof entry.url !== "string" || entry.url.trim().length === 0) {
      return { config: null, issue: "missingUrl" };
    }
    const headers = entry.headers === undefined ? null : asStringRecord(entry.headers);
    if (entry.headers !== undefined && headers === null) {
      return { config: null, issue: "unknownShape" };
    }
    return {
      config: {
        type: declaredType === "sse" ? "sse" : "http",
        url: entry.url.trim(),
        ...(headers && Object.keys(headers).length > 0 ? { headers } : {}),
        ...alwaysLoad,
        ...toolFilterConfig,
      },
      issue: null,
    };
  }

  if (typeof entry.command === "string") {
    const args = entry.args === undefined ? [] : asStringArray(entry.args);
    if (entry.args !== undefined && args === null) {
      return { config: null, issue: "unknownShape" };
    }
    const env = entry.env === undefined ? null : asStringRecord(entry.env);
    if (entry.env !== undefined && env === null) {
      return { config: null, issue: "unknownShape" };
    }
    return {
      config: {
        type: "stdio",
        command: entry.command.trim(),
        ...(args && args.length > 0 ? { args } : {}),
        ...(env && Object.keys(env).length > 0 ? { env } : {}),
        ...alwaysLoad,
        ...toolFilterConfig,
      },
      issue: null,
    };
  }

  if (declaredType === "http") return { config: null, issue: "missingUrl" };
  return { config: null, issue: "missingCommand" };
}

export function parsePastedMcpConfig(
  text: string,
  options: { existingNames?: readonly string[] } = {},
): PasteParseResult {
  const trimmed = text.trim();
  if (trimmed.length === 0) return { ok: false, issue: "invalidJson" };

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, issue: "invalidJson" };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, issue: "notAnObject" };
  }

  const root = parsed as Record<string, unknown>;
  const container =
    typeof root.mcpServers === "object" &&
    root.mcpServers !== null &&
    !Array.isArray(root.mcpServers)
      ? (root.mcpServers as Record<string, unknown>)
      : root;
  const names = Object.keys(container);
  if (names.length === 0) return { ok: false, issue: "noServers" };

  const existing = new Set(options.existingNames ?? []);
  const items = names.map((name): PastePreviewItem => {
    const conflicts = existing.has(name);
    if (!NAME_PATTERN.test(name)) return { name, config: null, issue: "unknownShape", conflicts };
    if (isAmbleMcpServerName(name)) {
      return { name, config: null, issue: "nameReserved", conflicts };
    }
    const { config, issue } = readServerConfig(container[name]);
    if (!config && issue === "missingCommand" && typeof container[name] === "object") {
      // A remote entry that declared no url is the common paste mistake worth naming.
      const entry = container[name] as Record<string, unknown>;
      if (entry.url !== undefined) return { name, config: null, issue: "missingUrl", conflicts };
    }
    return { name, config, issue, conflicts };
  });

  return { ok: true, items };
}

export function validPasteItems(items: readonly PastePreviewItem[]): PastePreviewItem[] {
  return items.filter((item) => item.config !== null);
}
