// Cases ported from hermes-agent tests/agent/subagents/test_delegate_check_receipts.py (MIT),
// Copyright (c) 2025 Nous Research, run against Amble's timeline rows. hermes-conduit: check receipts.
import { describe, expect, it } from "vitest";
import type { AgentTimelineItem } from "../../agent-sdk-types.js";
import {
  buildCheckReceipts,
  checkReceiptLines,
  currentTurnStart,
  markSharedWorkspace,
} from "./check-receipts.js";
import { formatSubscriptionNotificationBody } from "./notification.js";

type Step = AgentTimelineItem;
let counter = 0;

function shell(command: string, exitCode: number | undefined, output: string, extra = {}): Step {
  counter += 1;
  return {
    type: "tool_call",
    callId: `c${counter}`,
    name: "Bash",
    status: exitCode === 0 || exitCode === undefined ? "completed" : "failed",
    error: exitCode === 0 || exitCode === undefined ? null : "exit",
    detail: {
      type: "shell",
      command,
      output,
      ...(exitCode === undefined ? {} : { exitCode }),
      ...extra,
    },
  } as Step;
}

function edit(
  path = "/w/repo/a.py",
  status: "completed" | "failed" | "running" = "completed",
): Step {
  counter += 1;
  return {
    type: "tool_call",
    callId: `c${counter}`,
    name: "Edit",
    status,
    error: status === "failed" ? "no match" : null,
    detail: { type: "edit", filePath: path },
  } as Step;
}

const green = () => shell("cd /w/repo && python -m pytest tests/a -q", 0, "....\n3 passed in 0.3s");

function runs(steps: Step[]) {
  return (buildCheckReceipts(steps)?.runs ?? []).map((run) => [run.passed, run.current]);
}

