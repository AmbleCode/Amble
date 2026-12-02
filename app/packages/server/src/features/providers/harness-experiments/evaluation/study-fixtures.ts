import { createHash } from "node:crypto";
import {
  benchmarkAnswerSchema,
  benchmarkSnapshotHash,
  validateBenchmarkSources,
} from "./grading.js";
import { createStudyGrader, studyGraderRevision, type StudyExpectedFact } from "./study-grading.js";
import { authenticIdentitySource, authenticIdentityOrigin } from "./study-identity-source.js";
import type {
  BenchmarkCitation,
  BenchmarkSource,
  BenchmarkTask,
  FactValue,
  RepositoryBenchmark,
} from "./types.js";

type Phase = "feedback" | "selection" | "confirmation";
interface Scenario {
  readonly id: string;
  readonly question: string;
  readonly facts: readonly StudyExpectedFact[];
}
interface Definition {
  readonly files: readonly BenchmarkSource[];
  readonly scenarios: readonly Scenario[];
}
interface Template {
  readonly id: string;
  readonly phase: Phase;
  readonly family: string;
  readonly cases: readonly [string, string];
  readonly build: (offset: number) => Definition;
  readonly provenance: "synthetic" | "source-authentic-module-with-synthetic-driver";
}
export interface StudyTaskIdentity {
  readonly taskId: string;
  readonly repositoryId: string;
  readonly phase: Phase;
  readonly ancestryId: string;
  readonly structureId: string;
  readonly questionType: string;
  readonly family: string;
  readonly blockId: string;
  readonly provenance: Template["provenance"];
  /** Commitment to frozen generator, seed and task ID; not a source snapshot hash. */
  readonly definitionHash: string;
  /** Null until the lazy confirmation supplier is opened. */
  readonly snapshotHash: string | null;
}
export interface StudyFixtureManifest {
  readonly id: string;
  readonly revision: string;
  readonly qualification: "feasibility-only";
  readonly development: {
    readonly feedbackIds: readonly string[];
    readonly selectionIds: readonly string[];
  };
  readonly sealedTaskCount: number;
  readonly tasks: readonly StudyTaskIdentity[];
  readonly authenticSource: typeof authenticIdentityOrigin;
  readonly independentExternalRepositories: 0;
  readonly authenticRepositoryAncestors: 1;
  readonly syntheticTemplateLineages: 7;
  readonly confirmationPurpose: "feasibility-only-not-powered-confirmation";
}
const manifests = new WeakMap<RepositoryBenchmark, () => StudyFixtureManifest>();

function hash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}
function freeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}
function source(path: string, content: string): BenchmarkSource {
  return { path, content: `${content.trim()}\n` };
}
function anchor(files: readonly BenchmarkSource[], path: string, needle: string, length = 1) {
  const lines = files.find((file) => file.path === path)?.content.split("\n");
  const matches = lines?.flatMap((line, index) => (line.includes(needle) ? [index] : []));
  if (!lines || matches?.length !== 1 || matches[0]! + length > lines.length)
    throw new Error("STUDY_ANCHOR_INVALID");
  const start = matches[0]!;
  return {
    path,
    startLine: start + 1,
    endLine: start + length,
    quote: lines.slice(start, start + length).join("\n"),
  };
}
function fact(
  key: string,
  value: FactValue,
  evidence: readonly BenchmarkCitation[],
): StudyExpectedFact {
  return { key, value, proofs: [evidence] };
}
function cases(
  files: readonly BenchmarkSource[],
  entries: readonly [string, string, readonly StudyExpectedFact[]][],
): Definition {
  return {
    files: validateBenchmarkSources(files),
    scenarios: entries.map(([id, question, facts]) => ({ id, question, facts })),
  };
}

