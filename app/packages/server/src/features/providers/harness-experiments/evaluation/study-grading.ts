import { createHash } from "node:crypto";
import { benchmarkGraderRevision, createOracleGrader } from "./grading.js";
import type { BenchmarkCitation, BenchmarkGrade, BenchmarkTask, FactValue } from "./types.js";

/** Each alternative is a complete causal proof, never a bag of optional keywords. */
export interface StudyExpectedFact {
  readonly key: string;
  readonly value: FactValue;
  readonly proofs: readonly (readonly BenchmarkCitation[])[];
}

/** Reuses the frozen validator's typed facts, exact quotes, identity and size bounds. */
export function createStudyGrader() {
  const registrations = new WeakMap<BenchmarkTask, ReturnType<typeof createOracleGrader>[]>();
  return {
    register(task: BenchmarkTask, facts: readonly StudyExpectedFact[]): void {
      if (registrations.has(task) || facts.length < 1 || facts.length > 8)
        throw new Error("STUDY_ORACLE_INVALID");
      let combinations: {
        key: string;
        value: FactValue;
        evidence: readonly BenchmarkCitation[];
      }[][] = [[]];
      for (const fact of facts) {
        if (fact.proofs.length < 1 || fact.proofs.length > 2)
          throw new Error("STUDY_ORACLE_INVALID");
        combinations = combinations.flatMap((previous) =>
          fact.proofs.map((evidence) =>
            previous.concat({ key: fact.key, value: fact.value, evidence }),
          ),
        );
        if (combinations.length > 16) throw new Error("STUDY_ORACLE_LIMIT");
      }
      const graders = combinations.map((combination) => {
        const grader = createOracleGrader();
        grader.register(task, combination);
        return grader;
      });
      registrations.set(task, graders);
    },
    grade(task: BenchmarkTask, answer: string): BenchmarkGrade {
      const graders = registrations.get(task);
      if (!graders)
        return {
          score: 0,
          answerCorrect: false,
          evidenceCorrect: false,
          reasons: ["unknown-task"],
        };
      // Each product contains one complete proof per claim. Partial alternatives
      // cannot be combined into a proof that no source execution supports.
      const results = graders.map((grader) => grader.grade(task, answer));
      const accepted = results.find((result) => result.score === 1);
      if (accepted) return accepted;
      const evidence = results.find((result) => result.evidenceCorrect);
      return evidence ?? results[0]!;
    },
  };
}

export function studyGraderRevision(): string {
  return createHash("sha256")
    .update(benchmarkGraderRevision())
    .update("complete-causal-proof-alternatives-v1;max-alternatives=2;max-products=16")
    .update(createStudyGrader.toString())
    .digest("hex");
}