describe("check receipts (hermes-conduit)", () => {
  it("reports the child's own check results and supersedes a red run of the same command", () => {
    const red = shell("cd /w/repo && python -m pytest tests/a -q", 1, "1 failed, 2 passed in 0.3s");
    const receipts = buildCheckReceipts([
      edit(),
      red,
      edit(),
      green(),
      shell("git status --short", 0, " M a.py"),
    ]);
    expect(receipts?.runs.map((r) => [r.command, r.cwd, r.passed, r.current, r.result])).toEqual([
      ["python -m pytest tests/a -q", "/w/repo", true, true, "3 passed in 0.3s"],
    ]);
    expect(receipts?.filesChanged).toEqual(["/w/repo/a.py"]);
    expect(checkReceiptLines(receipts).join("\n")).toContain(
      "[passed, current] exit 0: `python -m pytest tests/a -q` (in /w/repo) -> 3 passed in 0.3s",
    );
  });

  it("marks every run stale when subagents share a workspace", () => {
    const receipts = markSharedWorkspace(buildCheckReceipts([edit(), green()])!);
    expect(receipts.runs.map((r) => r.current)).toEqual([false]);
    expect(checkReceiptLines(receipts).join("\n")).toContain(
      "STALE (other subagents worked in the same workspace)",
    );
  });

  it.each([
    // The shell reports the LAST command of a pipe or list, so exit 0 says nothing about the check.
    ["pytest tests/a | tail -3", 0, [null, true]],
    ["pytest tests/a || true", 0, [null, true]],
    ["pytest tests/a; pytest tests/b", 0, [null, true]],
    ["go test ./... 2>&1 | tail -5", 0, [null, true]],
    ["pytest tests/a && ruff check .", 0, [true, true]],
    ["uv run pytest -q", 0, [true, true]],
    ["bash scripts/run_tests.sh tests/a", 0, [true, true]],
    ["pnpm run test:unit", 0, [true, true]],
    ["npx vitest run src/a.test.ts", 0, [true, true]],
    // Told to ignore failures or to rewrite files, a runner's exit 0 proves nothing.
    ["ruff check --exit-zero --quiet .", 0, [null, true]],
    ["make -i test", 0, [null, true]],
    ["PYTEST_ADDOPTS=--co pytest", 0, [null, true]],
    ["pytest -q", 1, [false, true]],
  ])("%s exits %s", (command, exitCode, expected) => {
    expect(runs([shell(command, exitCode, "3 passed")])).toEqual([expected]);
  });

  it.each([
    "python script.py -m pytest",
    "ruff format .",
    "uv run --with pytest python scripts/gen.py",
    "pip install pytest",
    "grep -rn pytest pyproject.toml",
    "cat scripts/run_tests.sh",
    "git log --grep jest",
    "pytest --version",
    "pytest --collect-only -q",
  ])("%s is not a check", (command) => {
    expect(runs([shell(command, 0, "ok")])).toEqual([]);
  });

  it("makes a run stale after an edit, and after a sub-agent that may have written files", () => {
    expect(runs([green(), edit()])).toEqual([[true, false]]);
    expect(runs([green(), edit("/w/repo/a.py", "running")])).toEqual([[true, false]]);
    const subAgent = {
      type: "tool_call",
      callId: "sub",
      name: "Task",
      status: "completed",
      error: null,
      detail: { type: "sub_agent" },
    } as Step;
    expect(runs([green(), subAgent])).toEqual([[true, false]]);
  });

  it("does not count a failed edit as a change", () => {
    expect(runs([green(), edit("/w/repo/a.py", "failed")])).toEqual([[true, true]]);
  });

  it("reads an unreported exit code from the call's status, never as a pass for a failed call", () => {
    expect(runs([shell("pytest -q", undefined, "3 passed")])).toEqual([[true, true]]);
    const failed = {
      ...shell("pytest -q", 1, "1 failed"),
      detail: { type: "shell", command: "pytest -q", output: "1 failed" },
    } as Step;
    expect(runs([failed])).toEqual([[false, true]]);
  });

  it("downgrades a clean exit whose verdict line reports failures", () => {
    expect(runs([shell("pytest -q", 0, "2 failed, 1 passed")])).toEqual([[false, true]]);
  });

  it("treats a check from before this turn as stale", () => {
    const timeline = [green(), { type: "user_message", text: "one more thing" } as Step];
    expect(
      buildCheckReceipts(timeline, currentTurnStart(timeline))?.runs.map((r) => r.current),
    ).toEqual([false]);
  });

  it("keeps a call's latest row and ignores a call still running", () => {
    const running = { ...green(), status: "running" } as Step;
    expect(buildCheckReceipts([running])).toBeNull();
    const done = green();
    expect(runs([{ ...done, status: "running" } as Step, done])).toEqual([[true, true]]);
  });

  it("returns nothing when the child ran no check and changed no file", () => {
    expect(buildCheckReceipts([shell("ls", 0, "a")])).toBeNull();
  });

  it("never reads a red check joined to a harmless command as a pass", () => {
    const checks = [
      "pytest -q",
      "go test ./...",
      "npx tsc --noEmit",
      "cargo build",
      "python -m unittest",
      "npm run test:unit",
    ];
    const trailers = ["true", "echo done", "tail -3", "tee log", "echo exit: $?"];
    for (const check of checks) {
      for (const trailer of trailers) {
        for (const joiner of [";", " ; ", "\n", " | ", " || ", " |& ", " & "]) {
          for (const command of [
            `${check}${joiner}${trailer}`,
            `cd /w/repo && ${check}${joiner}${trailer}`,
          ]) {
            for (const [passed] of runs([shell(command, 0, "done")])) {
              expect(passed, command).not.toBe(true);
            }
          }
        }
      }
      for (const comment of ["  # don't cache\necho done  # that's it", " # see C:\\\necho done"]) {
        for (const [passed] of runs([shell(check + comment, 0, "done")])) {
          expect(passed, check + comment).not.toBe(true);
        }
      }
      for (const proven of [
        check,
        `cd /w/repo && ${check}`,
        `${check} 2>&1`,
        `${check} && ruff check .`,
      ]) {
        expect(runs([shell(proven, 0, "done")]), proven).toEqual([[true, true]]);
      }
    }
  });

  it("carries the receipts into the finish notice and leaves it unchanged when there are none", () => {
    const base = {
      targetAgentId: "child",
      title: "Fix a",
      reason: "finished" as const,
      lastAssistantMessage: "All tests pass.",
    };
    const body = formatSubscriptionNotificationBody({
      ...base,
      checks: buildCheckReceipts([edit(), green()]),
    });
    expect(body).toContain("<agent-checks>");
    expect(body).toContain("[passed, current] exit 0");
    expect(formatSubscriptionNotificationBody({ ...base, checks: null })).toBe(
      formatSubscriptionNotificationBody(base),
    );
    expect(formatSubscriptionNotificationBody(base)).not.toContain("agent-checks");
  });

  it("keeps secrets out of the receipt", () => {
    const receipts = buildCheckReceipts([
      shell("API=1 pytest -q", 1, "1 failed token sk-abcdefghijklmnopqrstuvwxyz0123456789"),
    ]);
    expect(JSON.stringify(receipts)).not.toContain("sk-abcdefghijklmnopqrstuvwxyz");
  });
});
