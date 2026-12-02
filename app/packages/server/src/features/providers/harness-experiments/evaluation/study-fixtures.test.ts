import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { benchmarkSnapshotHash, validateBenchmarkSources } from "./grading.js";
import {
  assertStudySplitIsolation,
  createStudyRepositoryBenchmark,
  studyBenchmarkManifest,
} from "./study-fixtures.js";
import { authenticIdentityOrigin, authenticIdentitySource } from "./study-identity-source.js";
import type { BenchmarkCitation, BenchmarkTask } from "./types.js";

const EXPECTED: Record<string, Record<string, string | number | boolean>> = {
  "rollback-partial": { result: "rolled-back", version: 7, values: "SEED" },
  "commit-all": { result: "committed", version: 8, values: "SEED,A,B" },
  "skip-to-origin": { status: "ok", target: "origin", calls: 3 },
  "fatal-short-circuit": { status: "failed", target: "none", calls: 2 },
  "canonical-key-order": { equal: true, home_equal: true },
  "missing-session": { missing: true },
  "transitive-closure": { invalidated: "screen,theme,tokens", count: 3 },
  "isolated-and-unknown": { invalidated: "docs", count: 1 },
  "release-idempotence": { free: 20, held: 0, second: false },
  "consume-then-deny": { free: 3, held: 0, second: false },
  "unique-member-count": { result: "pending", yes: 1 },
  "veto-overrides-quorum": { result: "rejected", yes: 2 },
  "opposite-side-order": { count: 1, payload: "A+B" },
  "expiry-before-match": { count: 0, payload: "" },
  "recursive-merge-array-replace": { theme: "dark", items_count: 1, has_token: true },
  "null-deletes-key": { theme: "light", items_count: 3, has_token: false },
};
function citation(
  task: BenchmarkTask,
  path: string,
  startLine: number,
  endLine: number,
): BenchmarkCitation {
  return {
    path,
    startLine,
    endLine,
    quote: task.files
      .find((file) => file.path === path)!
      .content.split("\n")
      .slice(startLine - 1, endLine)
      .join("\n"),
  };
}
function completeAnswer(task: BenchmarkTask) {
  const values = EXPECTED[task.id.split("/").at(-1)!]!;
  return {
    claims: Object.entries(values).map(([key, value]) => ({
      key,
      value,
      citations: completeCitations(task, key),
    })),
  };
}
function completeCitations(task: BenchmarkTask, key: string): BenchmarkCitation[] {
  if (!task.id.includes("amble-cache-identity"))
    return task.files.map((file) =>
      citation(task, file.path, 1, file.content.trimEnd().split("\n").length),
    );
  if (key === "missing")
    return [citation(task, "src/cases.ts", 1, 11), citation(task, "src/identity.ts", 41, 43)];
  return [
    citation(task, "src/cases.ts", 1, 11),
    citation(task, "src/identity.ts", 19, 30),
    citation(task, "src/identity.ts", 34, 34),
    citation(task, "src/identity.ts", 47, 53),
  ];
}
function wrongValue(value: string | number | boolean): string | number | boolean {
  if (typeof value === "boolean") return !value;
  if (typeof value === "number") return value + 1;
  return `${value}!`;
}