function transaction(offset: number): Definition {
  const version = 7 + offset;
  const files = [
    source(
      "src/values.ts",
      "export const normalized = (value: string) => value.trim().toUpperCase();",
    ),
    source(
      "src/transaction.ts",
      `import { normalized } from "./values.js";
export function commit(state, rows) {
  const before = [...state.values];
  try {
    for (const row of rows) {
      if (row.version !== state.version) throw new Error("stale");
      state.values.push(normalized(row.value));
    }
    state.version++; return "committed";
  } catch { state.values = before; return "rolled-back"; }
}`,
    ),
    source(
      "src/cases.ts",
      `import { commit } from "./transaction.js";
export function partial() {
  const state = { version: ${version}, values: ["SEED"] };
  const result = commit(state, [{ version: ${version}, value: " a " }, { version: ${version - 1}, value: " b " }]);
  return { result, version: state.version, values: state.values.join(",") };
}
export function complete() {
  const state = { version: ${version}, values: ["SEED"] };
  const result = commit(state, [{ version: ${version}, value: " a " }, { version: ${version}, value: " b " }]);
  return { result, version: state.version, values: state.values.join(",") };
}`,
    ),
  ];
  const guard = anchor(files, "src/transaction.ts", "if (row.version");
  const mutation = anchor(files, "src/transaction.ts", "state.values.push");
  const success = anchor(files, "src/transaction.ts", "state.version++");
  const rollback = anchor(files, "src/transaction.ts", "} catch");
  const initial = anchor(files, "src/transaction.ts", "const before");
  const normalizer = anchor(files, "src/values.ts", "export const normalized");
  return cases(
    files,
    ["partial", "complete"].map((name, index) => {
      const scenario = anchor(files, "src/cases.ts", `export function ${name}()`, 5);
      const terminal = index ? success : rollback;
      return [
        index ? "commit-all" : "rollback-partial",
        `Trace ${name}() from src/cases.ts. Return result (string), version (number), and values (the comma-joined stored values). Cite the scenario and the executed checks/effects for each claim.`,
        [
          fact("result", index ? "committed" : "rolled-back", [scenario, guard, terminal]),
          fact("version", version + index, [scenario, guard, terminal]),
          fact(
            "values",
            index ? "SEED,A,B" : "SEED",
            index
              ? [
                  scenario,
                  guard,
                  mutation,
                  normalizer,
                  anchor(files, "src/transaction.ts", "import {"),
                ]
              : [scenario, guard, initial, rollback],
          ),
        ],
      ];
    }),
  );
}

function pipeline(): Definition {
  const files = [
    source(
      "src/handlers.ts",
      `export const handlers = {
  cache: request => request.fresh ? { kind: "hit", target: "cache" } : { kind: "skip" },
  region: request => request.region === "blocked" ? { kind: "error" } : { kind: "skip" },
  origin: () => ({ kind: "hit", target: "origin" }),
};`,
    ),
    source(
      "src/pipeline.ts",
      `import { handlers } from "./handlers.js";
export function route(request) {
  let calls = 0;
  for (const name of request.chain) {
    calls++; const step = handlers[name](request);
    if (step.kind === "skip") continue;
    if (step.kind === "error") return { status: "failed", target: "none", calls };
    return { status: "ok", target: step.target, calls };
  }
  return { status: "empty", target: "none", calls };
}`,
    ),
    source(
      "src/cases.ts",
      `import { route } from "./pipeline.js";
export const bypass = () => route({ fresh: false, region: "west", chain: ["cache", "region", "origin"] });
export const blocked = () => route({ fresh: false, region: "blocked", chain: ["cache", "region", "origin"] });`,
    ),
  ];
  return cases(
    files,
    ["bypass", "blocked"].map((name, index) => {
      const scenario = anchor(files, "src/cases.ts", `export const ${name}`);
      const handlers = anchor(files, "src/handlers.ts", "cache:", index ? 2 : 3);
      const control = anchor(files, "src/pipeline.ts", "calls++;", index ? 3 : 4);
      const proof = [scenario, handlers, control, anchor(files, "src/pipeline.ts", "import {")];
      return [
        index ? "fatal-short-circuit" : "skip-to-origin",
        `Trace ${name}() in src/cases.ts. Return status and target (strings) and calls (number). Explain each with original scenario, handler decisions and pipeline control-flow citations.`,
        [
          fact("status", index ? "failed" : "ok", proof),
          fact("target", index ? "none" : "origin", proof),
          fact("calls", index ? 2 : 3, [
            ...proof,
            anchor(files, "src/pipeline.ts", "let calls", 2),
          ]),
        ],
      ];
    }),
  );
}

