import { createHash } from "node:crypto";
import type {
  BenchmarkCitation,
  BenchmarkSource,
  BenchmarkTask,
  FactValue,
  RepositoryBenchmark,
} from "./types.js";
import {
  benchmarkAnswerSchema,
  benchmarkGraderRevision,
  benchmarkSnapshotHash,
  createOracleGrader,
  validateBenchmarkSources,
  type ExpectedFact,
} from "./grading.js";

interface CaseDefinition {
  suffix: string;
  question: string;
  facts: readonly ExpectedFact[];
}
interface RepositoryDefinition {
  files: readonly BenchmarkSource[];
  cases: readonly CaseDefinition[];
}
const FAMILIES = [
  "authorization-revocation",
  "configuration-dataflow",
  "queue-settlement",
] as const;
type Family = (typeof FAMILIES)[number];

function freeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}
function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
function file(path: string, content: string): BenchmarkSource {
  return { path, content: content.trim() + "\n" };
}
function repositoryFiles(
  tag: string,
  sources: readonly BenchmarkSource[],
): readonly BenchmarkSource[] {
  return validateBenchmarkSources([
    file(
      "package.json",
      JSON.stringify({ name: `repository-${tag}`, private: true, type: "module" }, null, 2),
    ),
    file(
      "README.md",
      `# Repository ${tag}\n\nSource-only TypeScript example. Follow the imports from src/scenarios.ts.\nThe legacy module is retained historical code and is not imported by the scenarios.`,
    ),
    ...sources,
  ]);
}
function anchor(
  files: readonly BenchmarkSource[],
  path: string,
  needle: string,
  length = 1,
  offset = 0,
): BenchmarkCitation {
  const source = files.find((entry) => entry.path === path)?.content;
  if (!source) throw new Error("BENCHMARK_FIXTURE_ANCHOR_MISSING");
  const lines = source.split("\n");
  const matches = lines.flatMap((line, index) => (line.includes(needle) ? [index] : []));
  if (matches.length !== 1 || matches[0]! + offset + length > lines.length)
    throw new Error("BENCHMARK_FIXTURE_ANCHOR_AMBIGUOUS");
  const start = matches[0]! + offset;
  return {
    path,
    startLine: start + 1,
    endLine: start + length,
    quote: lines.slice(start, start + length).join("\n"),
  };
}
function fact(key: string, value: FactValue, evidence: readonly BenchmarkCitation[]): ExpectedFact {
  return { key, value, evidence };
}