describe("structurally fresh feasibility corpus", () => {
  it("binds executed assembly and seed mapping into revision and sealed commitments without opening tasks", () => {
    const original = createStudyRepositoryBenchmark(0);
    const before = studyBenchmarkManifest(original);
    const assembly = createStudyRepositoryBenchmark.toString();
    const changed = assembly.replace(/seed\s*%\s*7/, "seed % 11");
    expect(changed).not.toBe(assembly);
    // Fault-inject a changed executed-assembly fingerprint while keeping public
    // task material identical. Seed zero also maps to zero under either divisor.
    const reflectedConstructor: { toString(): string } = createStudyRepositoryBenchmark;
    const fingerprint = vi.spyOn(reflectedConstructor, "toString").mockReturnValue(changed);
    try {
      const edited = createStudyRepositoryBenchmark(0);
      const after = studyBenchmarkManifest(edited);
      expect(edited.development).toEqual(original.development);
      expect(edited.revision).not.toBe(original.revision);
      for (const [index, identity] of after.tasks.entries()) {
        expect(identity.definitionHash).not.toBe(before.tasks[index]!.definitionHash);
        if (identity.phase === "confirmation") expect(identity.snapshotHash).toBeNull();
      }
    } finally {
      fingerprint.mockRestore();
    }
  });

  it("provides explicit ancestry-safe development splits and does not construct sealed tasks", () => {
    const benchmark = createStudyRepositoryBenchmark(0);
    const manifest = studyBenchmarkManifest(benchmark);
    expect(Object.keys(benchmark).sort()).toEqual([
      "development",
      "grade",
      "id",
      "loadEvaluation",
      "revision",
    ]);
    expect(benchmark.development).toHaveLength(10);
    expect(manifest).toMatchObject({
      qualification: "feasibility-only",
      sealedTaskCount: 6,
      independentExternalRepositories: 0,
      authenticRepositoryAncestors: 1,
      syntheticTemplateLineages: 7,
    });
    expect(manifest.development.feedbackIds).toHaveLength(6);
    expect(manifest.development.selectionIds).toHaveLength(4);
    expect(
      new Set([...manifest.development.feedbackIds, ...manifest.development.selectionIds]),
    ).toEqual(new Set(benchmark.development.map((task) => task.id)));
    for (const identity of manifest.tasks) {
      expect(identity.definitionHash).toMatch(/^[0-9a-f]{64}$/);
      if (identity.phase === "confirmation") expect(identity.snapshotHash).toBeNull();
      else expect(identity.snapshotHash).toMatch(/^[0-9a-f]{64}$/);
      if (identity.ancestryId === "amble-foundation") expect(identity.phase).toBe("feedback");
    }
    expect(() => assertStudySplitIsolation(manifest.tasks)).not.toThrow();
    expect(studyBenchmarkManifest(benchmark)).toEqual(manifest);
  });

  it("opens one immutable cached confirmation block only through its supplier", async () => {
    const benchmark = createStudyRepositoryBenchmark(0);
    const sealed = studyBenchmarkManifest(benchmark);
    const tasks = await benchmark.loadEvaluation();
    expect(tasks).toHaveLength(6);
    expect(await benchmark.loadEvaluation()).toBe(tasks);
    expect(Object.isFrozen(tasks)).toBe(true);
    const opened = studyBenchmarkManifest(benchmark);
    expect(opened.tasks.every((task) => task.snapshotHash !== null)).toBe(true);
    expect(
      sealed.tasks
        .filter((task) => task.phase === "confirmation")
        .every((task) => task.snapshotHash === null),
    ).toBe(true);
    expect(() => assertStudySplitIsolation(opened.tasks)).not.toThrow();
    for (const task of [...benchmark.development, ...tasks]) {
      expect(Object.isFrozen(task)).toBe(true);
      expect(Object.isFrozen(task.files[0])).toBe(true);
      expect(Object.isFrozen(task.answerSchema)).toBe(true);
      expect(benchmarkSnapshotHash(task.files)).toBe(task.snapshotHash);
    }
    const all = [...benchmark.development, ...tasks];
    expect(new Set(all.map((task) => task.question)).size).toBe(16);
  });

  it("declares complete branch blocks and keeps seeded clones in the same lineage", () => {
    const a = studyBenchmarkManifest(createStudyRepositoryBenchmark(0));
    const b = studyBenchmarkManifest(createStudyRepositoryBenchmark(1));
    expect(a.revision).not.toBe(b.revision);
    expect(a.tasks.map((task) => task.ancestryId)).toEqual(b.tasks.map((task) => task.ancestryId));
    expect(a.tasks.map((task) => task.structureId)).toEqual(
      b.tasks.map((task) => task.structureId),
    );
    for (const phase of ["feedback", "selection", "confirmation"]) {
      const block = a.tasks.filter((task) => task.phase === phase);
      expect(new Set(block.map((task) => task.blockId)).size).toBe(1);
      const repositories = new Set(block.map((task) => task.repositoryId));
      for (const id of repositories)
        expect(
          new Set(block.filter((task) => task.repositoryId === id).map((task) => task.questionType))
            .size,
        ).toBe(2);
    }
  });

  it("rejects renamed forks or identical structures/snapshots crossing phase boundaries", () => {
    const identities = studyBenchmarkManifest(createStudyRepositoryBenchmark(0)).tasks;
    const original = identities[0]!;
    const separate = identities.find((task) => task.phase === "selection")!;
    for (const key of ["repositoryId", "ancestryId", "structureId", "snapshotHash"] as const)
      expect(() =>
        assertStudySplitIsolation([original, { ...separate, [key]: original[key] }]),
      ).toThrow("STUDY_SPLIT_OVERLAP");
    expect(() => assertStudySplitIsolation([original, original])).toThrow("STUDY_DUPLICATE_TASK");
  });

  it("independently checks all literal expected answers against original source evidence", async () => {
    const benchmark = createStudyRepositoryBenchmark(0);
    for (const task of [...benchmark.development, ...(await benchmark.loadEvaluation())]) {
      expect(EXPECTED[task.id.split("/").at(-1)!], task.id).toBeDefined();
      expect(benchmark.grade(task, JSON.stringify(completeAnswer(task))), task.id).toEqual({
        score: 1,
        answerCorrect: true,
        evidenceCorrect: true,
        reasons: [],
      });
    }
  });

  it("fails wrong facts with true citations and missing causal links with nearby true quotes", async () => {
    const benchmark = createStudyRepositoryBenchmark(0);
    for (const task of [...benchmark.development, ...(await benchmark.loadEvaluation())]) {
      const wrong = completeAnswer(task);
      const value = wrong.claims[0]!.value;
      wrong.claims[0]!.value = wrongValue(value);
      expect(benchmark.grade(task, JSON.stringify(wrong)), task.id).toMatchObject({
        score: 0,
        answerCorrect: false,
        evidenceCorrect: true,
      });
      const missing = completeAnswer(task);
      missing.claims[0]!.citations = [citation(task, "src/cases.ts", 1, 1)];
      expect(benchmark.grade(task, JSON.stringify(missing)), task.id).toMatchObject({
        score: 0,
        answerCorrect: true,
        evidenceCorrect: false,
      });
    }
  });

  it("accepts branch-specific patch proofs without unrelated array/deletion/scalar effects", async () => {
    const benchmark = createStudyRepositoryBenchmark(0);
    const tasks = await benchmark.loadEvaluation();
    const task = tasks.find((entry) => entry.id.endsWith("/null-deletes-key"))!;
    const answer = completeAnswer(task);
    answer.claims.find((claim) => claim.key === "items_count")!.citations = [
      citation(task, "src/cases.ts", 1, 4),
      citation(task, "src/patch.ts", 2, 3),
      citation(task, "src/patch.ts", 9, 9),
    ];
    expect(benchmark.grade(task, JSON.stringify(answer)).score).toBe(1);
    const nested = tasks.find((entry) => entry.id.endsWith("/recursive-merge-array-replace"))!;
    const nestedAnswer = completeAnswer(nested);
    nestedAnswer.claims.find((claim) => claim.key === "theme")!.citations = [
      citation(nested, "src/cases.ts", 1, 4),
      citation(nested, "src/patch.ts", 2, 3),
      citation(nested, "src/patch.ts", 6, 6),
      citation(nested, "src/patch.ts", 9, 9),
    ];
    expect(benchmark.grade(nested, JSON.stringify(nestedAnswer)).score).toBe(1);
  });

  it("requires the actual import/dataflow link even when the right handler and outcome quotes are present", () => {
    const benchmark = createStudyRepositoryBenchmark(0);
    const task = benchmark.development.find((entry) => entry.id.endsWith("/skip-to-origin"))!;
    const answer = completeAnswer(task);
    answer.claims[0]!.citations = [
      citation(task, "src/cases.ts", 1, 3),
      citation(task, "src/handlers.ts", 1, 5),
      citation(task, "src/pipeline.ts", 3, 8),
    ];
    expect(benchmark.grade(task, JSON.stringify(answer))).toMatchObject({
      score: 0,
      answerCorrect: true,
      evidenceCorrect: false,
    });
    answer.claims[0]!.citations[2] = citation(task, "src/pipeline.ts", 1, 8);
    expect(benchmark.grade(task, JSON.stringify(answer)).score).toBe(1);
  });

  it("freezes authentic provenance against the exact line-normalized existing Amble module", () => {
    const actual = readFileSync(
      new URL("../../../agent-tools/agent-history-cache/identity.ts", import.meta.url),
      "utf8",
    ).replace(/\r\n/g, "\n");
    expect(authenticIdentitySource).toBe(actual);
    expect(createHash("sha256").update(actual).digest("hex")).toBe(
      authenticIdentityOrigin.normalizedSourceHash,
    );
    const task = createStudyRepositoryBenchmark(0).development.find((entry) =>
      entry.id.includes("amble-cache-identity"),
    )!;
    expect(task.files.find((file) => file.path === "src/identity.ts")!.content).toBe(actual);
    expect(authenticIdentityOrigin.normalizedSourceHash).toBe(
      "ce95c89f6be2799e2d20fe7166875b0aa89e48e5dad5982eb0795e3df280f666",
    );
  });

  it("exposes neither oracle definitions nor sealed sources through public serialization", () => {
    const benchmark = createStudyRepositoryBenchmark(0);
    const manifest = studyBenchmarkManifest(benchmark);
    for (const task of benchmark.development) {
      expect(Object.keys(task).sort()).toEqual([
        "answerSchema",
        "family",
        "files",
        "id",
        "question",
        "repositoryId",
        "snapshotHash",
      ]);
      expect(JSON.stringify(task)).not.toMatch(/"(?:proofs|expected|oracle|facts|grade)"\s*:/);
      expect(
        benchmark.grade(structuredClone(task), JSON.stringify(completeAnswer(task))).reasons,
      ).toEqual(["unknown-task"]);
    }
    expect(JSON.stringify(manifest)).not.toMatch(
      /"(?:content|question|proofs|expected|oracle|facts)"\s*:/,
    );
    expect(JSON.stringify(benchmark)).not.toContain("latest.set");
    expect(() => studyBenchmarkManifest({ ...benchmark })).toThrow("STUDY_UNKNOWN_BENCHMARK");
  });

  it("retains normalized bounded data-only paths without a filesystem or link escape", () => {
    for (const path of [
      "../secret",
      "/root",
      "C:/secret",
      "src\\link",
      "src//a",
      "src/CON",
      "src/.git/config",
    ])
      expect(() => validateBenchmarkSources([{ path, content: "text" }])).toThrow();
    expect(() =>
      validateBenchmarkSources([{ path: "src/a.ts", content: "text", target: "../../../secret" }]),
    ).toThrow();
    expect(() =>
      validateBenchmarkSources([{ path: "src/a.ts", content: "x".repeat(16385) }]),
    ).toThrow();
    expect(() =>
      validateBenchmarkSources([
        { path: "src/a.ts", content: "a" },
        { path: "SRC/a.ts", content: "b" },
      ]),
    ).toThrow();
    for (const seed of [-1, 0x100000000, NaN, 1.5])
      expect(() => createStudyRepositoryBenchmark(seed)).toThrow("STUDY_SEED_INVALID");
  });
});