function invalidation(): Definition {
  const files = [
    source(
      "src/graph.ts",
      `export const graph = { tokens: [], theme: ["tokens"], screen: ["theme"], docs: [] };`,
    ),
    source(
      "src/invalidate.ts",
      `import { graph } from "./graph.js";
export function affected(changed) {
  const found = new Set(changed.filter(name => name in graph));
  let grew = true;
  while (grew) {
    grew = false;
    for (const [name, dependencies] of Object.entries(graph))
      if (!found.has(name) && dependencies.some(dep => found.has(dep))) { found.add(name); grew = true; }
  }
  return [...found].sort();
}`,
    ),
    source(
      "src/cases.ts",
      `import { affected } from "./invalidate.js";
export const transitive = () => affected(["tokens"]);
export const isolated = () => affected(["docs", "absent"]);`,
    ),
  ];
  return cases(
    files,
    ["transitive", "isolated"].map((name, index) => {
      const proof = [
        anchor(files, "src/cases.ts", `export const ${name}`),
        anchor(files, "src/graph.ts", "export const graph"),
        anchor(files, "src/invalidate.ts", "const found", 8),
        anchor(files, "src/invalidate.ts", "import {"),
      ];
      return [
        index ? "isolated-and-unknown" : "transitive-closure",
        `Trace ${name}() in src/cases.ts. Return invalidated (sorted names joined by commas) and count (number of names). Cite the initial changes, actual dependency edges and closure/filter rules for each claim.`,
        [
          fact("invalidated", index ? "docs" : "screen,theme,tokens", proof),
          fact("count", index ? 1 : 3, proof),
        ],
      ];
    }),
  );
}

function escrow(offset: number): Definition {
  const total = 20 + offset;
  const files = [
    source(
      "src/escrow.ts",
      `export function reserve(wallet, amount) {
  if (amount <= 0 || wallet.free < amount) return null;
  wallet.free -= amount; wallet.held += amount;
  return { amount, closed: false };
}
export function settle(wallet, ticket, accepted) {
  if (ticket.closed) return false;
  ticket.closed = true; wallet.held -= ticket.amount;
  wallet.free += accepted ? 0 : ticket.amount;
  return true;
}`,
    ),
    source(
      "src/cases.ts",
      `import { reserve, settle } from "./escrow.js";
export function release() {
  const wallet = { free: ${total}, held: 0 }; const ticket = reserve(wallet, ${total - 3});
  settle(wallet, ticket, false); const second = settle(wallet, ticket, true);
  return { free: wallet.free, held: wallet.held, second };
}
export function consume() {
  const wallet = { free: ${total}, held: 0 }; const ticket = reserve(wallet, ${total - 3});
  settle(wallet, ticket, true); const second = reserve(wallet, 4) !== null;
  return { free: wallet.free, held: wallet.held, second };
}`,
    ),
  ];
  return cases(
    files,
    ["release", "consume"].map((name, index) => {
      const scenario = anchor(files, "src/cases.ts", `export function ${name}()`, 5);
      const reserve = anchor(files, "src/escrow.ts", "if (amount", 3);
      const close = anchor(files, "src/escrow.ts", "if (ticket.closed)", 2);
      const refund = anchor(files, "src/escrow.ts", "wallet.free +=");
      return [
        index ? "consume-then-deny" : "release-idempotence",
        `Trace ${name}() in src/cases.ts. Return free and held (numbers) and second (boolean). Cite scenario inputs plus reservation and executed settlement guards/effects for each claim.`,
        [
          fact("free", index ? 3 : total, [scenario, reserve, close, refund]),
          fact("held", 0, [scenario, reserve, close]),
          fact(
            "second",
            false,
            index
              ? [scenario, reserve, close, refund]
              : [scenario, anchor(files, "src/escrow.ts", "return { amount"), close],
          ),
        ],
      ];
    }),
  );
}

