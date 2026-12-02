import { createHash } from "node:crypto";
import { z } from "zod";
import type {
  BenchmarkAnswer,
  BenchmarkCitation,
  BenchmarkGrade,
  BenchmarkSource,
  BenchmarkTask,
  FactValue,
  GradeReason,
} from "./types.js";

const MAX_ANSWER_BYTES = 16_384;
const MAX_SOURCE_BYTES = 65_536;
const MAX_CITATION_LINES = 12;
const Key = z.string().regex(/^[a-z][a-z0-9_]{0,47}$/);
const Scalar = z.union([z.string().max(512), z.number().finite(), z.boolean()]);
const Citation = z
  .object({
    path: z.string().min(1).max(160),
    startLine: z.number().int().min(1).max(4096),
    endLine: z.number().int().min(1).max(4096),
    quote: z.string().min(1).max(2048),
  })
  .strict();
const Answer = z
  .object({
    claims: z
      .array(
        z
          .object({
            key: Key,
            value: Scalar,
            citations: z.array(Citation).min(1).max(4),
          })
          .strict(),
      )
      .min(1)
      .max(8),
  })
  .strict();
const Sources = z
  .array(
    z
      .object({
        path: z.string().min(1).max(160),
        content: z.string().min(1).max(16_384),
      })
      .strict(),
  )
  .min(1)
  .max(8);

/** A data-only POSIX path. No filesystem operation or symlink is accepted here. */
export function normalizeFixturePath(path: string): string {
  if (path.length > 160 || !/^[A-Za-z0-9._/-]+$/.test(path))
    throw new Error("BENCHMARK_FIXTURE_INVALID_PATH");
  const parts = path.split("/");
  if (
    parts.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        part.endsWith(".") ||
        part.toLowerCase() === ".git" ||
        /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),
    )
  )
    throw new Error("BENCHMARK_FIXTURE_INVALID_PATH");
  return path;
}

/** Closed file records deliberately have no link target, mode or executable port. */
export function validateBenchmarkSources(input: unknown): readonly BenchmarkSource[] {
  const files = Sources.parse(input);
  const paths = new Set<string>();
  let bytes = 0;
  for (const file of files) {
    normalizeFixturePath(file.path);
    const identity = file.path.toLowerCase();
    if (paths.has(identity) || file.content.includes("\r"))
      throw new Error("BENCHMARK_FIXTURE_INVALID_SOURCE");
    paths.add(identity);
    bytes += Buffer.byteLength(file.content, "utf8");
    if (bytes > MAX_SOURCE_BYTES || Buffer.byteLength(file.content, "utf8") > 16_384)
      throw new Error("BENCHMARK_FIXTURE_SOURCE_LIMIT");
  }
  return Object.freeze(
    files
      .sort((a, b) => {
        if (a.path === b.path) return 0;
        return a.path < b.path ? -1 : 1;
      })
      .map((file) => Object.freeze(file)),
  );
}

export function benchmarkSnapshotHash(files: readonly BenchmarkSource[]): string {
  return createHash("sha256")
    .update(JSON.stringify(files.map((file) => [file.path, file.content])))
    .digest("hex");
}

/** Host-private proof specification; never attach it to a BenchmarkTask. */
export interface ExpectedFact {
  readonly key: string;
  readonly value: FactValue;
  readonly evidence: readonly BenchmarkCitation[];
}

export function benchmarkAnswerSchema(keys: readonly string[]): Readonly<Record<string, unknown>> {
  return {
    type: "object",
    additionalProperties: false,
    required: ["claims"],
    properties: {
      claims: {
        type: "array",
        minItems: keys.length,
        maxItems: keys.length,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["key", "value", "citations"],
          properties: {
            key: { type: "string", enum: [...keys] },
            value: {
              anyOf: [{ type: "string", maxLength: 512 }, { type: "number" }, { type: "boolean" }],
            },
            citations: {
              type: "array",
              minItems: 1,
              maxItems: 4,
              items: {
                type: "object",
                additionalProperties: false,
                required: ["path", "startLine", "endLine", "quote"],
                properties: {
                  path: { type: "string", minLength: 1, maxLength: 160 },
                  startLine: { type: "integer", minimum: 1, maximum: 4096 },
                  endLine: { type: "integer", minimum: 1, maximum: 4096 },
                  quote: { type: "string", minLength: 1, maxLength: 2048 },
                },
              },
            },
          },
        },
      },
    },
  };
}

function validCitation(citation: BenchmarkCitation, files: ReadonlyMap<string, string>): boolean {
  try {
    normalizeFixturePath(citation.path);
  } catch {
    return false;
  }
  const source = files.get(citation.path);
  if (
    !source ||
    citation.endLine < citation.startLine ||
    citation.endLine - citation.startLine >= MAX_CITATION_LINES
  )
    return false;
  const lines = source.split("\n");
  if (citation.endLine > lines.length) return false;
  return lines.slice(citation.startLine - 1, citation.endLine).join("\n") === citation.quote;
}

