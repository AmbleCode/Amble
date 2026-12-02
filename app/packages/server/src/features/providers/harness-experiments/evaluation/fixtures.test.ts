import { describe, expect, it } from "vitest";
import ts from "typescript";
import { assertBenchmarkSplitIsolation, createRepositoryBenchmark } from "./fixtures.js";
import type { BenchmarkAnswer, BenchmarkCitation, BenchmarkTask, FactValue } from "./types.js";

function source(task: BenchmarkTask, path: string): string {
  const found = task.files.find((entry) => entry.path === path);
  if (!found) throw new Error(`Missing test source ${path}`);
  return found.content;
}

function citation(
  task: BenchmarkTask,
  path: string,
  startLine: number,
  count: number,
): BenchmarkCitation {
  return {
    path,
    startLine,
    endLine: startLine + count - 1,
    quote: source(task, path)
      .split("\n")
      .slice(startLine - 1, startLine + count - 1)
      .join("\n"),
  };
}

function scenario(task: BenchmarkTask, count: number): BenchmarkCitation {
  const name = /(?:trace|follow) ([a-z0-9_]+)\(\)/i.exec(task.question)?.[1];
  const index = source(task, "src/scenarios.ts")
    .split("\n")
    .findIndex((line) => line.includes(`function ${name}()`));
  if (!name || index < 0) throw new Error("Missing test scenario");
  return citation(task, "src/scenarios.ts", index + 1, count);
}

function match(text: string, pattern: RegExp): string {
  const result = pattern.exec(text)?.[1];
  if (result === undefined) throw new Error(`Reference parser did not match ${pattern}`);
  return result;
}

function claims(
  values: Readonly<Record<string, FactValue>>,
  citations: readonly BenchmarkCitation[],
): BenchmarkAnswer {
  return { claims: Object.entries(values).map(([key, value]) => ({ key, value, citations })) };
}

