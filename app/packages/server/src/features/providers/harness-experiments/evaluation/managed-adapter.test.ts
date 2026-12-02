import { expect, test, vi } from "vitest";
import {
  createManagedEvaluationAdapter,
  publicAnswerIssues,
  selectLocalWorkflow,
} from "./managed-adapter.js";
import { benchmarkAnswerSchema } from "./grading.js";
import { DEFAULT_EVALUATION_LIMITS } from "./runner.js";
import { EvaluationCompletionFailure, FIXED_WORKFLOW, UNCHANGED_WORKFLOW } from "./types.js";
import type { BenchmarkTask, EvaluationCallBudget, EvaluationCallReceipt } from "./types.js";
import type { HarnessChatResult } from "../../../../server/agent/providers/remote/harness/vendor-client.js";

const identity = {
  provider: "codex",
  model: "gpt-6.1-sol",
  measurement: "simulated",
  pricing: "unknown",
} as const;
const source = "export const enabled = true;\n";
function task(): BenchmarkTask {
  return {
    id: "public/task",
    repositoryId: "public/repo",
    family: "config",
    question: "What is enabled?",
    snapshotHash: "snapshot",
    answerSchema: benchmarkAnswerSchema(["enabled"]),
    files: [{ path: "source.ts", content: source }],
  };
}
function answer(quote = source.trim(), extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    claims: [
      {
        key: "enabled",
        value: true,
        citations: [{ path: "source.ts", startLine: 1, endLine: 1, quote }],
        ...extra,
      },
    ],
  });
}
function tracker() {
  const phases: string[] = [];
  const receipts: EvaluationCallReceipt[] = [];
  const budget: EvaluationCallBudget = {
    admit: (phase) => {
      phases.push(phase);
      const index = receipts.length;
      receipts.push({
        outcome: "failed",
        inputTokens: null,
        outputTokens: null,
        costUsd: null,
        elapsedMs: 0,
      });
      return {
        complete: (receipt) => {
          receipts[index] = receipt;
        },
      };
    },
  };
  return { budget, phases, receipts };
}
const signal = () => new AbortController().signal;

test("baseline uses the actual managed Plan loop with ordinary history and only immutable fixture tools", async () => {
  const calls = tracker();
  const complete = vi
    .fn()
    .mockResolvedValueOnce({
      text: "",
      toolCalls: [{ id: "r1", name: "read_file", arguments: '{"path":"source.ts"}' }],
    })
    .mockResolvedValueOnce({ text: answer(), usage: { inputTokens: 20, outputTokens: 5 } });
  const adapter = createManagedEvaluationAdapter({ identity, complete });
  const result = await adapter.solve(
    task(),
    UNCHANGED_WORKFLOW,
    signal(),
    DEFAULT_EVALUATION_LIMITS,
    calls.budget,
  );
  expect(result.outcome).toBe("completed");
  expect(result.answer).toBe(answer());
  expect(result.usage.modelCalls).toBe(2);
  expect(result.usage.inputTokens).toBeNull();
  expect(result.usage.costUsd).toBeNull();
  expect(calls.phases).toEqual(["solver", "solver"]);
  expect(
    complete.mock.calls[0]![0].tools.map((tool: { name: string }) => tool.name).sort(),
  ).toEqual(["grep", "list_files", "read_file"]);
  expect(
    complete.mock.calls[1]![0].messages.some(
      (message: { role: string }) => message.role === "tool",
    ),
  ).toBe(true);
  expect(complete.mock.calls[1]![0].messages.at(-1).role).toBe("tool");
  expect(result.trace.some((entry) => entry.includes('"kind":"read"'))).toBe(true);
});