function identity(): Definition {
  const files = [
    { path: "src/identity.ts", content: authenticIdentitySource },
    source(
      "src/cases.ts",
      `import { resolveAgentHistoryCacheIdentity as resolve } from "./identity.js";
const base = { provider: "codex", cwd: "/workspace", persistence: { provider: "codex", sessionId: "session" } };
export function reordered() {
  const left = resolve({ ...base, persistence: { ...base.persistence, metadata: { z: 1, a: 2 } } }, "project");
  const right = resolve({ ...base, persistence: { ...base.persistence, metadata: { a: 2, z: 1 } } }, "project");
  return { equal: left.nativeHandle === right.nativeHandle, homeEqual: left.providerHome === right.providerHome };
}
export function invalid() {
  const result = resolve({ ...base, persistence: { ...base.persistence, sessionId: "" } }, "project");
  return { missing: result === null };
}`,
    ),
  ];
  const canonical = anchor(files, "src/identity.ts", 'if (typeof value === "object"', 10);
  const number = anchor(files, "src/identity.ts", 'if (typeof value === "number"');
  const digest = anchor(files, "src/identity.ts", "const digest =");
  const native = anchor(files, "src/identity.ts", "nativeHandle: digest", 6);
  const home = anchor(files, "src/identity.ts", "providerHome:");
  const reordered = anchor(files, "src/cases.ts", "export function reordered()", 5);
  const invalid = anchor(files, "src/cases.ts", "export function invalid()", 4);
  return cases(files, [
    [
      "canonical-key-order",
      "The identity.ts module is an exact line-normalized Amble source snapshot; cases.ts is a synthetic driver. Trace reordered(). Return equal and home_equal (booleans comparing the returned nativeHandle and providerHome respectively). Cite the input objects, canonicalization and the relevant hashing/dataflow. This asks about this module, not independent repositories.",
      [
        fact("equal", true, [
          anchor(files, "src/cases.ts", "const base"),
          reordered,
          number,
          canonical,
          digest,
          native,
        ]),
        fact("home_equal", true, [
          anchor(files, "src/cases.ts", "const base"),
          reordered,
          number,
          canonical,
          digest,
          home,
        ]),
      ],
    ],
    [
      "missing-session",
      "The identity.ts module is an exact line-normalized Amble source snapshot; cases.ts is a synthetic driver. Trace invalid(). Return missing (boolean: is the returned identity null?). Cite the concrete input and the executed validation guard and return that determine the result.",
      [fact("missing", true, [invalid, anchor(files, "src/identity.ts", "const persistence", 3)])],
    ],
  ]);
}

function quorum(): Definition {
  const files = [
    source("src/policy.ts", 'export const voters = ["a", "b", "c"]; export const threshold = 2;'),
    source(
      "src/decide.ts",
      `import { voters, threshold } from "./policy.js";
export function decide(ballots) {
  const latest = new Map();
  for (const [member, vote] of ballots) if (voters.includes(member)) latest.set(member, vote);
  const votes = [...latest.values()];
  if (votes.includes("veto")) return { result: "rejected", yes: votes.filter(v => v === "yes").length };
  const yes = votes.filter(v => v === "yes").length;
  return { result: yes >= threshold ? "approved" : "pending", yes };
}`,
    ),
    source(
      "src/cases.ts",
      `import { decide } from "./decide.js";
export const duplicate = () => decide([["a", "yes"], ["a", "yes"], ["outsider", "yes"]]);
export const veto = () => decide([["a", "yes"], ["b", "yes"], ["c", "veto"]]);`,
    ),
  ];
  return cases(
    files,
    ["duplicate", "veto"].map((name, index) => {
      const scenario = anchor(files, "src/cases.ts", `export const ${name}`);
      const members = anchor(files, "src/policy.ts", "export const voters");
      const reduction = anchor(files, "src/decide.ts", "const latest", 3);
      const terminal = index
        ? anchor(files, "src/decide.ts", 'if (votes.includes("veto"))')
        : anchor(files, "src/decide.ts", "const yes", 2);
      return [
        index ? "veto-overrides-quorum" : "unique-member-count",
        `Trace ${name}() in src/cases.ts. Return result (string) and yes (number). Cite ballots, membership/threshold and the distinct-member and executed decision rules.`,
        [
          fact("result", index ? "rejected" : "pending", [
            scenario,
            members,
            reduction,
            terminal,
            anchor(files, "src/decide.ts", 'if (votes.includes("veto"))'),
          ]),
          fact("yes", index ? 2 : 1, [
            scenario,
            members,
            reduction,
            index ? terminal : anchor(files, "src/decide.ts", "const yes", 2),
          ]),
        ],
      ];
    }),
  );
}

