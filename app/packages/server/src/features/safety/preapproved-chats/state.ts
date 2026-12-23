// Per-chat pre-approved-only mode. Based on Hermes Agent approval/preapproved.py (MIT, Copyright (c)
// 2025 Nous Research) at commit 7978c0979, changed for Amble's chats and a host JSON file.
//
// A chat opts in. While it is on, every point where Amble would ask a person to approve an action
// refuses at once and records what it skipped. Authorizations given earlier (provider allow rules,
// the owner's allow rules) still apply, and every stricter rule (the dangerous-command check, deny
// rules, unattended refusal) still runs first.
//
// Skipped targets are credential-masked before they are stored, cut or written into the refusal the
// model reads: the report is shown in the chat and the refusal enters its transcript. The list keeps
// the latest SKIPPED_MAX items; `total` counts every one, so a capped report says how many it left out.
//
// The mode is kept in this host's `preapproved-chats.json`, so a restart does not quietly bring
// prompts back. A file that cannot be read keeps every chat that was named in memory and is not
// overwritten.
// The state is tiny and read once per host home; the writes are atomic and fire-and-forget.
// oxlint-disable-next-line paseo/no-sync-io
import { readFileSync } from "node:fs";
import path from "node:path";
import type { PreapprovedReport, PreapprovedSkipped } from "@getpaseo/protocol/preapproved-chats";

import { writeJsonFileAtomic } from "../../../server/atomic-file.js";
import { redactSecrets } from "../secret-redaction/index.js";

export const PREAPPROVED_FILE = "preapproved-chats.json";
export const SKIPPED_MAX = 50;
const TARGET_MAX = 200;

interface ChatState {
  items: PreapprovedSkipped[];
  total: number;
}

/** The redacted, single-line, bounded form of a target. Redaction runs before the cut. */
export function safeTarget(target: string | null | undefined): string {
  return redactSecrets(target ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ")
    .slice(0, TARGET_MAX);
}

export function refusalText(kind: string, shown: string): string {
  return (
    `BLOCKED: this chat runs only pre-approved actions, so this ${kind} (${shown}) was ` +
    "skipped without asking. The person has NOT approved it. Do NOT retry it or reach the same outcome " +
    "another way; continue with what is allowed and list this as skipped in your reply."
  );
}

export interface PreapprovedChats {
  /** True when the mode was off. Repeating it keeps what was skipped. */
  enable(agentId: string): boolean;
  /** Turns the mode off and returns (and clears) what it skipped. */
  disable(agentId: string): PreapprovedReport;
  isActive(agentId: string): boolean;
  report(agentId: string): PreapprovedReport;
  /** Null when the mode is off; otherwise records the skipped item and returns the refusal text. */
  refuse(agentId: string, kind: string, target: string): string | null;
  /** Drops a chat that no longer exists. */
  forget(agentId: string): void;
}

export interface PreapprovedChatsOptions {
  home: string;
  now?: () => number;
  /** Called when a write fails; the mode stays on in memory. */
  onWriteError?: (error: unknown) => void;
}

function readState(home: string): Map<string, ChatState> {
  const state = new Map<string, ChatState>();
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path.join(home, PREAPPROVED_FILE), "utf8"));
  } catch {
    return state;
  }
  const chats = (parsed as { chats?: unknown } | null)?.chats;
  if (!chats || typeof chats !== "object" || Array.isArray(chats)) return state;
  for (const [id, value] of Object.entries(chats)) {
    const record = value as { items?: unknown; total?: unknown } | null;
    const items = Array.isArray(record?.items)
      ? record.items.filter(
          (item): item is PreapprovedSkipped =>
            !!item &&
            typeof item.kind === "string" &&
            typeof item.target === "string" &&
            Number.isInteger(item.at),
        )
      : [];
    const total = Number.isInteger(record?.total)
      ? Math.max(Number(record?.total), items.length)
      : items.length;
    state.set(id, { items: items.slice(-SKIPPED_MAX), total });
  }
  return state;
}

export function createPreapprovedChats(options: PreapprovedChatsOptions): PreapprovedChats {
  const now = options.now ?? Date.now;
  const chats = readState(options.home);
  let writing = Promise.resolve();
  const persist = () => {
    const document = { version: 1, chats: Object.fromEntries(chats) };
    writing = writing
      .then(() => writeJsonFileAtomic(path.join(options.home, PREAPPROVED_FILE), document))
      .catch((error: unknown) => options.onWriteError?.(error));
  };
  const reportOf = (agentId: string): PreapprovedReport => {
    const chat = chats.get(agentId);
    return {
      agentId,
      enabled: chat !== undefined,
      items: chat ? [...chat.items] : [],
      total: chat?.total ?? 0,
    };
  };
  return {
    enable(agentId) {
      if (chats.has(agentId)) return false;
      chats.set(agentId, { items: [], total: 0 });
      persist();
      return true;
    },
    disable(agentId) {
      const report = reportOf(agentId);
      if (chats.delete(agentId)) persist();
      return { ...report, enabled: false };
    },
    isActive: (agentId) => chats.has(agentId),
    report: reportOf,
    refuse(agentId, kind, target) {
      const chat = chats.get(agentId);
      if (!chat) return null;
      const shown = safeTarget(target);
      chat.items.push({ kind: kind.slice(0, 40), target: shown, at: now() });
      chat.items.splice(0, Math.max(0, chat.items.length - SKIPPED_MAX));
      chat.total += 1;
      persist();
      return refusalText(kind, shown);
    },
    forget(agentId) {
      if (chats.delete(agentId)) persist();
    },
  };
}

/** One line per skipped item, for the chat's report; says how many a capped list left out. */
export function formatSkipped(report: PreapprovedReport): string {
  if (report.total === 0) return "Skipped while pre-approved only: none.";
  const lines = [`Skipped while pre-approved only (${report.total}):`];
  for (const item of report.items) lines.push(`  - ${item.kind}: ${item.target}`);
  const hidden = report.total - report.items.length;
  if (hidden > 0) {
    lines.push(
      `  ... and ${hidden} earlier item(s) not kept; only the latest ${report.items.length} are listed.`,
    );
  }
  return lines.join("\n");
}
