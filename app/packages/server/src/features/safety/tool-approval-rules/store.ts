// The owner's rules file. Based on Hermes Agent approval/tool_policy.py `_policy_rules` (MIT,
// Copyright (c) 2025 Nous Research): an absent or empty map means "no policy"; a file that cannot be
// read or understood is `unreadable`, so callers block rather than run the call.
//
// The policy is re-read per request by the agent manager's synchronous permission seam, so this
// read stays sync to keep "an edit applies to the next request". The file is tiny and local.
// oxlint-disable-next-line paseo/no-sync-io
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ToolApprovalVerb } from "@getpaseo/protocol/tool-approval-rules";

import { writeJsonFileAtomic } from "../../../server/atomic-file.js";
import { parseToolRule, ToolRulesUnavailable, type ToolRule } from "./rules.js";

export const TOOL_RULES_FILE = "tool-approval-rules.json";

export type ToolRulesRead =
  | { fileState: "missing"; entries: []; rules: [] }
  | { fileState: "ok"; entries: Array<[string, ToolApprovalVerb]>; rules: ToolRule[] }
  | { fileState: "unreadable"; entries: []; rules: null; reason: string };

export function readToolRules(home: string): ToolRulesRead {
  let raw: string;
  try {
    raw = readFileSync(path.join(home, TOOL_RULES_FILE), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") {
      return { fileState: "missing", entries: [], rules: [] };
    }
    return { fileState: "unreadable", entries: [], rules: null, reason: "the file cannot be read" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { fileState: "unreadable", entries: [], rules: null, reason: "the file is not JSON" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      fileState: "unreadable",
      entries: [],
      rules: null,
      reason: "the file is not an object",
    };
  }
  const tools = (parsed as { tools?: unknown }).tools;
  if (tools === undefined || tools === null) return { fileState: "ok", entries: [], rules: [] };
  if (typeof tools !== "object" || Array.isArray(tools)) {
    return { fileState: "unreadable", entries: [], rules: null, reason: "tools is not a map" };
  }
  try {
    const rules = Object.entries(tools).map(([key, verb]) => parseToolRule(key, verb));
    return { fileState: "ok", entries: rules.map((rule) => [rule.key, rule.verb]), rules };
  } catch (error) {
    const reason = error instanceof ToolRulesUnavailable ? error.message : "a rule is invalid";
    return { fileState: "unreadable", entries: [], rules: null, reason };
  }
}

export type SaveToolRulesResult =
  | { ok: true }
  | { ok: false; reason: "unreadable" | "invalid" | "write_failed" };

async function write(home: string, entries: Array<[string, ToolApprovalVerb]>) {
  try {
    await writeJsonFileAtomic(path.join(home, TOOL_RULES_FILE), {
      version: 1,
      tools: Object.fromEntries(entries),
    });
    return { ok: true } as const;
  } catch {
    return { ok: false, reason: "write_failed" } as const;
  }
}

/** Adds or replaces one rule. A file this daemon could not read is never overwritten. */
export async function putToolRule(
  home: string,
  key: string,
  verb: ToolApprovalVerb,
): Promise<SaveToolRulesResult> {
  let rule: ToolRule;
  try {
    rule = parseToolRule(key, verb);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  const current = readToolRules(home);
  if (current.fileState === "unreadable") return { ok: false, reason: "unreadable" };
  const entries = current.entries.filter(([existing]) => existing !== rule.key);
  entries.push([rule.key, rule.verb]);
  return write(home, entries);
}

export async function removeToolRule(home: string, key: string): Promise<SaveToolRulesResult> {
  const current = readToolRules(home);
  if (current.fileState === "unreadable") return { ok: false, reason: "unreadable" };
  const wanted = key.trim();
  const entries = current.entries.filter(([existing]) => existing !== wanted);
  if (entries.length === current.entries.length) return { ok: true };
  return write(home, entries);
}
