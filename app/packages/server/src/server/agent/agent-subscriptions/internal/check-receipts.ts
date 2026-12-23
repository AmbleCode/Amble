// Based on hermes-agent agent/subagents/receipts.py and agent/verification_evidence.py
// (`_split_shell_segments`, `_strip_command_prefix`), MIT, Copyright (c) 2025 Nous Research.
// Changes for Amble: the facts come from the child's recorded timeline rows (shell, edit, write and
// sub-agent calls) instead of a chat transcript, and the receipts ride in the finish notice.
//
// A parent that only gets prose ("all tests pass") has to trust it or run the suite again. The
// timeline already holds each shell call's command and ending, so the notice carries them and the
// parent can skip a check that passed on the files as the child left them.
//
// One rule decides `passed`: exit 0 counts only for a command made of checks (optionally after
// `cd` steps) joined by `&&`. `pytest | tail`, `pytest || true`, `pytest a; pytest b` and anything
// else with more shell in it exit 0 whatever the suite did, so those runs are reported as
// unverified, never as passed. Whatever cannot be read or proven is reported as unverified or stale.
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import type { AgentTimelineItem } from "../../agent-sdk-types.js";
import { ownStatus } from "../../shell-command-analysis.js";
import { redactText } from "../../../../features/plugin-inventory/plugin-api-additions/redact-text.js";

export interface CheckRun {
  command: string;
  /** The shell's exit code when the provider reported one. */
  exitCode: number | null;
  /** True: proven by the shell. False: failed. Null: the exit status is not provably the check's own. */
  passed: boolean | null;
  result: string;
  cwd?: string;
  /** No edit came after this run, so it judged the files as the child left them. */
  current: boolean;
}

export interface CheckReceipts {
  runs: CheckRun[];
  filesChanged: string[];
  filesChangedTotal?: number;
  /** Another agent worked in the same workspace, so no run is known to judge the final files. */
  siblingEdits?: true;
}

export const CHECK_RECEIPTS_NOTE =
  "Recorded by Amble from the subagent's own tool results (not from its summary). A check marked passed and current already ran on the files as the subagent left them: rely on it instead of running it again. Run a check yourself only when it is missing, failed, unverified or stale, or after you or another subagent change files.";

const MAX_RUNS = 6;
const MAX_FILES = 12;
const MAX_PATH = 200;

// Downgrade only: a verdict line that reports failures overrides a clean exit status, never the
// other way round.
const VERDICT =
  /\d+ (passed|failed|errors?|skipped|deselected)\b|^OK\b|^Ran \d+ tests?|FAILED|All checks passed|Found \d+ errors?|test result:|\d+ problems?\b|Tests?\s+\d+ (passed|failed)|Test Files\s+\d+/m;
const BAD =
  /\b[1-9]\d* (failed|errors?|failing)\b|\bFAIL(ED)?\b|\b[Ee]rror\b|\bERROR\b|would be reformatted|Traceback \(most recent call last\)/;
