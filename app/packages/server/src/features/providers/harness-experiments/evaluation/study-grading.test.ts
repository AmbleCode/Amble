import { describe, expect, it } from "vitest";
import {
  benchmarkAnswerSchema,
  benchmarkSnapshotHash,
  validateBenchmarkSources,
} from "./grading.js";
import { createStudyGrader } from "./study-grading.js";
import type { BenchmarkCitation, BenchmarkTask } from "./types.js";

function control() {
  const files = validateBenchmarkSources([
    { path: "src/inputs.ts", content: "export const count = 0;\nexport const rate = 0;\n" },
    {
      path: "src/total.ts",
      content: 'import { count, rate } from "./inputs.js";\nexport const total = count * rate;\n',
    },
  ]);
  const task: BenchmarkTask = Object.freeze({
    id: "sensitivity/zero-product",
    repositoryId: "sensitivity",
    family: "grader-control",
    question: "Return total with causal original-source citations.",
    answerSchema: benchmarkAnswerSchema(["total"]),
    files,
    snapshotHash: benchmarkSnapshotHash(files),
  });
  const quote = (path: string, startLine: number, endLine = startLine): BenchmarkCitation => ({
    path,
    startLine,
    endLine,
    quote: files
      .find((file) => file.path === path)!
      .content.split("\n")
      .slice(startLine - 1, endLine)
      .join("\n"),
  });
  const count = quote("src/inputs.ts", 1);
  const rate = quote("src/inputs.ts", 2);
  const multiplication = quote("src/total.ts", 1, 2);
  const grader = createStudyGrader();
  grader.register(task, [
    {
      key: "total",
      value: 0,
      proofs: [
        [count, multiplication],
        [rate, multiplication],
      ],
    },
  ]);
  const answer = (value: unknown, citations: readonly BenchmarkCitation[], extras = {}) =>
    JSON.stringify({ claims: [{ key: "total", value, citations }], ...extras });
  return { task, grader, quote, count, rate, multiplication, answer };
}

describe("fresh-study independent grading sensitivity", () => {
  it("accepts either independently sufficient causal proof, not a single lexical oracle route", () => {
    const { task, grader, count, rate, multiplication, answer } = control();
    for (const proof of [
      [count, multiplication],
      [rate, multiplication],
    ])
      expect(grader.grade(task, answer(0, proof))).toEqual({
        score: 1,
        answerCorrect: true,
        evidenceCorrect: true,
        reasons: [],
      });
  });

  it("accepts exact fragmented citations collectively covering an original-source anchor", () => {
    const { task, grader, count, quote, answer } = control();
    expect(
      grader.grade(task, answer(0, [count, quote("src/total.ts", 1), quote("src/total.ts", 2)]))
        .score,
    ).toBe(1);
  });

  it("rejects wrong or mistyped facts even with all true causal quotes", () => {
    const { task, grader, count, multiplication, answer } = control();
    for (const value of [1, "0", false]) {
      const grade = grader.grade(task, answer(value, [count, multiplication]));
      expect(grade).toMatchObject({ score: 0, answerCorrect: false, evidenceCorrect: true });
      expect(grade.reasons).toContain("wrong-facts");
    }
  });

  it("rejects nearby true facts without the cross-file causal multiplication/import link", () => {
    const { task, grader, count, rate, quote, answer } = control();
    for (const citations of [
      [count, rate],
      [count, quote("src/total.ts", 2)],
      [quote("src/total.ts", 1, 2)],
    ]) {
      const grade = grader.grade(task, answer(0, citations));
      expect(grade).toMatchObject({ score: 0, answerCorrect: true, evidenceCorrect: false });
      expect(grade.reasons).toContain("missing-evidence");
    }
  });

  it("rejects forged paths, line spans, quotes, duplicate citations and out-of-bounds evidence", () => {
    const { task, grader, count, multiplication, answer } = control();
    const forged = [
      { ...count, path: "../src/inputs.ts" },
      { ...count, path: "SRC/inputs.ts" },
      { ...count, startLine: 2, endLine: 2 },
      { ...count, quote: "export const count = 1;" },
      { ...count, endLine: 13 },
      { ...count, quote: "x".repeat(2049) },
    ];
    for (const citation of forged)
      expect(grader.grade(task, answer(0, [citation, multiplication])).score).toBe(0);
    expect(grader.grade(task, answer(0, [count, count, multiplication])).reasons).toContain(
      "invalid-citation",
    );
    expect(
      grader.grade(task, answer(0, [count, multiplication, count, count, count])).reasons,
    ).toContain("invalid-answer");
  });

  it("rejects duplicate, extra, missing and oversized answers without leaking expected facts", () => {
    const { task, grader, count, multiplication, answer } = control();
    const claim = { key: "total", value: 0, citations: [count, multiplication] };
    for (const text of [
      JSON.stringify({ claims: [claim, claim] }),
      JSON.stringify({ claims: [claim, { ...claim, key: "extra" }] }),
      JSON.stringify({ claims: [] }),
      answer(0, [count, multiplication], { expected: 0 }),
      " ".repeat(16385),
      "not json",
    ]) {
      const grade = grader.grade(task, text);
      expect(grade.score).toBe(0);
      expect(Object.keys(grade).sort()).toEqual([
        "answerCorrect",
        "evidenceCorrect",
        "reasons",
        "score",
      ]);
    }
  });

  it("requires the original registered immutable task identity", () => {
    const { task, grader, count, multiplication, answer } = control();
    expect(grader.grade(structuredClone(task), answer(0, [count, multiplication])).reasons).toEqual(
      ["unknown-task"],
    );
  });

  it("keeps private definitions immutable and bounds proof search", () => {
    const { task, count, multiplication, answer } = control();
    const grader = createStudyGrader();
    const definition = { key: "total", value: 0, proofs: [[count, multiplication]] };
    grader.register(task, [definition]);
    definition.value = 9;
    expect(grader.grade(task, answer(0, [count, multiplication])).score).toBe(1);
    expect(() => grader.register(task, [definition])).toThrow("STUDY_ORACLE_INVALID");
    expect(() => createStudyGrader().register(task, [{ ...definition, proofs: [] }])).toThrow(
      "STUDY_ORACLE_INVALID",
    );
    const excessive = Array.from({ length: 5 }, (_, index) => ({
      key: `fact_${index}`,
      value: 0,
      proofs: [[count], [multiplication]],
    }));
    expect(() => createStudyGrader().register(task, excessive)).toThrow("STUDY_ORACLE_LIMIT");
  });
});