function windowJoin(): Definition {
  const files = [
    source("src/policy.ts", "export const windowMs = 5;"),
    source(
      "src/join.ts",
      `import { windowMs } from "./policy.js";
export function join(events) {
  const pending = new Map(); const output = [];
  for (const event of events) {
    for (const [key, old] of pending) if (event.at - old.at > windowMs) pending.delete(key);
    const old = pending.get(event.key);
    if (old && old.side !== event.side) {
      output.push([old.text, event.text].sort().join("+")); pending.delete(event.key);
    } else pending.set(event.key, event);
  }
  return output;
}`,
    ),
    source(
      "src/cases.ts",
      `import { join } from "./join.js";
export const reverse = () => join([{ key: "x", side: "right", at: 1, text: "B" }, { key: "x", side: "left", at: 5, text: "A" }]);
export const expired = () => join([{ key: "x", side: "left", at: 1, text: "A" }, { key: "x", side: "right", at: 7, text: "B" }]);`,
    ),
  ];
  return cases(
    files,
    ["reverse", "expired"].map((name, index) => {
      const proof = [
        anchor(files, "src/cases.ts", `export const ${name}`),
        anchor(files, "src/policy.ts", "windowMs"),
        anchor(files, "src/join.ts", "const pending", 9),
      ];
      return [
        index ? "expiry-before-match" : "opposite-side-order",
        `Trace ${name}() in src/cases.ts. Return count (number of outputs) and payload (outputs joined by commas, possibly the empty string). Cite events, expiry window, eviction/match order and output construction.`,
        [fact("count", index ? 0 : 1, proof), fact("payload", index ? "" : "A+B", proof)],
      ];
    }),
  );
}

function overlay(): Definition {
  const files = [
    source(
      "src/patch.ts",
      `export function patch(base, change) {
  const result = { ...base };
  for (const [key, value] of Object.entries(change)) {
    if (value === null) delete result[key];
    else if (Array.isArray(value)) result[key] = [...value];
    else if (typeof value === "object") result[key] = patch(base[key] ?? {}, value);
    else result[key] = value;
  }
  return result;
}`,
    ),
    source(
      "src/cases.ts",
      `import { patch } from "./patch.js";
const base = { ui: { theme: "dark", size: "large" }, items: [1, 2, 3], token: "present" };
export const nested = () => patch(base, { ui: { size: "small" }, items: [9] });
export const removed = () => patch(base, { ui: { theme: "light" }, token: null });`,
    ),
  ];
  return cases(
    files,
    ["nested", "removed"].map((name, index) => {
      const inputs = [
        anchor(files, "src/cases.ts", "const base"),
        anchor(files, "src/cases.ts", `export const ${name}`),
      ];
      const copy = anchor(files, "src/patch.ts", "const result");
      const loop = anchor(files, "src/patch.ts", "for (const");
      const recursive = anchor(files, "src/patch.ts", 'else if (typeof value === "object")');
      const scalar = anchor(files, "src/patch.ts", "else result[key]");
      const array = anchor(files, "src/patch.ts", "else if (Array.isArray(value))");
      const deletion = anchor(files, "src/patch.ts", "if (value === null)");
      const terminal = anchor(files, "src/patch.ts", "return result;");
      return [
        index ? "null-deletes-key" : "recursive-merge-array-replace",
        `Trace ${name}() in src/cases.ts. Return theme (result.ui.theme, string), items_count (result.items.length, number), and has_token (own property token present, boolean). Cite the original base, concrete patch and executed copy/merge/replace/deletion rules for each claim.`,
        [
          fact(
            "theme",
            index ? "light" : "dark",
            index
              ? [...inputs, copy, loop, recursive, scalar, terminal]
              : [...inputs, copy, loop, recursive, terminal],
          ),
          fact(
            "items_count",
            index ? 3 : 1,
            index ? [...inputs, copy, loop, terminal] : [...inputs, loop, array, terminal],
          ),
          fact(
            "has_token",
            !index,
            index ? [...inputs, copy, loop, deletion, terminal] : [...inputs, copy, loop, terminal],
          ),
        ],
      ];
    }),
  );
}

