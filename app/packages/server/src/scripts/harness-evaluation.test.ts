import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import type { AgentClient, ProviderRefreshContext } from "../server/agent/agent-sdk-types.js";

const { fetchCatalog, runEvaluationCli } = vi.hoisted(() => ({
  fetchCatalog: vi.fn(),
  runEvaluationCli: vi.fn(),
}));
vi.mock("../server/agent/providers/codex-app-server-agent.js", () => ({
  CodexAppServerAgentClient: class {
    provider = "codex";
    fetchCatalog = fetchCatalog;
  },
}));
vi.mock("../server/agent/providers/opencode-agent.js", () => ({
  OpenCodeAgentClient: class {
    provider = "opencode";
    fetchCatalog = fetchCatalog;
  },
}));
vi.mock("../features/providers/harness-experiments/evaluation/index.js", async (original) => ({
  ...(await original<
    typeof import("../features/providers/harness-experiments/evaluation/index.js")
  >()),
  runEvaluationCli,
}));
import { runConfiguredHarnessEvaluation } from "./harness-evaluation.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

const directories: string[] = [];
afterEach(async () => {
  fetchCatalog.mockReset();
  runEvaluationCli.mockReset();
  for (const path of directories.splice(0)) await removeTempDir(path);
});
async function outputPath() {
  const path = await createTempDir("amble-benchmark-launcher-test-", { cleanup: "manual" });
  directories.push(path);
  return join(path, "report.json");
}
const selected = ["--provider", "opencode", "--model", "opencode/space-bunny-free"];

test("explicit output is required and importing the launcher starts no provider", async () => {
  expect(fetchCatalog).not.toHaveBeenCalled();
  await expect(runConfiguredHarnessEvaluation([])).rejects.toThrow(
    "HARNESS_EVALUATION_INVALID_ARGUMENTS",
  );
  expect(fetchCatalog).not.toHaveBeenCalled();
});

test("existing evidence is preserved before a provider can be allocated", async () => {
  const output = await outputPath();
  await writeFile(output, "retained");
  await expect(runConfiguredHarnessEvaluation(["--output", output])).rejects.toThrow();
  expect(await readFile(output, "utf8")).toBe("retained");
  expect(fetchCatalog).not.toHaveBeenCalled();
});

test("invalid study mode cannot allocate a provider", async () => {
  const output = await outputPath();
  await expect(
    runConfiguredHarnessEvaluation(["--output", output, "--study-mode", "unbounded"]),
  ).rejects.toThrow("INVALID_ARGUMENTS");
  expect(fetchCatalog).not.toHaveBeenCalled();
});

test("study execution requires an explicit frozen policy before provider allocation", async () => {
  const output = await outputPath();
  await expect(
    runConfiguredHarnessEvaluation(["--output", output, "--study-mode", "development-only"]),
  ).rejects.toThrow("POLICY_REQUIRED");
  expect(fetchCatalog).not.toHaveBeenCalled();
});

test.each([
  { label: "empty", contents: "" },
  { label: "oversized", contents: "x".repeat(1_048_577) },
])("$label policy is denied before a provider can be allocated", async ({ contents }) => {
  const output = await outputPath();
  const policy = output + ".policy";
  await writeFile(policy, contents);
  await expect(
    runConfiguredHarnessEvaluation([
      "--output",
      output,
      "--study-mode",
      "development-only",
      "--policy-file",
      policy,
      ...selected,
    ]),
  ).rejects.toThrow("INVALID_POLICY");
  expect(fetchCatalog).not.toHaveBeenCalled();
});

test("missing or invalid recovery evidence is denied before provider allocation", async () => {
  const output = await outputPath();
  const recovery = output + ".unknown.jsonl";
  await writeFile(recovery, "not a durable admission journal\n");
  await expect(
    runConfiguredHarnessEvaluation(["--output", output, "--resume-journal", recovery, ...selected]),
  ).rejects.toThrow("JOURNAL_INTEGRITY");
  expect(fetchCatalog).not.toHaveBeenCalled();
});