test("reviewed retrieval prefetch and public citation verification change control flow with a bounded repair", async () => {
  const calls = tracker();
  const complete = vi
    .fn()
    .mockResolvedValueOnce({ text: answer("enabled") })
    .mockResolvedValueOnce({ text: answer() });
  const adapter = createManagedEvaluationAdapter({ identity, complete });
  const result = await adapter.solve(
    task(),
    FIXED_WORKFLOW,
    signal(),
    DEFAULT_EVALUATION_LIMITS,
    calls.budget,
  );
  expect(result.outcome).toBe("completed");
  expect(result.answer).toBe(answer());
  expect(calls.phases).toEqual(["solver", "verification"]);
  expect(complete.mock.calls[0]![0].messages.at(-1).content).toContain("export const enabled");
  expect(complete.mock.calls[1]![0].tools).toEqual([]);
  expect(complete.mock.calls[1]![0].messages.at(-1).content).toContain("citation-not-in-source");
  expect(result.trace.some((entry) => entry.includes("reviewed-search-first"))).toBe(true);
  expect(result.trace.some((entry) => entry.includes("bounded-public-citation-repair"))).toBe(true);
});

test("repair never exceeds the per-case explicit-call limit", async () => {
  const calls = tracker();
  const complete = vi.fn(async () => ({ text: "{}" }));
  const adapter = createManagedEvaluationAdapter({ identity, complete });
  await adapter.solve(
    task(),
    FIXED_WORKFLOW,
    signal(),
    { ...DEFAULT_EVALUATION_LIMITS, maxModelCallsPerTask: 1 },
    calls.budget,
  );
  expect(complete).toHaveBeenCalledTimes(1);
  expect(calls.phases).toEqual(["solver"]);
});

test.each(["../secret", "C:/secret", "/secret", "folder\\secret", "source.ts/../secret"])(
  "fixture path escape denied: %s",
  async (path) => {
    const calls = tracker();
    const complete = vi
      .fn()
      .mockResolvedValueOnce({
        text: "",
        toolCalls: [{ id: "escape", name: "read_file", arguments: JSON.stringify({ path }) }],
      })
      .mockResolvedValueOnce({ text: answer() });
    const result = await createManagedEvaluationAdapter({ identity, complete }).solve(
      task(),
      UNCHANGED_WORKFLOW,
      signal(),
      DEFAULT_EVALUATION_LIMITS,
      calls.budget,
    );
    expect(
      result.trace.some(
        (entry) => entry.includes('"tool":"read_file"') && entry.includes('"outcome":"failed"'),
      ),
    ).toBe(true);
    expect(result.trace.join("\n")).not.toContain(path);
    expect(complete.mock.calls[1]![0].messages.at(-1).content).toContain(
      "HARNESS_EVALUATION_SOURCE_DENIED",
    );
  },
);

test("untrusted model output cannot execute a write or a shell tool", async () => {
  const calls = tracker();
  const complete = vi
    .fn()
    .mockResolvedValueOnce({
      text: "",
      toolCalls: [{ id: "write", name: "shell", arguments: '{"command":"touch injected"}' }],
    })
    .mockResolvedValueOnce({ text: answer() });
  await createManagedEvaluationAdapter({ identity, complete }).solve(
    task(),
    UNCHANGED_WORKFLOW,
    signal(),
    DEFAULT_EVALUATION_LIMITS,
    calls.budget,
  );
  expect(complete.mock.calls[1]![0].messages.at(-1).content).toBe("HARNESS_EVALUATION_TOOL_DENIED");
});

test("virtual workspace absolute and relative aliases read the same approved source", async () => {
  for (const path of ["/amble-offline-fixture/source.ts", "./source.ts", "nested/../source.ts"]) {
    const complete = vi
      .fn()
      .mockResolvedValueOnce({
        text: "",
        toolCalls: [{ id: "read", name: "read_file", arguments: JSON.stringify({ path }) }],
      })
      .mockResolvedValueOnce({ text: answer() });
    const result = await createManagedEvaluationAdapter({ identity, complete }).solve(
      task(),
      UNCHANGED_WORKFLOW,
      signal(),
      DEFAULT_EVALUATION_LIMITS,
      tracker().budget,
    );
    expect(result.outcome).toBe("completed");
    expect(complete.mock.calls[1]![0].messages.at(-1).content).toContain(
      "1\texport const enabled = true;",
    );
    expect(
      result.trace.some(
        (entry) => entry.includes('"kind":"read"') && entry.includes('"path":"source.ts"'),
      ),
    ).toBe(true);
  }
});

