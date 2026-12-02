/** Explicit developer entry point. Importing this module never starts inference. */
import { createHash } from "node:crypto";
import { mkdir, open } from "node:fs/promises";
import {
  closeSync,
  openSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  fsyncSync,
  fstatSync,
  readSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pino from "pino";
import { CodexAppServerAgentClient } from "../server/agent/providers/codex-app-server-agent.js";
import { OpenCodeAgentClient } from "../server/agent/providers/opencode-agent.js";
import { raceProviderRefreshAbort } from "../server/agent/provider-refresh-deadline.js";
import {
  createConfiguredEvaluationCompletion,
  createManagedEvaluationAdapter,
  createRepositoryBenchmark,
  createStudyRepositoryBenchmark,
  studyBenchmarkManifest,
  createEvaluationJournal,
  readEvaluationRecovery,
  planStudyConfirmation,
  runEvaluationCli,
  type EvaluationIdentity,
  type ComparisonReport,
  type StudyFixtureManifest,
  type ConfiguredEvaluationCompletionOptions,
} from "../features/providers/harness-experiments/evaluation/index.js";

export interface HarnessEvaluationTransport {
  readonly client: ConfiguredEvaluationCompletionOptions["client"];
  readonly getInferenceConfig: ConfiguredEvaluationCompletionOptions["getInferenceConfig"];
  readonly assertAuthorized: () => void;
}

export interface HarnessEvaluationLaunchPorts {
  readonly resolveTransport: (provider: string) => HarnessEvaluationTransport | undefined;
}

function resolveNativeTransport(provider: string): HarnessEvaluationTransport | undefined {
  if (provider !== "opencode" && provider !== "codex") return undefined;
  const logger = pino({ level: "silent" });
  const client =
    provider === "opencode"
      ? new OpenCodeAgentClient(logger)
      : new CodexAppServerAgentClient(logger);
  return {
    client,
    getInferenceConfig: (requested) =>
      requested === provider
        ? {
            isolation: provider,
            providerOptions: provider === "opencode" ? { permission: "deny" } : {},
          }
        : null,
    assertAuthorized: () => {
      // This explicit local developer launcher uses the selected native account.
      // Source inference still forces its no-tool isolated session contract.
      if (client.provider !== provider) throw new Error("HARNESS_EXPERIMENT_UNAVAILABLE");
    },
  };
}

export async function runConfiguredHarnessEvaluation(
  args: readonly string[],
  ports: HarnessEvaluationLaunchPorts = { resolveTransport: resolveNativeTransport },
): Promise<number> {
  if (args[0] !== "--output" || !args[1] || args[1].startsWith("--")) {
    throw new Error("HARNESS_EVALUATION_INVALID_ARGUMENTS: --output <new-report.json> is required");
  }
  const output = resolve(args[1]);
  await mkdir(dirname(output), { recursive: true });
  // Reserve the result before allocating a provider. Existing evidence is never overwritten.
  const reportFile = await open(output, "wx");
  let journal: ReturnType<typeof createEvaluationJournal> | undefined;
  const controller = new AbortController();
  const stop = () => controller.abort(new Error("HARNESS_EVALUATION_CANCELED"));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    const launch = parseLaunchArguments(args.slice(2));
    const policyHash = launch.policyFile ? hashPolicy(launch.policyFile) : undefined;
    const benchmark = launch.studyMode
      ? createStudyRepositoryBenchmark()
      : createRepositoryBenchmark();
    const manifest = launch.studyMode ? studyBenchmarkManifest(benchmark) : undefined;
    const sourceInputs = captureSourceInputs();
    const freezeId = createHash("sha256")
      .update(
        JSON.stringify({
          sourceInputs,
          benchmark: { id: benchmark.id, revision: benchmark.revision },
          arguments: launch.numericArgs,
          studyMode: launch.studyMode,
          policyHash,
          selection: launch.selection,
        }),
      )
      .digest("hex");
    const recovery = launch.resumeJournal
      ? readEvaluationRecovery(resolve(launch.resumeJournal), freezeId)
      : undefined;
    journal = createEvaluationJournal(`${output}.calls.jsonl`, freezeId, { recovery });
    const identity: EvaluationIdentity = Object.freeze({
      provider: launch.selection.provider,
      model: launch.selection.model,
      measurement: "live",
      pricing: "unknown",
    });
    const transport = ports.resolveTransport(launch.selection.provider);
    if (!transport || transport.client.provider !== launch.selection.provider)
      throw new Error("HARNESS_EXPERIMENT_UNAVAILABLE: The selected transport is not configured");
    transport.assertAuthorized();
    const client = transport.client;
    const preflightSignal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]);
    preflightSignal.throwIfAborted();
    const catalog = await raceProviderRefreshAbort(
      preflightSignal,
      Promise.resolve().then(() =>
        client.fetchCatalog(
          { scope: "workspace", cwd: process.cwd(), force: false },
          {
            signal: preflightSignal,
            runActivity: async (_name, operation) => {
              preflightSignal.throwIfAborted();
              return raceProviderRefreshAbort(preflightSignal, operation());
            },
          },
        ),
      ),
    );
    transport.assertAuthorized();
    if (
      !catalog.models.some(
        (model) =>
          model.provider === launch.selection.provider &&
          model.id === launch.selection.model &&
          model.isSelectable !== false &&
          (!launch.selection.thinkingOptionId ||
            model.thinkingOptions?.some(
              (option) => option.id === launch.selection.thinkingOptionId,
            )),
      )
    )
      throw new Error(
        "HARNESS_EXPERIMENT_UNAVAILABLE: The selected model or reasoning is unavailable",
      );
    const complete = createConfiguredEvaluationCompletion({
      client,
      model: launch.selection.model,
      thinkingOptionId: launch.selection.thinkingOptionId,
      getInferenceConfig: transport.getInferenceConfig,
      getCatalog: async () => catalog.models,
      assertCurrent: () => {
        controller.signal.throwIfAborted();
        transport.assertAuthorized();
        if (launch.policyFile && hashPolicy(launch.policyFile) !== policyHash)
          throw new Error("HARNESS_EVALUATION_FROZEN_POLICY_CHANGED");
        if (JSON.stringify(captureSourceInputs()) !== JSON.stringify(sourceInputs))
          throw new Error("HARNESS_EVALUATION_FROZEN_SOURCE_CHANGED");
      },
    });
    const adapter = createManagedEvaluationAdapter({
      identity,
      complete,
      thinkingOptionId: launch.selection.thinkingOptionId,
    });
    writeEvidence(`${output}.start.json`, {
      startedAt: new Date().toISOString(),
      identity,
      reasoning: launch.selection.thinkingOptionId ?? null,
      benchmark: {
        id: benchmark.id,
        revision: benchmark.revision,
      },
      arguments: launch.numericArgs,
      freezeId,
      sourceInputs,
      policyHash,
      studyMode: launch.studyMode,
      manifest,
      journal: "versioned-fsynced-admission-settlement-checkpoint",
      accounting: "explicit-native-source-turns",
      internalProviderRetries: "not-observable",
      billingHardCap: false,
    });
    const durable = journal;
    return await runEvaluationCli(launch.numericArgs, {
      benchmark,
      adapter,
      localSolve: adapter.solveLocal,
      signal: controller.signal,
      freezeId,
      recovery,
      study: launch.studyMode ? { mode: launch.studyMode } : undefined,
      developmentSplit: manifest?.development,
      onAdmission: (receipt) => durable.recordAdmission(receipt),
      onCheckpoint: (checkpoint) => durable.checkpoint(checkpoint),
      onCall: (receipt) => {
        durable.recordSettlement(receipt);
      },
      beforeEvaluation: manifest
        ? (report) => {
            const plan = studyReadiness(report, manifest);
            writeEvidence(`${output}.readiness.json`, plan);
            return plan.eligible;
          }
        : undefined,
      onSelectionLocked: (workflow) => {
        const serialized = JSON.stringify(workflow);
        writeEvidence(`${output}.selection.json`, {
          lockedAt: new Date().toISOString(),
          workflow,
          sha256: createHash("sha256").update(serialized).digest("hex"),
        });
      },
      writeReport: async (report) => {
        await reportFile.writeFile(JSON.stringify(report, null, 2) + "\n");
        fsyncSync(reportFile.fd);
        if (manifest)
          writeEvidence(`${output}.final-readiness.json`, studyReadiness(report, manifest));
      },
      writeLine: (line) => {
        process.stdout.write(line + "\n");
      },
    });
  } finally {
    controller.abort();
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    // Late receipt sinks can append to the same verified file identity after disposal.
    journal?.close();
    await reportFile.close();
  }
}