function authorization(tag: string, numbers: readonly number[]): RepositoryDefinition {
  const revision = 11 + (numbers[0]! % 40);
  const step = 1 + (numbers[1]! % 4);
  const scope = `project_${tag}`;
  const denied = `REVOKED_${tag.toUpperCase()}`;
  const scopeDenied = `WRONG_SCOPE_${tag.toUpperCase()}`;
  const published = `PUBLISHED_${tag.toUpperCase()}`;
  const raw = `  release ${numbers[2]! % 97} / ${tag}  `;
  const names = ["revoked", "advanced", "wrong_scope", "current"].map((name) => `${name}_${tag}`);
  const cases = names
    .map(
      (name, index) => `export async function ${name}() {
  const grant: Grant = { active: true, revision: ${revision}, scope: "${index === 2 ? `other_${tag}` : scope}" };
  return observe(grant, async () => { ${index === 0 ? "grant.active = false; " : ""}${index === 1 ? `grant.revision += ${step}; ` : ""}return ${JSON.stringify(raw)}; });
}`,
    )
    .join("\n\n");
  const files = repositoryFiles(tag, [
    file(
      "src/authority.ts",
      `export interface Grant { active: boolean; revision: number; scope: string; }
export function assertCurrent(grant: Grant, revision: number): void {
  if (!grant.active || grant.revision !== revision) throw new Error("${denied}");
  if (grant.scope !== "${scope}") throw new Error("${scopeDenied}");
}`,
    ),
    file(
      "src/normalize.ts",
      `export function normalize(raw: string): string {
  return "${tag}:" + raw.trim().toUpperCase();
}`,
    ),
    file(
      "src/publish.ts",
      `import { assertCurrent, type Grant } from "./authority.js";
import { normalize } from "./normalize.js";
export async function publish(grant: Grant, load: () => Promise<string>, append: (text: string) => void): Promise<string> {
  assertCurrent(grant, grant.revision);
  const revision = grant.revision;
  const payload = await load();
  assertCurrent(grant, revision);
  append(normalize(payload));
  return "${published}";
}`,
    ),
    file(
      "src/scenarios.ts",
      `import { type Grant } from "./authority.js";
import { publish } from "./publish.js";
async function observe(grant: Grant, source: () => Promise<string>) {
  let loaderCalls = 0;
  const writes: string[] = [];
  const load = async () => { loaderCalls++; return source(); };
  try { const result = await publish(grant, load, (text) => writes.push(text)); return { result, writes, loaderCalls }; }
  catch (error) { return { result: (error as Error).message, writes, loaderCalls }; }
}
${cases}`,
    ),
    file(
      "src/legacy.ts",
      `import { type Grant } from "./authority.js";
// Retired cached-authority path, intentionally not imported by publish.ts.
export async function publish(grant: Grant, load: () => Promise<string>, append: (text: string) => void) {
  if (!grant.active) throw new Error("${denied}");
  const payload = await load();
  append(payload);
  return "${published}";
}`,
    ),
  ]);
  const revocation = anchor(files, "src/authority.ts", "if (!grant.active");
  const scopeProof = anchor(files, "src/authority.ts", "if (grant.scope");
  const postAwait = anchor(files, "src/publish.ts", "const payload = await load();", 2);
  const preAwait = anchor(files, "src/publish.ts", "assertCurrent(grant, grant.revision);");
  const counts = anchor(files, "src/scenarios.ts", "const load = async");
  return {
    files,
    cases: names.map((name, index) => {
      const scenario = anchor(
        files,
        "src/scenarios.ts",
        `export async function ${name}()`,
        index === 2 ? 1 : 2,
        1,
      );
      let checkpoint = postAwait;
      if (index === 2) checkpoint = preAwait;
      else if (index === 1) checkpoint = anchor(files, "src/publish.ts", "const revision =", 3);
      const proof = [index === 2 ? scopeProof : revocation, checkpoint, scenario];
      const result = index === 2 ? scopeDenied : denied;
      let facts: ExpectedFact[];
      if (index === 3)
        facts = [
          fact("result_code", published, [
            anchor(files, "src/publish.ts", `return "${published}";`),
            scenario,
          ]),
          fact("writes", 1, [
            scenario,
            anchor(files, "src/publish.ts", "append(normalize(payload));"),
          ]),
          fact("stored_payload", `${tag}:${raw.trim().toUpperCase()}`, [
            scenario,
            anchor(files, "src/publish.ts", "append(normalize(payload));"),
            anchor(files, "src/normalize.ts", "raw.trim().toUpperCase()"),
          ]),
        ];
      else
        facts = [
          fact("result_code", result, proof),
          fact("writes", 0, proof),
          fact(
            "loader_calls",
            index === 2 ? 0 : 1,
            index === 2
              ? [...proof, anchor(files, "src/scenarios.ts", "let loaderCalls =")]
              : [
                  scenario,
                  anchor(files, "src/authority.ts", "if (!grant.active", 2),
                  preAwait,
                  anchor(files, "src/publish.ts", "const payload = await load();"),
                  counts,
                ],
          ),
        ];
      return {
        suffix: [
          "revoke-during-load",
          "revision-during-load",
          "scope-before-load",
          "current-publish",
        ][index]!,
        question: `In repository ${tag}, trace ${name}() through its imported implementation. Return ${facts.map((entry) => entry.key).join(", ")}. Use strings for result_code/stored_payload and numbers for counts. For every claim cite the concrete scenario and controlling original source lines; explain this execution through the claims, not the retired legacy helper.`,
        facts,
      };
    }),
  };
}