test("interrupt during catalog preflight reaches its existing cancellation context", async () => {
  const output = await outputPath();
  const interruptListeners = process.listenerCount("SIGINT");
  const terminateListeners = process.listenerCount("SIGTERM");
  let context: ProviderRefreshContext | undefined;
  fetchCatalog.mockImplementation((_options, provided: ProviderRefreshContext) => {
    context = provided;
    return provided.runActivity("test-catalog-hold", () => new Promise(() => {}));
  });
  const pending = runConfiguredHarnessEvaluation(["--output", output, ...selected]);
  const rejected = expect(pending).rejects.toThrow("HARNESS_EVALUATION_CANCELED");
  await vi.waitFor(() => expect(fetchCatalog).toHaveBeenCalledTimes(1));
  process.emit("SIGINT");
  await rejected;
  expect(context?.signal.aborted).toBe(true);
  expect(process.listenerCount("SIGINT")).toBe(interruptListeners);
  expect(process.listenerCount("SIGTERM")).toBe(terminateListeners);
});

test.each([
  { selection: [] },
  { selection: ["--provider", "opencode"] },
  { selection: ["--model", "opencode/space-bunny-free"] },
])(
  "missing explicit selection never resolves or falls back to a transport: $selection",
  async ({ selection }) => {
    const output = await outputPath();
    const resolveTransport = vi.fn();
    await expect(
      runConfiguredHarnessEvaluation(["--output", output, ...selection], { resolveTransport }),
    ).rejects.toThrow("HARNESS_EXPERIMENT_UNAVAILABLE");
    expect(resolveTransport).not.toHaveBeenCalled();
    expect(fetchCatalog).not.toHaveBeenCalled();
  },
);

test("the injected configured source supplies the exact preferred identity and retained budgets", async () => {
  const output = await outputPath();
  const policy = output + ".policy";
  await writeFile(policy, "Development-only feasibility; confirmation stays disabled.");
  const client = { provider: "opencode", fetchCatalog } as unknown as AgentClient;
  const assertAuthorized = vi.fn();
  const resolveTransport = vi.fn(() => ({
    client,
    assertAuthorized,
    getInferenceConfig: () => ({
      isolation: "opencode" as const,
      providerOptions: { permission: "deny" },
    }),
  }));
  fetchCatalog.mockResolvedValue({
    models: [
      { provider: "codex", id: "gpt-6.1-sol", label: "Sol" },
      { provider: "opencode", id: "opencode-go/space-bunny", label: "Space Bunny" },
      { provider: "opencode", id: "opencode/space-bunny-free", label: "Space Bunny Free" },
    ],
    modes: [],
  });
  runEvaluationCli.mockResolvedValue(0);
  expect(
    await runConfiguredHarnessEvaluation(
      [
        "--output",
        output,
        ...selected,
        "--study-mode",
        "development-only",
        "--policy-file",
        policy,
        "--max-run-ms",
        "1800000",
        "--max-total-calls",
        "100",
      ],
      { resolveTransport },
    ),
  ).toBe(0);
  expect(resolveTransport).toHaveBeenCalledExactlyOnceWith("opencode");
  expect(assertAuthorized).toHaveBeenCalledTimes(2);
  expect(runEvaluationCli).toHaveBeenCalledWith(
    ["--max-run-ms", "1800000", "--max-total-calls", "100"],
    expect.objectContaining({
      adapter: expect.objectContaining({
        identity: expect.objectContaining({
          provider: "opencode",
          model: "opencode/space-bunny-free",
        }),
      }),
      study: { mode: "development-only" },
    }),
  );
  const ports = runEvaluationCli.mock.calls[0]![1];
  expect(
    ports.beforeEvaluation({
      limits: { maxRunMs: 1800000, maxTotalModelCalls: 100 },
      totals: { elapsedMs: 1, modelCalls: 1 },
    }),
  ).toBe(false);
  const start = JSON.parse(await readFile(output + ".start.json", "utf8"));
  expect(start.identity).toMatchObject({
    provider: "opencode",
    model: "opencode/space-bunny-free",
  });
  expect(start.reasoning).toBeNull();
});