function studyReadiness(report: ComparisonReport, manifest: StudyFixtureManifest) {
  return planStudyConfirmation(
    { minimumWorthwhileGain: 0.05, alternativeGain: 0.15, alpha: 0.05, power: 0.8 },
    {
      independentUnits: manifest.independentExternalRepositories,
      representativeSamplingAudited: false,
      freshConfirmation: true,
      graderAudited: false,
      durabilityAudited: false,
      powerDesignAudited: false,
    },
    {
      totalMs: report.limits.maxRunMs,
      totalCalls: report.limits.maxTotalModelCalls,
      developmentMs: Math.min(report.totals.elapsedMs, report.limits.maxRunMs),
      developmentCalls: report.totals.modelCalls,
      msPerIndependentUnit: null,
      callsPerIndependentUnit: null,
    },
  );
}

function writeEvidence(path: string, data: unknown) {
  const fd = openSync(path, "wx");
  try {
    writeFileSync(fd, JSON.stringify(data, null, 2) + "\n");
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

function parseLaunchArguments(args: readonly string[]) {
  let studyMode: "development-only" | "confirmation" | undefined;
  let resumeJournal: string | undefined;
  let policyFile: string | undefined;
  const numericArgs: string[] = [];
  const selected = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (!value) throw new Error("HARNESS_EVALUATION_INVALID_ARGUMENTS");
    if (["--provider", "--model", "--thinking-option"].includes(key!)) {
      if (
        selected.has(key!) ||
        value.trim() !== value ||
        value.length > 512 ||
        hasControlCharacter(value)
      )
        throw new Error("HARNESS_EVALUATION_INVALID_ARGUMENTS");
      selected.set(key!, value);
    } else if (key === "--study-mode") {
      if (studyMode || !["development-only", "confirmation"].includes(value))
        throw new Error("HARNESS_EVALUATION_INVALID_ARGUMENTS");
      studyMode = value as typeof studyMode;
    } else if (key === "--resume-journal") {
      if (resumeJournal) throw new Error("HARNESS_EVALUATION_INVALID_ARGUMENTS");
      resumeJournal = value;
    } else if (key === "--policy-file") {
      if (policyFile) throw new Error("HARNESS_EVALUATION_INVALID_ARGUMENTS");
      policyFile = resolve(value);
    } else numericArgs.push(key!, value);
  }
  if (studyMode && !policyFile) throw new Error("HARNESS_EVALUATION_POLICY_REQUIRED");
  const provider = selected.get("--provider"),
    model = selected.get("--model");
  if (!provider || !model)
    throw new Error(
      "HARNESS_EXPERIMENT_UNAVAILABLE: --provider and --model are required; no fallback is selected",
    );
  return {
    studyMode,
    resumeJournal,
    numericArgs,
    policyFile,
    selection: { provider, model, thinkingOptionId: selected.get("--thinking-option") },
  };
}

function hashPolicy(path: string) {
  const fd = openSync(path, "r");
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size < 1 || stat.size > 1_048_576)
      throw new Error("HARNESS_EVALUATION_INVALID_POLICY");
    const contents = Buffer.alloc(stat.size + 1);
    let count = 0;
    while (count < contents.length) {
      const read = readSync(fd, contents, count, contents.length - count, count);
      if (read === 0) break;
      count += read;
    }
    if (count !== stat.size) throw new Error("HARNESS_EVALUATION_INVALID_POLICY");
    return createHash("sha256").update(contents.subarray(0, count)).digest("hex");
  } finally {
    closeSync(fd);
  }
}