const TEMPLATES: readonly Template[] = [
  {
    id: "transaction",
    phase: "feedback",
    family: "transaction-rollback",
    cases: ["rollback-partial", "commit-all"],
    build: transaction,
    provenance: "synthetic",
  },
  {
    id: "pipeline",
    phase: "feedback",
    family: "routing-short-circuit",
    cases: ["skip-to-origin", "fatal-short-circuit"],
    build: pipeline,
    provenance: "synthetic",
  },
  {
    id: "amble-cache-identity",
    phase: "feedback",
    family: "canonical-identity",
    cases: ["canonical-key-order", "missing-session"],
    build: identity,
    provenance: "source-authentic-module-with-synthetic-driver",
  },
  {
    id: "invalidation",
    phase: "selection",
    family: "dependency-closure",
    cases: ["transitive-closure", "isolated-and-unknown"],
    build: invalidation,
    provenance: "synthetic",
  },
  {
    id: "escrow",
    phase: "selection",
    family: "reservation-settlement",
    cases: ["release-idempotence", "consume-then-deny"],
    build: escrow,
    provenance: "synthetic",
  },
  {
    id: "quorum",
    phase: "confirmation",
    family: "distinct-vote-reduction",
    cases: ["unique-member-count", "veto-overrides-quorum"],
    build: quorum,
    provenance: "synthetic",
  },
  {
    id: "window-join",
    phase: "confirmation",
    family: "windowed-stream-join",
    cases: ["opposite-side-order", "expiry-before-match"],
    build: windowJoin,
    provenance: "synthetic",
  },
  {
    id: "overlay",
    phase: "confirmation",
    family: "recursive-object-patch",
    cases: ["recursive-merge-array-replace", "null-deletes-key"],
    build: overlay,
    provenance: "synthetic",
  },
];

/** Validate cluster identities, not just differently spelled questions or seeded facts. */
export function assertStudySplitIsolation(identities: readonly StudyTaskIdentity[]): void {
  const ids = new Set<string>();
  const phases = new Map<string, Phase>();
  for (const task of identities) {
    if (ids.has(task.taskId)) throw new Error("STUDY_DUPLICATE_TASK");
    ids.add(task.taskId);
    for (const [label, value] of [
      ["repository", task.repositoryId],
      ["ancestry", task.ancestryId],
      ["structure", task.structureId],
      ...(task.snapshotHash ? [["snapshot", task.snapshotHash]] : []),
    ]) {
      const key = `${label}:${value}`;
      if (phases.has(key) && phases.get(key) !== task.phase) throw new Error("STUDY_SPLIT_OVERLAP");
      phases.set(key, task.phase);
    }
  }
}