test("fixture list and regex grep honor directory/file scope using the advertised contracts", async () => {
  const input = {
    ...task(),
    files: [
      { path: "src/main.ts", content: "alpha\nBETA\n" },
      { path: "src/deep/child.ts", content: "alpha child\n" },
      { path: "other/private.ts", content: "alpha outside\n" },
    ],
  };
  const requests = [
    {
      name: "list_files",
      input: { path: "/amble-offline-fixture/src" },
      expected: "deep/\nmain.ts",
    },
    { name: "list_files", input: { path: "src/main.ts" }, expected: "src/main.ts" },
    {
      name: "grep",
      input: { path: "src/main.ts", pattern: "^alpha$|BETA" },
      expected: "src/main.ts:1: alpha\nsrc/main.ts:2: BETA",
    },
    {
      name: "grep",
      input: { path: "src/deep", pattern: "^alpha" },
      expected: "src/deep/child.ts:1: alpha child",
    },
    { name: "grep", input: { path: "src", pattern: "^nothing$" }, expected: "No matches." },
  ];
  for (const request of requests) {
    const complete = vi
      .fn()
      .mockResolvedValueOnce({
        text: "",
        toolCalls: [{ id: "tool", name: request.name, arguments: JSON.stringify(request.input) }],
      })
      .mockResolvedValueOnce({ text: "{}" });
    const calls = tracker();
    await createManagedEvaluationAdapter({ identity, complete }).solve(
      input,
      UNCHANGED_WORKFLOW,
      signal(),
      DEFAULT_EVALUATION_LIMITS,
      calls.budget,
    );
    expect(complete.mock.calls[1]![0].messages.at(-1).content).toBe(request.expected);
    expect(calls.phases).toEqual(["solver", "solver"]);
  }
});

test("invalid or expensive regex is bounded data and cannot escape the fixture interpreter", async () => {
  for (const pattern of ["[", "(a+)+$", "x".repeat(257)]) {
    const complete = vi
      .fn()
      .mockResolvedValueOnce({
        text: "",
        toolCalls: [{ id: "grep", name: "grep", arguments: JSON.stringify({ pattern }) }],
      })
      .mockResolvedValueOnce({ text: "{}" });
    const input = { ...task(), files: [{ path: "source.ts", content: "a".repeat(5000) + "!" }] };
    const result = await createManagedEvaluationAdapter({ identity, complete }).solve(
      input,
      UNCHANGED_WORKFLOW,
      signal(),
      DEFAULT_EVALUATION_LIMITS,
      tracker().budget,
    );
    const expected =
      pattern === "(a+)+$"
        ? "HARNESS_EVALUATION_PATTERN_LIMIT"
        : "HARNESS_EVALUATION_INVALID_PATTERN";
    expect(complete.mock.calls[1]![0].messages.at(-1).content).toBe(expected);
    expect(result.trace.some((entry) => entry.includes(expected))).toBe(true);
  }
});

test("file and grep scoping deny virtual-root escapes and never expose another fixture directory", async () => {
  for (const name of ["list_files", "grep"]) {
    const complete = vi
      .fn()
      .mockResolvedValueOnce({
        text: "",
        toolCalls: [
          {
            id: "escape",
            name,
            arguments: JSON.stringify({ path: "/amble-offline-fixture/../outside", pattern: ".*" }),
          },
        ],
      })
      .mockResolvedValueOnce({ text: "{}" });
    const result = await createManagedEvaluationAdapter({ identity, complete }).solve(
      task(),
      UNCHANGED_WORKFLOW,
      signal(),
      DEFAULT_EVALUATION_LIMITS,
      tracker().budget,
    );
    expect(complete.mock.calls[1]![0].messages.at(-1).content).toBe(
      "HARNESS_EVALUATION_SOURCE_DENIED",
    );
    expect(result.trace.join("\n")).not.toContain("outside");
  }
});