test.each(["missing", "mismatched", "revoked", "model-unavailable"])(
  "%s transport configuration never starts the comparison or another provider",
  async (kind) => {
    const output = await outputPath();
    fetchCatalog.mockResolvedValue({
      models: [{ provider: "opencode", id: "opencode-go/space-bunny", label: "Paid model" }],
      modes: [],
    });
    const client = {
      provider: kind === "mismatched" ? "codex" : "opencode",
      fetchCatalog,
    } as unknown as AgentClient;
    const resolveTransport = vi.fn(() =>
      kind === "missing"
        ? undefined
        : {
            client,
            getInferenceConfig: () => ({
              isolation: "opencode" as const,
              providerOptions: { permission: "deny" },
            }),
            assertAuthorized: () => {
              if (kind === "revoked") throw new Error("revoked");
            },
          },
    );
    await expect(
      runConfiguredHarnessEvaluation(["--output", output, ...selected], { resolveTransport }),
    ).rejects.toThrow(kind === "revoked" ? "revoked" : "HARNESS_EXPERIMENT_UNAVAILABLE");
    expect(resolveTransport).toHaveBeenCalledExactlyOnceWith("opencode");
    expect(runEvaluationCli).not.toHaveBeenCalled();
  },
);

test("an unsupported native provider has no implicit source or fallback", async () => {
  const output = await outputPath();
  await expect(
    runConfiguredHarnessEvaluation([
      "--output",
      output,
      "--provider",
      "unknown",
      "--model",
      "model",
    ]),
  ).rejects.toThrow("HARNESS_EXPERIMENT_UNAVAILABLE");
  expect(fetchCatalog).not.toHaveBeenCalled();
  expect(runEvaluationCli).not.toHaveBeenCalled();
});

test.each(["--provider", "--model", "--thinking-option"])(
  "rejects every C0 character and DEL in %s before resolving a transport",
  async (field) => {
    const output = await outputPath();
    const resolveTransport = vi.fn();
    for (let index = 0; index < 33; index++) {
      const code = index === 32 ? 127 : index;
      const value = `fixture${String.fromCharCode(code)}value`;
      const args = [
        "--output",
        `${output}.${code}`,
        "--provider",
        field === "--provider" ? value : "opencode",
        "--model",
        field === "--model" ? value : "opencode/space-bunny-free",
      ];
      if (field === "--thinking-option") args.push(field, value);
      await expect(runConfiguredHarnessEvaluation(args, { resolveTransport })).rejects.toThrow(
        "HARNESS_EVALUATION_INVALID_ARGUMENTS",
      );
    }
    expect(resolveTransport).not.toHaveBeenCalled();
    expect(fetchCatalog).not.toHaveBeenCalled();
  },
);

test("a configured catalog that ignores its context cannot hold launcher cancellation", async () => {
  const output = await outputPath();
  fetchCatalog.mockImplementation(() => new Promise(() => {}));
  const client = { provider: "opencode", fetchCatalog } as unknown as AgentClient;
  const resolveTransport = () => ({
    client,
    getInferenceConfig: () => ({
      isolation: "opencode" as const,
      providerOptions: { permission: "deny" },
    }),
    assertAuthorized: () => {},
  });
  const pending = runConfiguredHarnessEvaluation(["--output", output, ...selected], {
    resolveTransport,
  });
  const rejected = expect(pending).rejects.toThrow("HARNESS_EVALUATION_CANCELED");
  await vi.waitFor(() => expect(fetchCatalog).toHaveBeenCalledOnce());
  process.emit("SIGINT");
  await rejected;
  expect(runEvaluationCli).not.toHaveBeenCalled();
});