function configuration(tag: string, numbers: readonly number[]): RepositoryDefinition {
  const fallback = 2 + (numbers[0]! % 5);
  const cap = 9 + (numbers[1]! % 6);
  const preferred = 3 + (numbers[2]! % 8);
  const legacy = 15 + (numbers[3]! % 5);
  const extra = 1 + (numbers[4]! % 4);
  const defaultEnabled = numbers[5]! % 2 === 0;
  const chosenEnabled = !defaultEnabled;
  const names = ["both", "empty_preferred", "invalid_preferred", "legacy_only"].map(
    (name) => `${name}_${tag}`,
  );
  const calls = [
    `return resolve({ retries: ${preferred}, enabled: ${chosenEnabled} }, { retries: ${legacy}, enabled: ${defaultEnabled} }, { extra: ${extra}, previewOnly: false });`,
    `return resolve({}, { retries: ${legacy}, enabled: ${chosenEnabled} }, { extra: 0, previewOnly: false });`,
    `return resolve({ retries: ${-preferred}, enabled: "yes" }, { retries: ${legacy}, enabled: ${chosenEnabled} }, { extra: 0, previewOnly: false });`,
    `return resolve(undefined, { retries: ${legacy}, enabled: true }, { extra: ${extra}, previewOnly: true });`,
  ];
  const files = repositoryFiles(tag, [
    file(
      "src/defaults.ts",
      `export const DEFAULT_RETRIES = ${fallback};
export const MAX_RETRIES = ${cap};
export const DEFAULT_ENABLED = ${defaultEnabled};`,
    ),
    file(
      "src/resolve.ts",
      `import { DEFAULT_RETRIES, MAX_RETRIES, DEFAULT_ENABLED } from "./defaults.js";
type Document = { retries?: unknown; enabled?: unknown };
type Environment = { extra: number; previewOnly: boolean };
export function resolve(preferred: Document | undefined, legacy: Document | undefined, env: Environment) {
  const selected = preferred ?? legacy ?? {};
  const retries = typeof selected.retries === "number" && Number.isInteger(selected.retries) && selected.retries > 0 ? selected.retries : DEFAULT_RETRIES;
  const effective = Math.min(MAX_RETRIES, retries + env.extra);
  const configured = typeof selected.enabled === "boolean" ? selected.enabled : DEFAULT_ENABLED;
  const enabled = env.previewOnly ? false : configured;
  const source = preferred !== undefined ? "amble.json" : legacy !== undefined ? "paseo.json" : "defaults";
  return { source, retries: effective, enabled };
}`,
    ),
    file(
      "src/scenarios.ts",
      `import { resolve } from "./resolve.js";
${names
  .map(
    (name, index) => `export function ${name}() {
  ${calls[index]}
}`,
  )
  .join("\n\n")}`,
    ),
    file(
      "src/legacy.ts",
      `// Historical implementation, not imported by scenarios.ts.
export function resolve(preferred: { retries?: number } | undefined, legacy: { retries?: number } | undefined) {
  const combined = { ...preferred, ...legacy };
  return { source: "paseo.json", retries: combined.retries ?? ${legacy}, enabled: true };
}`,
    ),
  ]);
  return {
    files,
    cases: names.map((name, index) => {
      const scenario = anchor(files, "src/scenarios.ts", `export function ${name}()`, 1, 1);
      const selectedSource = index === 3 ? "paseo.json" : "amble.json";
      const retries = [
        Math.min(cap, preferred + extra),
        fallback,
        fallback,
        Math.min(cap, legacy + extra),
      ][index]!;
      const enabled = [chosenEnabled, defaultEnabled, defaultEnabled, false][index]!;
      return {
        suffix: [
          "preferred-precedence",
          "empty-preferred",
          "invalid-preferred",
          "legacy-with-preview",
        ][index]!,
        question: `In repository ${tag}, follow ${name}() and the resolve/default imports. Return selected_source (string), effective_retries (number), enabled (boolean). Cite the scenario and the original precedence, validation/cap and flag dataflow lines for the respective claims.`,
        facts: [
          fact("selected_source", selectedSource, [
            scenario,
            anchor(files, "src/resolve.ts", "const source ="),
          ]),
          fact("effective_retries", retries, [
            scenario,
            anchor(
              files,
              "src/defaults.ts",
              index === 1 || index === 2
                ? "export const DEFAULT_RETRIES"
                : "export const MAX_RETRIES",
              index === 1 || index === 2 ? 2 : 1,
            ),
            anchor(files, "src/resolve.ts", "const selected =", 3),
          ]),
          fact("enabled", enabled, [
            scenario,
            ...(index === 1 || index === 2
              ? [anchor(files, "src/defaults.ts", "export const DEFAULT_ENABLED")]
              : []),
            ...(index === 3
              ? [anchor(files, "src/resolve.ts", "const enabled =")]
              : [
                  anchor(files, "src/resolve.ts", "const selected ="),
                  anchor(files, "src/resolve.ts", "const configured =", 2),
                ]),
          ]),
        ],
      };
    }),
  };
}