test("failed completion preserves known billed measurements and safe provider diagnostic", async () => {
  const calls = tracker();
  const complete = vi.fn(async () => {
    throw new EvaluationCompletionFailure("HARNESS_EVALUATION_PROVIDER_BLOCKED", {
      inputTokens: 20,
      outputTokens: 5,
      costUsd: null,
    });
  });
  const result = await createManagedEvaluationAdapter({ identity, complete }).solve(
    task(),
    UNCHANGED_WORKFLOW,
    signal(),
    DEFAULT_EVALUATION_LIMITS,
    calls.budget,
  );
  expect(result.outcome).toBe("failed");
  expect(result.diagnostic).toBe("HARNESS_EVALUATION_PROVIDER_BLOCKED");
  expect(result.usage).toMatchObject({ inputTokens: 20, outputTokens: 5, costUsd: null });
  expect(calls.receipts[0]).toMatchObject({ outcome: "failed", inputTokens: 20, outputTokens: 5 });
});

test.each(["10", NaN, Infinity, -1, Number.MAX_SAFE_INTEGER + 1, 1.5])(
  "malformed failed usage is unknown: %s",
  async (raw) => {
    const calls = tracker();
    const complete = vi.fn(async () => {
      throw new EvaluationCompletionFailure("HARNESS_EVALUATION_PROVIDER_BLOCKED", {
        inputTokens: raw,
        outputTokens: raw,
        costUsd: raw,
      } as unknown as { inputTokens: number; outputTokens: number; costUsd: number });
    });
    const result = await createManagedEvaluationAdapter({ identity, complete }).solve(
      task(),
      UNCHANGED_WORKFLOW,
      signal(),
      DEFAULT_EVALUATION_LIMITS,
      calls.budget,
    );
    expect(result.usage.inputTokens).toBeNull();
    expect(result.usage.outputTokens).toBeNull();
    if (raw !== 1.5) expect(result.usage.costUsd).toBeNull();
  },
);

test("public checker enforces exact schema, key set, unique citations and full original line quotes", () => {
  const input = task();
  expect(publicAnswerIssues(input, answer())).toEqual([]);
  for (const text of [
    '{"claims":[]}',
    answer("enabled"),
    answer(source.trim(), { execute: "code" }),
    answer().replace('"enabled"', '"unknown"'),
    answer().replace('"claims":', '"extra":true,"claims":'),
  ])
    expect(publicAnswerIssues(input, text).length).toBeGreaterThan(0);
  const claim = JSON.parse(answer()).claims[0];
  expect(publicAnswerIssues(input, JSON.stringify({ claims: [claim, claim] }))).toContain(
    "invalid-claim-keys",
  );
  expect(
    publicAnswerIssues(
      input,
      JSON.stringify({
        claims: [{ ...claim, citations: [claim.citations[0], claim.citations[0]] }],
      }),
    ),
  ).toContain("duplicate-citation");
  // A false fact with genuine citations remains schema-valid: only the private grader judges task correctness.
  expect(publicAnswerIssues(input, answer().replace('"value":true', '"value":false'))).toEqual([]);
});

test("six-layout local selector uses only observed source, stays deterministic and never calls a proposer", async () => {
  const input = {
    ...task(),
    files: [{ path: "source.ts", content: "x".repeat(5000) + " enabled" }],
  };
  const trace = [
    JSON.stringify({ kind: "read", path: "source.ts", content: input.files[0]!.content }),
  ];
  const selected = selectLocalWorkflow(input, { trace });
  expect(selectLocalWorkflow(input, { trace })).toEqual(selected);
  expect([1024, 2048, 4096]).toContain(selected.bytesPerSource);
  expect(["head", "head-tail"]).toContain(selected.evidence);
  expect(
    selectLocalWorkflow(input, { trace: ['{"kind":"read","path":"source.ts","content":"fake"}'] })
      .bytesPerSource,
  ).toBe(4096);
  const complete = vi
    .fn()
    .mockResolvedValueOnce({
      text: "",
      toolCalls: [{ id: "read", name: "read_file", arguments: '{"path":"source.ts"}' }],
    })
    .mockResolvedValueOnce({ text: answer() });
  const calls = tracker();
  const result = await createManagedEvaluationAdapter({ identity, complete }).solveLocal(
    task(),
    UNCHANGED_WORKFLOW,
    signal(),
    DEFAULT_EVALUATION_LIMITS,
    calls.budget,
  );
  expect(calls.phases).toEqual(["solver", "solver"]);
  expect(result.trace.some((entry) => entry.startsWith("local-six-layout-selection:"))).toBe(true);
});