// A test-only source reader independently computes the known traces. It does not
// import private facts, execute fixture programs, or run generated code.
function referenceAuthorization(task: BenchmarkTask): BenchmarkAnswer {
  const concrete = scenario(task, 4);
  const authority = source(task, "src/authority.ts");
  const publish = source(task, "src/publish.ts");
  const proof = [
    concrete,
    citation(task, "src/authority.ts", 1, 5),
    citation(task, "src/publish.ts", 1, 10),
  ];
  if (task.id.endsWith("current-publish")) {
    const raw = JSON.parse(match(concrete.quote, /return ("(?:[^"\\]|\\.)*");/)) as string;
    const prefix = JSON.parse(
      match(source(task, "src/normalize.ts"), /return ("[^"]+") \+/),
    ) as string;
    return claims(
      {
        result_code: match(publish, /return "([^"]+)";/),
        writes: 1,
        stored_payload: prefix + raw.trim().toUpperCase(),
      },
      [...proof, citation(task, "src/normalize.ts", 1, 3)],
    );
  }
  const wrongScope = task.id.endsWith("scope-before-load");
  const code = wrongScope
    ? match(authority, /if \(grant.scope[^\n]+new Error\("([^"]+)"\)/)
    : match(authority, /if \(!grant.active[^\n]+new Error\("([^"]+)"\)/);
  return claims({ result_code: code, writes: 0, loader_calls: wrongScope ? 0 : 1 }, [
    ...proof,
    citation(task, "src/scenarios.ts", 3, 7),
  ]);
}

function referenceConfiguration(task: BenchmarkTask): BenchmarkAnswer {
  const concrete = scenario(task, 3);
  const defaults = source(task, "src/defaults.ts");
  const fallback = Number(match(defaults, /DEFAULT_RETRIES = (\d+)/));
  const cap = Number(match(defaults, /MAX_RETRIES = (\d+)/));
  const defaultEnabled = match(defaults, /DEFAULT_ENABLED = (true|false)/) === "true";
  const fromLegacy = task.id.endsWith("legacy-with-preview");
  const preferredValid = task.id.endsWith("preferred-precedence");
  const retries =
    preferredValid || fromLegacy ? Number(match(concrete.quote, /retries: (\d+)/)) : fallback;
  const extra = Number(match(concrete.quote, /extra: (\d+)/));
  let enabled = defaultEnabled;
  if (fromLegacy) enabled = false;
  else if (preferredValid) enabled = match(concrete.quote, /enabled: (true|false)/) === "true";
  return claims(
    {
      selected_source: fromLegacy ? "paseo.json" : "amble.json",
      effective_retries: Math.min(cap, retries + extra),
      enabled,
    },
    [concrete, citation(task, "src/defaults.ts", 1, 3), citation(task, "src/resolve.ts", 1, 12)],
  );
}

function referenceQueue(task: BenchmarkTask): BenchmarkAnswer {
  const stale = task.id.endsWith("stale-completion");
  const owner = task.id.endsWith("owner-isolation");
  const blocked = task.id.endsWith("blocked-priority");
  const concrete = scenario(task, stale ? 6 : 4);
  const revision = Number(match(concrete.quote, /revision: (\d+)/));
  let values: Record<string, FactValue>;
  if (stale)
    values = {
      result_code: "stale",
      row_state: "running",
      row_revision: revision + Number(match(concrete.quote, /revision \+= (\d+)/)),
    };
  else if (owner)
    values = {
      chosen_id: match(concrete.quote, /id: "([^"]+)"/),
      chosen_revision: revision + 1,
      other_state: "ready",
    };
  else if (blocked)
    values = {
      chosen_id: [...concrete.quote.matchAll(/id: "([^"]+)"/g)][1]![1]!,
      blocked_state: "blocked",
      row_count: 2,
    };
  else values = { result_code: "settled", row_state: "done", row_revision: revision };
  return claims(values, [
    concrete,
    citation(task, "src/queue.ts", owner || blocked ? 3 : 12, owner || blocked ? 9 : 6),
  ]);
}

function reference(task: BenchmarkTask): BenchmarkAnswer {
  if (task.family === "authorization-revocation") return referenceAuthorization(task);
  if (task.family === "configuration-dataflow") return referenceConfiguration(task);
  return referenceQueue(task);
}

function withProof(
  answer: BenchmarkAnswer,
  key: string,
  citations: readonly BenchmarkCitation[],
): BenchmarkAnswer {
  return {
    claims: answer.claims.map((claim) =>
      claim.key === key ? Object.assign({}, claim, { citations }) : claim,
    ),
  };
}

describe("repository benchmark fixtures", () => {
  it("accepts the complete saved fixed empty-preferred pilot answer under the disclosed oracle correction", () => {
    // Exact answer from frozen gpt-sol-comparison01.json; a posthoc grader
    // regression, never new trial or candidate-selection evidence.
    const answer =
      '{"claims":[{"key":"selected_source","value":"amble.json","citations":[{"path":"src/scenarios.ts","startLine":6,"endLine":8,"quote":"export function empty_preferred_3aee67ab() {\\n  return resolve({}, { retries: 16, enabled: false }, { extra: 0, previewOnly: false });\\n}"},{"path":"src/resolve.ts","startLine":5,"endLine":5,"quote":"  const selected = preferred ?? legacy ?? {};"},{"path":"src/resolve.ts","startLine":10,"endLine":11,"quote":"  const source = preferred !== undefined ? \\"amble.json\\" : legacy !== undefined ? \\"paseo.json\\" : \\"defaults\\";\\n  return { source, retries: effective, enabled };"}]},{"key":"effective_retries","value":5,"citations":[{"path":"src/scenarios.ts","startLine":6,"endLine":8,"quote":"export function empty_preferred_3aee67ab() {\\n  return resolve({}, { retries: 16, enabled: false }, { extra: 0, previewOnly: false });\\n}"},{"path":"src/resolve.ts","startLine":5,"endLine":7,"quote":"  const selected = preferred ?? legacy ?? {};\\n  const retries = typeof selected.retries === \\"number\\" && Number.isInteger(selected.retries) && selected.retries > 0 ? selected.retries : DEFAULT_RETRIES;\\n  const effective = Math.min(MAX_RETRIES, retries + env.extra);"},{"path":"src/defaults.ts","startLine":1,"endLine":2,"quote":"export const DEFAULT_RETRIES = 5;\\nexport const MAX_RETRIES = 13;"}]},{"key":"enabled","value":true,"citations":[{"path":"src/scenarios.ts","startLine":6,"endLine":8,"quote":"export function empty_preferred_3aee67ab() {\\n  return resolve({}, { retries: 16, enabled: false }, { extra: 0, previewOnly: false });\\n}"},{"path":"src/resolve.ts","startLine":5,"endLine":5,"quote":"  const selected = preferred ?? legacy ?? {};"},{"path":"src/resolve.ts","startLine":8,"endLine":9,"quote":"  const configured = typeof selected.enabled === \\"boolean\\" ? selected.enabled : DEFAULT_ENABLED;\\n  const enabled = env.previewOnly ? false : configured;"},{"path":"src/defaults.ts","startLine":3,"endLine":3,"quote":"export const DEFAULT_ENABLED = true;"}]}]}';
    const benchmark = createRepositoryBenchmark();
    const task = benchmark.development.find(
      (entry) => entry.id === "development/configuration-dataflow/0-3aee67ab/empty-preferred",
    )!;
    expect(benchmark.grade(task, answer)).toEqual({
      score: 1,
      answerCorrect: true,
      evidenceCorrect: true,
      reasons: [],
    });
  });

  it("locks distinct development and held-out repositories with an unseen family", async () => {
    const benchmark = createRepositoryBenchmark();
    const heldOut = await benchmark.loadEvaluation();
    expect(benchmark.development).toHaveLength(12);
    expect(heldOut).toHaveLength(60);
    expect(new Set(benchmark.development.map((task) => task.repositoryId)).size).toBe(4);
    expect(new Set(heldOut.map((task) => task.repositoryId)).size).toBe(15);
    expect([...new Set(benchmark.development.map((task) => task.family))]).toEqual([
      "authorization-revocation",
      "configuration-dataflow",
    ]);
    for (const family of [
      "authorization-revocation",
      "configuration-dataflow",
      "queue-settlement",
    ]) {
      expect(heldOut.filter((task) => task.family === family)).toHaveLength(20);
    }
    expect(() => assertBenchmarkSplitIsolation(benchmark.development, heldOut)).not.toThrow();
    expect(await benchmark.loadEvaluation()).toBe(heldOut);
  });

  it("varies seeded source facts reproducibly, not just task labels", async () => {
    const first = createRepositoryBenchmark(41);
    const same = createRepositoryBenchmark(41);
    const other = createRepositoryBenchmark(42);
    expect(first.revision).toBe(same.revision);
    expect(first.development).toEqual(same.development);
    expect(await first.loadEvaluation()).toEqual(await same.loadEvaluation());
    expect(other.revision).not.toBe(first.revision);
    const defaults = (tasks: readonly BenchmarkTask[]) =>
      tasks
        .filter((task) => task.family === "configuration-dataflow")
        .map((task) => source(task, "src/defaults.ts"));
    expect(defaults(other.development)).not.toEqual(defaults(first.development));
    for (const seed of [-1, 0.5, Number.NaN, 0x1_0000_0000])
      expect(() => createRepositoryBenchmark(seed)).toThrow("BENCHMARK_SEED_INVALID");
  });

  it("keeps held-out oracles lazy and serializes only immutable public task data", async () => {
    const benchmark = createRepositoryBenchmark();
    const foreign = (await createRepositoryBenchmark().loadEvaluation())[0]!;
    expect(benchmark.grade(foreign, JSON.stringify(reference(foreign))).reasons).toEqual([
      "unknown-task",
    ]);
    expect(Object.keys(benchmark).sort()).toEqual([
      "development",
      "grade",
      "id",
      "loadEvaluation",
      "revision",
    ]);
    for (const task of [...benchmark.development, ...(await benchmark.loadEvaluation())]) {
      expect(Object.keys(task).sort()).toEqual([
        "answerSchema",
        "family",
        "files",
        "id",
        "question",
        "repositoryId",
        "snapshotHash",
      ]);
      expect(Object.isFrozen(task)).toBe(true);
      expect(Object.isFrozen(task.answerSchema)).toBe(true);
      expect(Object.isFrozen(task.answerSchema.properties)).toBe(true);
      expect(Object.isFrozen(task.files)).toBe(true);
      for (const file of task.files) {
        expect(Object.keys(file).sort()).toEqual(["content", "path"]);
        expect(Object.isFrozen(file)).toBe(true);
        expect(file.path).not.toMatch(/oracle|grading|expected|answer|test/);
      }
      const publicSchema = JSON.stringify(task.answerSchema);
      expect(publicSchema).not.toMatch(/expected|evidence|const|default/);
      const serialized = JSON.parse(JSON.stringify(task)) as BenchmarkTask;
      expect(benchmark.grade(serialized, JSON.stringify(reference(task))).reasons).toEqual([
        "unknown-task",
      ]);
    }
  });

  it("rejects duplicate IDs, source identities and normalized questions across splits", () => {
    const task = createRepositoryBenchmark().development[0]!;
    expect(() => assertBenchmarkSplitIsolation([task], [task])).toThrow("BENCHMARK_DUPLICATE_TASK");
    expect(() =>
      assertBenchmarkSplitIsolation([task], [{ ...task, id: "other", question: "unrelated" }]),
    ).toThrow("BENCHMARK_SPLIT_OVERLAP");
    expect(() =>
      assertBenchmarkSplitIsolation(
        [task],
        [
          {
            ...task,
            id: "other",
            snapshotHash: "other",
            question: `  ${task.question.toUpperCase().replaceAll(" ", "\n ")}  `,
          },
        ],
      ),
    ).toThrow("BENCHMARK_SPLIT_OVERLAP");
  });

  it("contains syntactically valid TypeScript repositories without executing sources", async () => {
    const benchmark = createRepositoryBenchmark();
    const repositories = new Map(
      [...benchmark.development, ...(await benchmark.loadEvaluation())].map((task) => [
        task.repositoryId,
        task,
      ]),
    );
    for (const task of repositories.values()) {
      const paths = new Set(task.files.map((file) => file.path));
      for (const file of task.files.filter((entry) => entry.path.endsWith(".ts"))) {
        const result = ts.transpileModule(file.content, {
          reportDiagnostics: true,
          fileName: file.path,
          compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
        });
        expect(result.diagnostics, `${task.repositoryId}/${file.path}`).toEqual([]);
        for (const imported of file.content.matchAll(/from "\.\/([a-z-]+)\.js"/g))
          expect(paths.has(`src/${imported[1]}.ts`)).toBe(true);
      }
    }
  });

  it("independently verifies every trace and rejects wrong facts with the same valid evidence", async () => {
    const benchmark = createRepositoryBenchmark();
    for (const task of [...benchmark.development, ...(await benchmark.loadEvaluation())]) {
      const answer = reference(task);
      expect(benchmark.grade(task, JSON.stringify(answer)), task.id).toEqual({
        score: 1,
        answerCorrect: true,
        evidenceCorrect: true,
        reasons: [],
      });
      const wrong = {
        claims: answer.claims.map((claim, index) =>
          index === 0
            ? Object.assign({}, claim, {
                value: typeof claim.value === "number" ? claim.value + 1 : `${claim.value}-wrong`,
              })
            : claim,
        ),
      };
      expect(benchmark.grade(task, JSON.stringify(wrong)), task.id).toMatchObject({
        score: 0,
        answerCorrect: false,
        evidenceCorrect: true,
        reasons: ["wrong-facts"],
      });
    }
  });

  it("requires only branch-specific configuration defaults and accepts individually quoted causal lines", async () => {
    const benchmark = createRepositoryBenchmark();
    const tasks = [...benchmark.development, ...(await benchmark.loadEvaluation())].filter(
      (task) => task.family === "configuration-dataflow",
    );
    for (const task of tasks) {
      const block = scenario(task, 3);
      const concrete = citation(task, "src/scenarios.ts", block.startLine + 1, 1);
      const fallback = /\/(?:empty|invalid)-preferred$/.test(task.id);
      const preview = task.id.endsWith("legacy-with-preview");
      let answer = withProof(reference(task), "selected_source", [
        concrete,
        citation(task, "src/resolve.ts", 10, 1),
      ]);
      answer = withProof(answer, "effective_retries", [
        concrete,
        citation(task, "src/resolve.ts", 5, 3),
        ...(fallback ? [citation(task, "src/defaults.ts", 1, 1)] : []),
        citation(task, "src/defaults.ts", 2, 1),
      ]);
      const flagProof = preview
        ? [concrete, citation(task, "src/resolve.ts", 9, 1)]
        : [
            concrete,
            citation(task, "src/resolve.ts", 5, 1),
            citation(task, "src/resolve.ts", 8, 2),
            ...(fallback ? [citation(task, "src/defaults.ts", 3, 1)] : []),
          ];
      answer = withProof(answer, "enabled", flagProof);
      expect(benchmark.grade(task, JSON.stringify(answer)), task.id).toMatchObject({
        score: 1,
        evidenceCorrect: true,
      });
      const missingPrecedence = withProof(answer, "effective_retries", [
        concrete,
        citation(task, "src/resolve.ts", 6, 2),
        citation(task, "src/defaults.ts", 1, 2),
      ]);
      expect(benchmark.grade(task, JSON.stringify(missingPrecedence)), task.id).toMatchObject({
        score: 0,
        answerCorrect: true,
        reasons: ["missing-evidence"],
      });
      const wrongFlagProof = flagProof.map((entry) =>
        entry.path === "src/resolve.ts" && entry.startLine >= 8
          ? citation(task, "src/resolve.ts", 7, 1)
          : entry,
      );
      expect(
        benchmark.grade(task, JSON.stringify(withProof(answer, "enabled", wrongFlagProof))),
        task.id,
      ).toMatchObject({ score: 0, answerCorrect: true, reasons: ["missing-evidence"] });
    }
  });

  it("distinguishes pre-await scope denial, post-await revocation and a successful write", async () => {
    const benchmark = createRepositoryBenchmark();
    const tasks = (await benchmark.loadEvaluation()).filter(
      (task) => task.family === "authorization-revocation" && task.repositoryId.includes("/0-"),
    );
    for (const task of tasks) {
      const block = scenario(task, 4);
      const scope = task.id.endsWith("scope-before-load");
      const current = task.id.endsWith("current-publish");
      const revision = task.id.endsWith("revision-during-load");
      const concrete = citation(task, "src/scenarios.ts", block.startLine + 1, scope ? 1 : 2);
      let answer = reference(task);
      if (current) {
        answer = withProof(answer, "writes", [concrete, citation(task, "src/publish.ts", 8, 1)]);
        expect(benchmark.grade(task, JSON.stringify(answer))).toMatchObject({ score: 1 });
        expect(
          benchmark.grade(
            task,
            JSON.stringify(
              withProof(answer, "writes", [concrete, citation(task, "src/publish.ts", 9, 1)]),
            ),
          ),
        ).toMatchObject({ score: 0, answerCorrect: true, reasons: ["missing-evidence"] });
        continue;
      }
      let checkpointStart = 6;
      let checkpointLength = 2;
      if (scope) {
        checkpointStart = 4;
        checkpointLength = 1;
      } else if (revision) {
        checkpointStart = 5;
        checkpointLength = 3;
      }
      const control = [
        concrete,
        citation(task, "src/authority.ts", scope ? 4 : 3, 1),
        citation(task, "src/publish.ts", checkpointStart, checkpointLength),
      ];
      answer = withProof(withProof(answer, "result_code", control), "writes", control);
      answer = withProof(
        answer,
        "loader_calls",
        scope
          ? [...control, citation(task, "src/scenarios.ts", 4, 1)]
          : [
              concrete,
              citation(task, "src/authority.ts", 3, 2),
              citation(task, "src/publish.ts", 4, 3),
              citation(task, "src/scenarios.ts", 6, 1),
            ],
      );
      expect(benchmark.grade(task, JSON.stringify(answer)), task.id).toMatchObject({ score: 1 });
      const nearMiss = scope
        ? [
            concrete,
            citation(task, "src/authority.ts", 3, 1),
            citation(task, "src/publish.ts", 4, 1),
          ]
        : [
            concrete,
            citation(task, "src/authority.ts", 3, 1),
            citation(task, "src/publish.ts", revision ? 6 : 4, revision ? 2 : 1),
          ];
      expect(
        benchmark.grade(task, JSON.stringify(withProof(answer, "result_code", nearMiss))),
        task.id,
      ).toMatchObject({ score: 0, answerCorrect: true, reasons: ["missing-evidence"] });
    }
  });

  it("does not require unrelated queue effects or settlement result codes for other claims", async () => {
    const benchmark = createRepositoryBenchmark();
    const tasks = (await benchmark.loadEvaluation()).filter(
      (task) => task.family === "queue-settlement" && task.repositoryId.includes("/0-"),
    );
    for (const task of tasks) {
      const stale = task.id.endsWith("stale-completion");
      const owner = task.id.endsWith("owner-isolation");
      const blocked = task.id.endsWith("blocked-priority");
      const block = scenario(task, stale ? 6 : 4);
      const concrete = citation(task, "src/scenarios.ts", block.startLine + 1, stale ? 4 : 2);
      let answer = reference(task);
      if (owner || blocked) {
        answer = withProof(answer, "chosen_id", [
          concrete,
          citation(task, "src/queue.ts", 4, 1),
          citation(task, "src/queue.ts", 6, 1),
          citation(task, "src/queue.ts", 10, 1),
        ]);
        answer = withProof(answer, owner ? "other_state" : "blocked_state", [
          concrete,
          citation(task, "src/queue.ts", 4, 1),
          citation(task, "src/queue.ts", 6, 1),
          citation(task, "src/queue.ts", 8, 1),
        ]);
        if (owner)
          answer = withProof(answer, "chosen_revision", [
            concrete,
            citation(task, "src/queue.ts", 4, 1),
            citation(task, "src/queue.ts", 6, 1),
            citation(task, "src/queue.ts", 9, 2),
          ]);
        else
          answer = withProof(answer, "row_count", [concrete, citation(task, "src/queue.ts", 4, 1)]);
      } else if (!stale) {
        answer = withProof(answer, "row_state", [concrete, citation(task, "src/queue.ts", 13, 3)]);
        answer = withProof(answer, "result_code", [
          concrete,
          citation(task, "src/queue.ts", 13, 2),
          citation(task, "src/queue.ts", 16, 1),
        ]);
        answer = withProof(answer, "row_revision", [
          concrete,
          citation(task, "src/queue.ts", 13, 3),
        ]);
      } else {
        for (const key of ["result_code", "row_state", "row_revision"])
          answer = withProof(answer, key, [concrete, citation(task, "src/queue.ts", 13, 2)]);
      }
      expect(benchmark.grade(task, JSON.stringify(answer)), task.id).toMatchObject({ score: 1 });
      const key = owner || blocked ? "chosen_id" : "row_state";
      const near = withProof(answer, key, [
        concrete,
        citation(task, "src/queue.ts", owner || blocked ? 5 : 16, 1),
      ]);
      expect(benchmark.grade(task, JSON.stringify(near)), task.id).toMatchObject({
        score: 0,
        answerCorrect: true,
        reasons: ["missing-evidence"],
      });
      const missingIdentity =
        owner || blocked
          ? [concrete, citation(task, "src/queue.ts", 4, 1), citation(task, "src/queue.ts", 10, 1)]
          : [concrete, citation(task, "src/queue.ts", 14, 2)];
      expect(
        benchmark.grade(task, JSON.stringify(withProof(answer, key, missingIdentity))),
        task.id,
      ).toMatchObject({ score: 0, answerCorrect: true, reasons: ["missing-evidence"] });
    }
  });
});