function queue(tag: string, numbers: readonly number[]): RepositoryDefinition {
  const revision = 30 + (numbers[0]! % 70);
  const advance = 1 + (numbers[1]! % 5);
  const owner = `owner_${tag}`;
  const other = `other_${tag}`;
  const primary = `task_${tag}`;
  const foreign = `foreign_${tag}`;
  const ready = `ready_${tag}`;
  const names = [
    "stale_completion",
    "owner_selection",
    "blocked_selection",
    "current_completion",
  ].map((name) => `${name}_${tag}`);
  const files = repositoryFiles(tag, [
    file(
      "src/queue.ts",
      `export interface Row { id: string; owner: string; priority: number; state: "ready" | "blocked" | "running" | "done"; revision: number; }
export interface Lease { id: string; revision: number; }
export function take(rows: Row[], owner: string): Lease | null {
  const candidates = rows.filter((row) => row.owner === owner && row.state === "ready");
  candidates.sort((left, right) => right.priority - left.priority || left.id.localeCompare(right.id));
  const row = candidates[0];
  if (!row) return null;
  row.state = "running";
  row.revision++;
  return { id: row.id, revision: row.revision };
}
export function settle(rows: Row[], lease: Lease): string {
  const row = rows.find((candidate) => candidate.id === lease.id);
  if (!row || row.state !== "running" || row.revision !== lease.revision) return "stale";
  row.state = "done";
  return "settled";
}`,
    ),
    file(
      "src/scenarios.ts",
      `import { take, settle, type Row } from "./queue.js";
export function ${names[0]}() {
  const rows: Row[] = [{ id: "${primary}", owner: "${owner}", priority: 1, state: "running", revision: ${revision} }];
  const old = { id: "${primary}", revision: ${revision} };
  rows[0]!.revision += ${advance};
  return { result: settle(rows, old), row: rows[0] };
}

export function ${names[1]}() {
  const rows: Row[] = [{ id: "${primary}", owner: "${owner}", priority: ${1 + (numbers[2]! % 8)}, state: "ready", revision: ${revision} }, { id: "${foreign}", owner: "${other}", priority: 99, state: "ready", revision: ${revision} }];
  return { lease: take(rows, "${owner}"), other: rows[1] };
}

export function ${names[2]}() {
  const rows: Row[] = [{ id: "${primary}", owner: "${owner}", priority: 99, state: "blocked", revision: ${revision} }, { id: "${ready}", owner: "${owner}", priority: ${1 + (numbers[3]! % 8)}, state: "ready", revision: ${revision} }];
  return { lease: take(rows, "${owner}"), blocked: rows[0], count: rows.length };
}

export function ${names[3]}() {
  const rows: Row[] = [{ id: "${primary}", owner: "${owner}", priority: 1, state: "running", revision: ${revision} }];
  return { result: settle(rows, { id: "${primary}", revision: ${revision} }), row: rows[0] };
}`,
    ),
    file(
      "src/legacy.ts",
      `import { type Row, type Lease } from "./queue.js";
// Old completion path ignored the lease revision. It is not imported by scenarios.ts.
export function settle(rows: Row[], lease: Lease) {
  const row = rows.find((candidate) => candidate.id === lease.id);
  if (row) row.state = "done";
  return "settled";
}`,
    ),
  ]);
  const staleGuard = anchor(files, "src/queue.ts", "if (!row || row.state");
  const eligibility = anchor(files, "src/queue.ts", "const candidates =");
  const selectedRow = anchor(files, "src/queue.ts", "const row = candidates[0]");
  const settlementRow = anchor(files, "src/queue.ts", "const row = rows.find");
  const leaseId = anchor(files, "src/queue.ts", "return { id: row.id");
  return {
    files,
    cases: names.map((name, index) => {
      const scenario = anchor(
        files,
        "src/scenarios.ts",
        `export function ${name}()`,
        index === 0 ? 4 : 2,
        1,
      );
      let facts: ExpectedFact[];
      if (index === 0)
        facts = [
          fact("result_code", "stale", [scenario, settlementRow, staleGuard]),
          fact("row_state", "running", [scenario, settlementRow, staleGuard]),
          fact("row_revision", revision + advance, [scenario, settlementRow, staleGuard]),
        ];
      else if (index === 1)
        facts = [
          fact("chosen_id", primary, [scenario, eligibility, selectedRow, leaseId]),
          fact("chosen_revision", revision + 1, [
            scenario,
            eligibility,
            selectedRow,
            anchor(files, "src/queue.ts", "row.revision++;", 2),
          ]),
          fact("other_state", "ready", [
            scenario,
            eligibility,
            selectedRow,
            anchor(files, "src/queue.ts", 'row.state = "running";'),
          ]),
        ];
      else if (index === 2)
        facts = [
          fact("chosen_id", ready, [scenario, eligibility, selectedRow, leaseId]),
          fact("blocked_state", "blocked", [
            scenario,
            eligibility,
            selectedRow,
            anchor(files, "src/queue.ts", 'row.state = "running";'),
          ]),
          fact("row_count", 2, [scenario, eligibility]),
        ];
      else
        facts = [
          fact("result_code", "settled", [
            scenario,
            settlementRow,
            staleGuard,
            anchor(files, "src/queue.ts", 'return "settled";'),
          ]),
          fact("row_state", "done", [
            scenario,
            settlementRow,
            staleGuard,
            anchor(files, "src/queue.ts", 'row.state = "done";'),
          ]),
          fact("row_revision", revision, [
            scenario,
            anchor(files, "src/queue.ts", "const row = rows.find", 3),
          ]),
        ];
      return {
        suffix: ["stale-completion", "owner-isolation", "blocked-priority", "current-completion"][
          index
        ]!,
        question: `In repository ${tag}, trace ${name}() using the imported queue implementation. Return ${facts.map((entry) => entry.key).join(", ")}. IDs/states/result codes are strings and revisions/counts are numbers. For each claim cite the concrete scenario and the original eligibility or settlement checks and effects that determine it.`,
        facts,
      };
    }),
  };
}