function covers(citations: readonly BenchmarkCitation[], required: BenchmarkCitation): boolean {
  // Every required original line must be present. Validated ranges may overlap
  // or partition the proof; a gap or another file can never supply a line.
  for (let line = required.startLine; line <= required.endLine; line++) {
    if (
      !citations.some(
        (citation) =>
          citation.path === required.path && citation.startLine <= line && citation.endLine >= line,
      )
    )
      return false;
  }
  return true;
}

function gradeKnown(
  answer: BenchmarkAnswer,
  facts: readonly ExpectedFact[],
  files: ReadonlyMap<string, string>,
): BenchmarkGrade {
  const reasons = new Set<GradeReason>();
  const claims = new Map(answer.claims.map((claim) => [claim.key, claim]));
  if (claims.size !== answer.claims.length)
    return { score: 0, answerCorrect: false, evidenceCorrect: false, reasons: ["invalid-answer"] };
  const expectedKeys = new Set(facts.map((fact) => fact.key));
  let evidenceCorrect = true;
  for (const claim of answer.claims) {
    if (!expectedKeys.has(claim.key)) {
      reasons.add("extra-facts");
      evidenceCorrect = false;
    }
    const unique = new Set<string>();
    for (const citation of claim.citations) {
      const identity = JSON.stringify(citation);
      if (!validCitation(citation, files) || unique.has(identity)) {
        reasons.add("invalid-citation");
        evidenceCorrect = false;
      }
      unique.add(identity);
    }
  }
  for (const fact of facts) {
    const claim = claims.get(fact.key);
    if (!claim) {
      reasons.add("missing-facts");
      evidenceCorrect = false;
      continue;
    }
    if (claim.value !== fact.value) reasons.add("wrong-facts");
    if (
      !fact.evidence.every((anchor) =>
        covers(
          claim.citations.filter((citation) => validCitation(citation, files)),
          anchor,
        ),
      )
    ) {
      reasons.add("missing-evidence");
      evidenceCorrect = false;
    }
  }
  const answerCorrect =
    !reasons.has("wrong-facts") && !reasons.has("missing-facts") && !reasons.has("extra-facts");
  return {
    score: answerCorrect && evidenceCorrect ? 1 : 0,
    answerCorrect,
    evidenceCorrect,
    reasons: [...reasons],
  };
}

/** Fingerprints executed oracle rules without materializing or publishing facts. */
export function benchmarkGraderRevision(): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        semantics: "causal-exact-line-union-v2",
        MAX_ANSWER_BYTES,
        MAX_SOURCE_BYTES,
        MAX_CITATION_LINES,
        answerSchema: benchmarkAnswerSchema(["fingerprint"]),
      }),
    )
    .update(
      [
        normalizeFixturePath,
        validateBenchmarkSources,
        benchmarkSnapshotHash,
        validCitation,
        covers,
        gradeKnown,
        createOracleGrader,
      ]
        .map((implementation) => implementation.toString())
        .join("\n"),
    )
    .digest("hex");
}

/** Oracle registration and model-visible task transport are separate interfaces. */
export function createOracleGrader() {
  const oracles = new WeakMap<
    BenchmarkTask,
    {
      signature: string;
      facts: readonly ExpectedFact[];
      files: ReadonlyMap<string, string>;
    }
  >();
  return {
    register(task: BenchmarkTask, facts: readonly ExpectedFact[]): void {
      if (
        oracles.has(task) ||
        facts.length === 0 ||
        facts.length > 8 ||
        new Set(facts.map((fact) => fact.key)).size !== facts.length
      )
        throw new Error("BENCHMARK_ORACLE_INVALID");
      const sources = validateBenchmarkSources(task.files);
      if (benchmarkSnapshotHash(sources) !== task.snapshotHash)
        throw new Error("BENCHMARK_SNAPSHOT_INVALID");
      const files = new Map(sources.map((file) => [file.path, file.content]));
      for (const fact of facts) {
        Key.parse(fact.key);
        Scalar.parse(fact.value);
        if (
          fact.evidence.length < 1 ||
          fact.evidence.length > 8 ||
          !fact.evidence.every(
            (citation) => Citation.safeParse(citation).success && validCitation(citation, files),
          )
        )
          throw new Error("BENCHMARK_ORACLE_INVALID");
      }
      const privateFacts = structuredClone(facts);
      oracles.set(task, { signature: JSON.stringify(task), facts: privateFacts, files });
    },
    grade(task: BenchmarkTask, text: string): BenchmarkGrade {
      const oracle = oracles.get(task);
      if (!oracle || JSON.stringify(task) !== oracle.signature)
        return {
          score: 0,
          answerCorrect: false,
          evidenceCorrect: false,
          reasons: ["unknown-task"],
        };
      if (Buffer.byteLength(text, "utf8") > MAX_ANSWER_BYTES)
        return {
          score: 0,
          answerCorrect: false,
          evidenceCorrect: false,
          reasons: ["invalid-answer"],
        };
      let answer: z.infer<typeof Answer>;
      try {
        answer = Answer.parse(JSON.parse(text) as unknown);
      } catch {
        return {
          score: 0,
          answerCorrect: false,
          evidenceCorrect: false,
          reasons: ["invalid-answer"],
        };
      }
      return gradeKnown(answer, oracle.facts, oracle.files);
    },
  };
}