function captureSourceInputs() {
  const directory = fileURLToPath(
    new URL("../features/providers/harness-experiments/evaluation/", import.meta.url),
  );
  const paths = readdirSync(directory)
    .filter((name) => /\.(?:ts|js)$/.test(name))
    .sort();
  const entries = paths.map((name) => [
    name,
    createHash("sha256")
      .update(readFileSync(resolve(directory, name)))
      .digest("hex"),
  ]);
  const upstream = [
    "./harness-evaluation.ts",
    "../features/models/remote-models/source.ts",
    "../features/models/remote-models/index.ts",
    "../server/agent/providers/remote/harness/agent-session.ts",
    "../server/agent/providers/remote/harness/workspace-tools.ts",
    "../server/agent/providers/remote/harness/vendor-client.ts",
    "../server/agent/providers/codex-app-server-agent.ts",
    "../server/agent/providers/codex/remote-inference.ts",
    "../server/agent/providers/opencode-agent.ts",
  ];
  for (const relative of upstream) {
    const extension = import.meta.url.endsWith(".js") ? relative.replace(/\.ts$/, ".js") : relative;
    entries.push([
      relative,
      createHash("sha256")
        .update(readFileSync(new URL(extension, import.meta.url)))
        .digest("hex"),
    ]);
  }
  return Object.fromEntries(entries);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runConfiguredHarnessEvaluation(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
      return undefined;
    },
    () => {
      process.stderr.write(
        "HARNESS_EVALUATION_FAILED: No comparison completed; retained evidence files identify progress.\n",
      );
      process.exitCode = 1;
    },
  );
}