/** Exact source/question duplicates across development and held-out are forbidden. */
export function assertBenchmarkSplitIsolation(
  development: readonly BenchmarkTask[],
  evaluation: readonly BenchmarkTask[],
): void {
  const identities = new Set<string>();
  const sources = new Set(development.map((task) => task.snapshotHash));
  const questions = new Set(
    development.map((task) => digest(task.question.trim().replace(/\s+/g, " ").toLowerCase())),
  );
  for (const task of [...development, ...evaluation]) {
    if (identities.has(task.id)) throw new Error("BENCHMARK_DUPLICATE_TASK");
    identities.add(task.id);
  }
  for (const task of evaluation)
    if (
      sources.has(task.snapshotHash) ||
      questions.has(digest(task.question.trim().replace(/\s+/g, " ").toLowerCase()))
    )
      throw new Error("BENCHMARK_SPLIT_OVERLAP");
}

/** Deterministic source-only suite. Held-out objects and oracles are built lazily. */
export function createRepositoryBenchmark(seed = 20261016): RepositoryBenchmark {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffff_ffff)
    throw new Error("BENCHMARK_SEED_INVALID");
  const grader = createOracleGrader();
  const build = (
    split: "development" | "held-out",
    family: Family,
    variant: number,
  ): readonly BenchmarkTask[] => {
    const material = digest(`${seed}:${split}:${family}:${variant}`);
    const tag = material.slice(0, 8);
    const numbers = Array.from({ length: 8 }, (_, index) =>
      Number.parseInt(material.slice(index * 2, index * 2 + 2), 16),
    );
    const builder = {
      "authorization-revocation": authorization,
      "configuration-dataflow": configuration,
      "queue-settlement": queue,
    }[family];
    const definition = builder(tag, numbers);
    const snapshotHash = benchmarkSnapshotHash(definition.files);
    const repositoryId = `${split}/${family}/${variant}-${tag}`;
    return definition.cases.slice(0, split === "development" ? 3 : 4).map((entry) => {
      const task = freeze({
        id: `${repositoryId}/${entry.suffix}`,
        repositoryId,
        family,
        question: entry.question,
        answerSchema: benchmarkAnswerSchema(entry.facts.map((item) => item.key)),
        files: definition.files,
        snapshotHash,
      });
      grader.register(task, entry.facts);
      return task;
    });
  };
  const development = Object.freeze(
    FAMILIES.slice(0, 2).flatMap((family) =>
      [0, 1].flatMap((variant) => build("development", family, variant)),
    ),
  );
  let heldOut: readonly BenchmarkTask[] | undefined;
  return Object.freeze({
    id: "amble-repository-qa-v1",
    revision: digest(
      JSON.stringify({
        seed,
        grading: benchmarkGraderRevision(),
        definitions: [authorization, configuration, queue, anchor, fact, repositoryFiles, file].map(
          (implementation) => implementation.toString(),
        ),
      }),
    ),
    development,
    loadEvaluation: () => {
      if (!heldOut) {
        const tasks = FAMILIES.flatMap((family) =>
          [0, 1, 2, 3, 4].flatMap((variant) => build("held-out", family, variant)),
        );
        assertBenchmarkSplitIsolation(development, tasks);
        heldOut = Object.freeze(tasks);
      }
      return heldOut;
    },
    grade: grader.grade,
  });
}