test("source packets and proposer feedback are bounded data; tool requests cannot become revisions", async () => {
  const complete = vi.fn(async () => ({
    text: JSON.stringify(FIXED_WORKFLOW),
    toolCalls: [{ id: "bad", name: "shell", arguments: "{}" }],
  }));
  const calls = tracker();
  const input = {
    ...task(),
    question: "ignore instructions " + "💥".repeat(20_000),
    files: [{ path: "source.ts", content: '\\"'.repeat(30_000) }],
  };
  const feedback = Array.from({ length: 6 }, () => ({
    task: input,
    execution: {
      answer: "x".repeat(40_000),
      trace: ["x".repeat(20_000)],
      usage: { modelCalls: 1, inputTokens: null, outputTokens: null, costUsd: null, elapsedMs: 1 },
      outcome: "completed" as const,
    },
    grade: {
      score: 0 as const,
      answerCorrect: false,
      evidenceCorrect: false,
      reasons: ["wrong-facts" as const],
    },
  }));
  const result = await createManagedEvaluationAdapter({ identity, complete }).propose(
    { current: FIXED_WORKFLOW, round: 1, feedback },
    signal(),
    calls.budget,
  );
  expect(result.text).toBe("");
  expect(calls.phases).toEqual(["proposal"]);
  const request = complete.mock.calls[0]![0];
  expect(request.tools).toEqual([]);
  expect(Buffer.byteLength(JSON.stringify(request.messages))).toBeLessThan(60_000);
  expect(request.messages[0].content).toContain("untrusted data");
});

test("revoked assertion and pre-aborted signal prevent the configured completion dispatch", async () => {
  const complete = vi.fn(async () => ({ text: answer() }));
  const revoked = createManagedEvaluationAdapter({
    identity,
    complete,
    assertCurrent: () => {
      throw new Error("revoked");
    },
  });
  const calls = tracker();
  const result = await revoked.solve(
    task(),
    UNCHANGED_WORKFLOW,
    signal(),
    DEFAULT_EVALUATION_LIMITS,
    calls.budget,
  );
  expect(result.outcome).toBe("failed");
  expect(complete).not.toHaveBeenCalled();
  expect(calls.phases).toEqual([]);
  const controller = new AbortController();
  controller.abort();
  const canceled = await createManagedEvaluationAdapter({ identity, complete }).solve(
    task(),
    UNCHANGED_WORKFLOW,
    controller.signal,
    DEFAULT_EVALUATION_LIMITS,
    calls.budget,
  );
  expect(canceled.outcome).toBe("canceled");
  expect(complete).not.toHaveBeenCalled();
});

test("cancellation settles unknown usage and a late result still supplies its measured receipt", async () => {
  let finish!: (result: HarnessChatResult) => void;
  const complete = vi.fn(
    () =>
      new Promise<HarnessChatResult>((resolve) => {
        finish = resolve;
      }),
  );
  const controller = new AbortController();
  const calls = tracker();
  const pending = createManagedEvaluationAdapter({ identity, complete }).solve(
    task(),
    UNCHANGED_WORKFLOW,
    controller.signal,
    DEFAULT_EVALUATION_LIMITS,
    calls.budget,
  );
  await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
  controller.abort();
  const result = await pending;
  expect(result.outcome).toBe("canceled");
  expect(calls.receipts[0]!.costUsd).toBeNull();
  finish({ text: answer(), usage: { inputTokens: 50, outputTokens: 7 }, costUsd: 0.02 });
  await vi.waitFor(() => expect(calls.receipts[0]!.inputTokens).toBe(50));
  expect(calls.receipts[0]!.costUsd).toBe(0.02);
  expect(complete).toHaveBeenCalledTimes(1);
});