/** Small feasibility corpus. Lazy supply is sequencing, not a confidentiality sandbox. */
export function createStudyRepositoryBenchmark(seed = 20261016): RepositoryBenchmark {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffff_ffff)
    throw new Error("STUDY_SEED_INVALID");
  const revision = hash(
    JSON.stringify({
      seed,
      grading: studyGraderRevision(),
      templates: TEMPLATES.map(({ build, ...metadata }) => [metadata, build.toString()]),
      helpers: [hash, source, anchor, fact, cases, freeze, assertStudySplitIsolation].map((fn) =>
        fn.toString(),
      ),
      constructor: createStudyRepositoryBenchmark.toString(),
      authenticIdentitySource,
      authenticIdentityOrigin,
      assembly: "private-oracles;alternating-two-branch-blocks-v1;closure-manifest",
    }),
  );
  const grader = createStudyGrader();
  const metadata: StudyTaskIdentity[] = [];
  const repositoryId = (template: Template) => `study-v2/${template.id}/${seed}`;
  const taskId = (template: Template, index: number) =>
    `${repositoryId(template)}/${template.cases[index]}`;
  const snapshots = new Map<string, string>();
  for (const template of TEMPLATES) {
    for (const [index, questionType] of template.cases.entries())
      metadata.push({
        taskId: taskId(template, index),
        repositoryId: repositoryId(template),
        phase: template.phase,
        ancestryId:
          template.provenance === "synthetic"
            ? `synthetic-template/${template.id}`
            : "amble-foundation",
        structureId: `structure/${template.id}/v1`,
        questionType,
        family: template.family,
        blockId: `${template.phase}/complete-branch-block-0`,
        provenance: template.provenance,
        definitionHash: hash(`${revision}:${taskId(template, index)}`),
        snapshotHash: null,
      });
  }
  assertStudySplitIsolation(metadata);
  const buildPhase = (phase: Phase): readonly BenchmarkTask[] => {
    const repositories = TEMPLATES.filter((template) => template.phase === phase).map(
      (template) => {
        const definition = template.build(seed % 7);
        if (
          definition.scenarios.length !== 2 ||
          definition.scenarios.some((entry, i) => entry.id !== template.cases[i])
        )
          throw new Error("STUDY_DEFINITION_MISMATCH");
        const snapshotHash = benchmarkSnapshotHash(definition.files);
        snapshots.set(repositoryId(template), snapshotHash);
        return definition.scenarios.map((entry, index) => {
          const task = freeze({
            id: taskId(template, index),
            repositoryId: repositoryId(template),
            family: template.family,
            question: entry.question,
            answerSchema: benchmarkAnswerSchema(entry.facts.map((entryFact) => entryFact.key)),
            files: definition.files,
            snapshotHash,
          });
          grader.register(task, entry.facts);
          return task;
        });
      },
    );
    // Every complete block covers both branches of every structure. Prefixes
    // are deliberately not reported as a completed coverage block.
    return Object.freeze(
      [0, 1].flatMap((round) => repositories.map((tasks, i) => tasks[(round + i) % 2]!)),
    );
  };
  const development = Object.freeze([...buildPhase("feedback"), ...buildPhase("selection")]);
  let confirmation: readonly BenchmarkTask[] | undefined;
  const benchmark: RepositoryBenchmark = Object.freeze({
    id: "amble-structural-feasibility-v2",
    revision,
    development,
    loadEvaluation: () => {
      if (!confirmation) {
        const tasks = buildPhase("confirmation");
        const all = [...development, ...tasks];
        if (
          new Set(all.map((task) => hash(task.question.trim().replace(/\s+/g, " ").toLowerCase())))
            .size !== all.length
        )
          throw new Error("STUDY_DUPLICATE_QUESTION");
        assertStudySplitIsolation(
          metadata.map((task) =>
            Object.assign({}, task, { snapshotHash: snapshots.get(task.repositoryId)! }),
          ),
        );
        confirmation = tasks;
      }
      return confirmation;
    },
    grade: grader.grade,
  });
  manifests.set(benchmark, () =>
    freeze({
      id: benchmark.id,
      revision,
      qualification: "feasibility-only",
      development: {
        feedbackIds: development
          .filter(
            (task) => metadata.find((entry) => entry.taskId === task.id)?.phase === "feedback",
          )
          .map((task) => task.id),
        selectionIds: development
          .filter(
            (task) => metadata.find((entry) => entry.taskId === task.id)?.phase === "selection",
          )
          .map((task) => task.id),
      },
      sealedTaskCount: metadata.filter((task) => task.phase === "confirmation").length,
      tasks: metadata.map((task) =>
        Object.assign({}, task, {
          snapshotHash: snapshots.get(task.repositoryId) ?? null,
        }),
      ),
      authenticSource: authenticIdentityOrigin,
      independentExternalRepositories: 0,
      authenticRepositoryAncestors: 1,
      syntheticTemplateLineages: 7,
      confirmationPurpose: "feasibility-only-not-powered-confirmation",
    }),
  );
  return benchmark;
}

/** IDs, provenance and commitments only; never questions, source text or oracle data. */
export function studyBenchmarkManifest(benchmark: RepositoryBenchmark): StudyFixtureManifest {
  const manifest = manifests.get(benchmark);
  if (!manifest) throw new Error("STUDY_UNKNOWN_BENCHMARK");
  return manifest();
}
