import { BOT_BROWSER_TOOL_NAME_PATTERN } from "@getpaseo/protocol/bots-compat-aliases";
import type { StreamItem } from "@/types/stream";
import { botsComputerPaneKeys } from "./computer-pane-keys";
import { botsComputerCardModel, isBotsComputerTool } from "./timeline-card";

/**
 * The Bot's recent computer activity, read from the conversation's tool calls: browser actions,
 * shell commands and file reads. There is no second store. The conversation timeline is the source
 * of truth and survives reload; the host's run audit stays the durable record. Child agents' calls
 * live in their own timelines and are never merged here, so nothing is counted twice.
 */
export type ComputerActivityKind = "browser" | "command" | "file";
export type ComputerActivityStatus = "running" | "done" | "failed" | "stopped";

export interface ComputerActivityRow {
  /** The timeline item id, so a row can be matched to its message. */
  id: string;
  kind: ComputerActivityKind;
  /** i18n key for `t`. */
  label: string;
  /** A page address (without query or fragment), a command, or a file path. Never typed text. */
  target: string | null;
  status: ComputerActivityStatus;
  exitCode: number | null;
  at: Date;
}

export const COMPUTER_ACTIVITY_LIMIT = 100;
/** A command is shown nearly whole; other targets stay short. */
const COMMAND_CLIP = 300;

const BROWSER_ACTIONS = new Set([
  "navigate",
  "read",
  "snapshot",
  "screenshot",
  "click",
  "type",
  "fill",
  "key",
  "keypress",
  "scroll",
  "hover",
  "select",
  "drag",
  "upload",
  "evaluate",
  "back",
  "forward",
  "reload",
  "wait",
  "new_tab",
  "close_tab",
  "list_tabs",
  "resize",
  "logs",
]);
// COMPAT(botsWireNames): saved timelines carry the former browser tool prefix.
const BROWSER_TOOL = new RegExp(
  `(?:^|__|[.:/])(?:${BOT_BROWSER_TOOL_NAME_PATTERN}|computer|browser)_([a-z_]+)$`,
);
const HELP_TOOL = /(?:^|__|[.:/])request_browser_help$/;

const L = botsComputerPaneKeys.activity.label;
const LABEL_BY_ACTION: Record<string, string> = {
  navigate: L.openPage,
  new_tab: L.openPage,
  back: L.openPage,
  forward: L.openPage,
  reload: L.openPage,
  read: L.readPage,
  snapshot: L.readPage,
  logs: L.readPage,
  list_tabs: L.readPage,
  wait: L.readPage,
  screenshot: L.screenshot,
  click: L.click,
  hover: L.click,
  select: L.click,
  drag: L.click,
  type: L.type,
  fill: L.type,
  key: L.type,
  keypress: L.type,
  upload: L.type,
  scroll: L.scroll,
  help: L.askHelp,
};

export function browserActionOf(toolName: string): string | null {
  if (HELP_TOOL.test(toolName)) return "help";
  const action = BROWSER_TOOL.exec(toolName)?.[1];
  return action && BROWSER_ACTIONS.has(action) ? action : null;
}

function browserLabel(action: string): string {
  return LABEL_BY_ACTION[action] ?? L.otherBrowser;
}

function clip(value: string, max = 140): string {
  const line = value.split(/\r?\n/, 1)[0]!.trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/** Address without query or fragment: tokens in a URL are not shown in a feed. */
function pageAddress(value: string): string {
  try {
    const url = new URL(value);
    return clip(`${url.origin}${url.pathname === "/" ? "" : url.pathname}`);
  } catch {
    return clip(value.split(/[?#]/, 1)[0] ?? "");
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    try {
      return asRecord(JSON.parse(value));
    } catch {
      return null;
    }
  }
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

/** Only identifying fields: never `text` or `value`, which can hold what a person typed. */
function browserTarget(input: unknown): string | null {
  const record = asRecord(input);
  if (!record) return null;
  if (typeof record.url === "string" && record.url) return pageAddress(record.url);
  for (const key of ["element", "selector", "ref", "key", "query"]) {
    const value = record[key];
    if (typeof value === "string" && value) return clip(value);
  }
  return null;
}

type ToolStatus = "running" | "completed" | "failed" | "canceled";

function plainStatus(status: ToolStatus): ComputerActivityStatus {
  if (status === "running") return "running";
  if (status === "failed") return "failed";
  if (status === "canceled") return "stopped";
  return "done";
}

function browserStatus(
  toolName: string,
  status: ToolStatus,
  detail: Parameters<typeof botsComputerCardModel>[2],
): ComputerActivityStatus {
  // The host's own result codes (paused, cancelled, refused) are read the way the chat card reads them.
  if (isBotsComputerTool(toolName)) {
    const state = botsComputerCardModel(toolName, status, detail)?.state;
    if (state === "Needs attention") return "failed";
    if (state === "Interrupted") return "stopped";
  }
  return plainStatus(status);
}

export function computerActivityRow(item: StreamItem): ComputerActivityRow | null {
  if (item.kind !== "tool_call" || item.payload.source !== "agent") return null;
  const data = item.payload.data;
  const status: ToolStatus = data.status;
  const detail = data.detail;
  const base = { id: item.id, at: item.timestamp, exitCode: null as number | null };
  if (detail.type === "shell") {
    const exitCode = typeof detail.exitCode === "number" ? detail.exitCode : null;
    let outcome = plainStatus(status);
    if (outcome === "done" && exitCode !== null && exitCode !== 0) outcome = "failed";
    return {
      ...base,
      kind: "command",
      label: L.command,
      target: detail.command ? clip(detail.command, COMMAND_CLIP) : null,
      status: outcome,
      exitCode,
    };
  }
  if (detail.type === "read") {
    return {
      ...base,
      kind: "file",
      label: L.file,
      target: detail.filePath ? clip(detail.filePath) : null,
      status: plainStatus(status),
    };
  }
  const action = browserActionOf(data.name);
  if (!action) return null;
  const input = detail.type === "unknown" ? detail.input : null;
  return {
    ...base,
    kind: "browser",
    label: browserLabel(action),
    target: browserTarget(input),
    status: browserStatus(data.name, status, detail),
  };
}

/** Newest first, one row per timeline item, bounded. */
export function deriveComputerActivity(
  ...sources: ReadonlyArray<readonly StreamItem[]>
): ComputerActivityRow[] {
  const byId = new Map<string, ComputerActivityRow>();
  for (const items of sources) {
    for (const item of items) {
      const row = computerActivityRow(item);
      if (row) byId.set(row.id, row);
    }
  }
  // Timeline order is chronological, so the newest row is last.
  const rows: ComputerActivityRow[] = [];
  for (const row of byId.values()) rows.unshift(row);
  return rows.slice(0, COMPUTER_ACTIVITY_LIMIT);
}