const SETUP = /^(?:cd\s+\S+\s*(?:&&|;)\s*|[A-Za-z_][A-Za-z0-9_]*=[^\s'"]*\s+)+/;

function shorten(text: string, limit = 180): string {
  // Before the cut: a token split in half is no longer recognisable.
  const clean = redactText(text);
  return clean.length <= limit
    ? clean
    : `${clean.slice(0, Math.floor(limit / 2) - 20)} … ${clean.slice(
        -(Math.floor(limit / 2) + 15),
      )}`;
}

function verdictLine(output: string): string {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const hit = lines.toReversed().find((line) => VERDICT.test(line)) ?? lines.at(-1) ?? "";
  return shorten(hit.replace(/^[= ]+|[= ]+$/g, "")).slice(0, 140);
}

interface Call {
  position: number;
  callId: string;
  name: string;
  status: "running" | "completed" | "failed" | "canceled";
  detail: ToolCallDetail;
}

/** One entry per call, at the position of its last row: a call's rows update the same call. */
function callsOf(timeline: readonly AgentTimelineItem[], from: number): Call[] {
  const byId = new Map<string, Call>();
  timeline.forEach((item, position) => {
    if (position < from || item.type !== "tool_call" || item.agentMessage) return;
    byId.set(item.callId, {
      position,
      callId: item.callId,
      name: item.name,
      status: item.status,
      detail: item.detail,
    });
  });
  return [...byId.values()].sort((a, b) => a.position - b.position);
}

const EDIT_NAME =
  /^(?:edit|write|multiedit|notebookedit|apply_patch|patch|str_replace\w*|write_file)$/i;

/** `[mayHaveChangedFiles, paths]`. An edit that never finished may have landed; a failed one did not. */
function editOf(call: Call): [boolean, string[]] | null {
  const { detail } = call;
  const isEdit =
    detail.type === "edit" ||
    detail.type === "write" ||
    // What a sub-agent wrote is not in this timeline, so it counts as an edit.
    detail.type === "sub_agent" ||
    (detail.type === "unknown" && EDIT_NAME.test(call.name));
  if (!isEdit) return null;
  if (call.status === "failed") return [false, []];
  const path = detail.type === "edit" || detail.type === "write" ? detail.filePath : "";
  return [true, path ? [path] : []];
}

/** The recorded shell call as `{ command, exitCode }`, or null for anything else or still running. */
function shellOf(
  call: Call,
): { command: string; exitCode: number; reported: number | null } | null {
  const { detail } = call;
  if (detail.type !== "shell" || call.status === "running" || call.status === "canceled")
    return null;
  const reported = typeof detail.exitCode === "number" ? detail.exitCode : null;
  // Providers that do not report an exit code mark a shell call failed exactly when it exited
  // non-zero, so a completed call exits 0 and a failed one does not.
  const exitCode = reported ?? (call.status === "completed" ? 0 : 1);
  return { command: detail.command, exitCode, reported };
}

/**
 * The checks a child ran and the files it changed, read from its timeline. Null when it ran no
 * check and changed no file. A run is `current` when no edit came after it. `from` is where this
 * turn's own rows start: a check from before it judged files someone else may have changed since.
 */
export function buildCheckReceipts(
  timeline: readonly AgentTimelineItem[],
  from = 0,
): CheckReceipts | null {
  const runs = new Map<string, { at: number; run: Omit<CheckRun, "current"> }>();
  const files: string[] = [];
  let lastEdit = -1;
  for (const call of callsOf(timeline, 0)) {
    const edit = editOf(call);
    if (edit) {
      const [changed, paths] = edit;
      if (changed) lastEdit = call.position;
      for (const path of paths) if (!files.includes(path)) files.push(path);
      continue;
    }
    const shell = shellOf(call);
    if (!shell) continue;
    const status = ownStatus(shell.command, shell.exitCode);
    if (!status.isCheck) continue;
    const output = call.detail.type === "shell" ? (call.detail.output ?? "") : "";
    const line = verdictLine(output);
    let passed = status.passed;
    if (passed !== false && BAD.test(line)) passed = false;
    const command = shell.command.split(/\s+/).filter(Boolean).join(" ");
    const cwd = call.detail.type === "shell" && call.detail.cwd ? call.detail.cwd : status.cd;
    const key = `${cwd}\0${command}`;
    runs.delete(key);
    runs.set(key, {
      at: call.position,
      run: {
        command: shorten(command.replace(SETUP, "") || command),
        exitCode: shell.reported,
        passed,
        result: line,
        ...(cwd ? { cwd: shorten(cwd, MAX_PATH) } : {}),
      },
    });
  }
  if (runs.size === 0 && files.length === 0) return null;
  const every: CheckRun[] = [];
  for (const { at, run } of runs.values()) {
    every.push({ ...run, current: at > lastEdit && at >= from });
  }
  // Runs from before the last edit judged a tree that no longer exists: only the newest one is
  // kept, and only when nothing ran afterwards, so the parent sees the final tree is unchecked.
  const kept = every.filter((run) => run.current).slice(-MAX_RUNS);
  const receipts: CheckReceipts = {
    runs: kept.length > 0 ? kept : every.slice(-1),
    filesChanged: files.slice(0, MAX_FILES).map((file) => file.slice(-MAX_PATH)),
  };
  if (files.length > MAX_FILES) receipts.filesChangedTotal = files.length;
  return receipts;
}

/**
 * Two or more subagents in one workspace: no check is known to have judged the files as all of
 * them left them, so none stays current. Deliberately not "did a sibling edit?": a timeline cannot
 * answer that.
 */
export function markSharedWorkspace(receipts: CheckReceipts): CheckReceipts {
  return {
    ...receipts,
    siblingEdits: true,
    runs: receipts.runs.map((run) => ({ ...run, current: false })),
  };
}

/** Notice lines for one child's receipts. Empty when it ran nothing and changed nothing. */
export function checkReceiptLines(receipts: CheckReceipts | null | undefined): string[] {
  if (!receipts) return [];
  const lines: string[] = [];
  if (receipts.runs.length > 0) {
    lines.push(`Checks it ran — ${CHECK_RECEIPTS_NOTE}`);
    for (const run of receipts.runs) {
      const verdict =
        run.passed === true
          ? "passed"
          : run.passed === false
            ? "FAILED"
            : "UNVERIFIED (its own exit status was not captured)";
      const stale = receipts.siblingEdits
        ? "other subagents worked in the same workspace"
        : "files changed after it";
      const state = `${verdict}${run.current ? ", current" : `, STALE (${stale})`}`;
      const where = run.cwd ? ` (in ${run.cwd})` : "";
      const exit = run.exitCode === null ? "unknown" : String(run.exitCode);
      lines.push(
        `  [${state}] exit ${exit}: \`${run.command}\`${where}${
          run.result ? ` -> ${run.result}` : ""
        }`,
      );
    }
  }
  if (receipts.filesChanged.length > 0) {
    const total = receipts.filesChangedTotal ?? receipts.filesChanged.length;
    lines.push(
      `Files it changed (${total}): ${receipts.filesChanged.join(", ")}${
        total > receipts.filesChanged.length ? " …" : ""
      }`,
    );
  }
  return lines;
}

/** Index of the turn's first row: after the last user message, so earlier turns' checks read as stale. */
export function currentTurnStart(timeline: readonly AgentTimelineItem[]): number {
  for (let i = timeline.length - 1; i >= 0; i -= 1) {
    if (timeline[i]!.type === "user_message") return i;
  }
  return 0;
}
